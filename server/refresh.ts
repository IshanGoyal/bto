import { refreshSignals } from './signals'
import { pollFormation, formationRequest } from './formation-poll'
import { monitor } from './watch'
import { workKey } from './connections'
import { checkRosters } from './rosters'
import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import { type Store } from './store'
import type { Lead, Person, Claim } from '../src/types'
const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 20)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const wait = (n: number) => new Promise<void>((r) => setTimeout(r, n))
class SourceError extends Error {
  constructor(readonly status: number) {
    super('HTTP ' + status)
  }
}
export async function request(url: string, deadline?: AbortSignal) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'p99.fyi/0.1 (local research index)' },
    signal: deadline
      ? AbortSignal.any([deadline, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
  })
  if (!r.ok) throw new SourceError(r.status)
  return r
}
export function ingestWork(work: any, sector: string, topic: string, now: string) {
  const people: Person[] = []
  if (
    typeof work?.title !== 'string' ||
    !work.title.trim() ||
    !Array.isArray(work.authorships) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(work.publication_date) ||
    !Number.isFinite(Date.parse(work.publication_date)) ||
    iso(new Date(work.publication_date)) !== work.publication_date ||
    work.is_retracted ||
    typeof work.doi !== 'string' ||
    !/^https:\/\/doi\.org\/10\.\d+\/\S+$/.test(work.doi) ||
    work.authorships.length > 18 ||
    work.authorships.length < 2 ||
    work.publication_date > now
  )
    return people
  for (const a of work.authorships) {
    const id = a?.author?.id
    const raw = typeof id === 'string' && /^(?:https:\/\/openalex\.org\/)?(A\d+)$/.exec(id)?.[1]
    const name = a?.author?.display_name
    if (!raw || typeof name !== 'string' || !/\S\s+\S/.test(name)) continue
    const institution = a.institutions?.[0]?.display_name
    const org = typeof institution === 'string' ? institution.trim() || undefined : undefined,
      role = a.author_position === 'first' ? 'First author' : 'Co-author'
    const claim: Claim = {
      kind: 'Paper',
      title: work.title,
      role,
      org,
      date: work.publication_date,
      url: work.doi,
      source: 'OpenAlex',
      captured: now,
      skills: [topic],
      evidence: 'Publication',
      detail:
        role +
        ' of “' +
        work.title +
        '”' +
        (org ? ' with a publication affiliation at ' + org : '') +
        '.',
    }
    people.push({
      id: 'oa-' + raw,
      name: name.trim(),
      kind: 'Researcher',
      aliases: [],
      claims: [claim],
      org: org || 'Affiliation unlisted',
      role,
      sectors: [sector],
      shaper: [],
    })
  }
  return people
}
export function combine(base: Person[], changes: Person[]) {
  const records = new Map<string, Person>()
  for (const p of base) {
    records.set(p.id, p)
    for (const id of p.aliases) if (id.startsWith('oa-')) records.set(id, p)
  }
  const out = new Map<string, Person>()
  for (const p of changes) {
    const target = records.get(p.id)?.id || p.id
    const known = out.get(target) || records.get(target)
    if (known?.claims.some((c) => workKey(c) === workKey(p.claims[0]))) continue
    const next = known
      ? {
          ...known,
          claims: [...known.claims, ...p.claims],
          sectors: [...new Set([...known.sectors, ...p.sectors])],
        }
      : p
    out.set(target, next)
  }
  return [...out.values()]
}
export function feedLeads(xml: string, now: string): Lead[] {
  const data = new XMLParser({ processEntities: false }).parse(xml)
  const items = data?.rss?.channel?.item || []
  const hits: Lead[] = []
  for (const item of [items].flat()) {
    if (
      typeof item?.title !== 'string' ||
      typeof item.link !== 'string' ||
      !/^https:\/\//.test(item.link) ||
      !URL.canParse(item.link)
    )
      continue
    const text = item.title.replace(/&#8217;/g, '’').replace(/&amp;/g, '&')
    if (
      !/\b(joins\b(?! forces)|join the board|leaves|departs|departure|departing|stepping down|new (ceo|cto|president)|appoints?|resigns?|steps down|hired|named (chief|ceo|cto)|co-founder.{0,35}(?:launch|project|new venture|starts))\b/i.test(
        text
      )
    )
      continue
    if (/joins? (?:forces|the initiative)|\bproject$|\bjoin us\b/i.test(text)) continue
    const time = Date.parse(item.pubDate)
    if (
      !Number.isFinite(time) ||
      time > Date.parse(now) + 86400000 ||
      Date.parse(now) - time > 45 * 86400000
    )
      continue
    hits.push({
      id: sha(item.link),
      source: 'RSS',
      url: item.link,
      text,
      status: 'open',
      observed: now,
      published: new Date(time).toISOString(),
    })
  }
  return hits.slice(0, 20)
}
// One polling budget for local, hosted and daily exports. Reserve time on the
// hosted worker for merging concurrent edits and verifying the private backup.
export async function refresh(
  store: Store,
  read = request,
  delay = 600,
  deadline = AbortSignal.timeout(210_000)
) {
  const now = new Date(),
    today = iso(now),
    started = now.toISOString(),
    errors: string[] = []
  const sourceSuccess: Record<string, string> = {}
  const result = {
    started,
    finished: '',
    running: true,
    errors,
    checked: 0,
    added: 0,
    updated: 0,
    tips: 0,
    roles: 0,
    signalCheck: false,
    sourceSuccess,
    lastSuccess: undefined as string | undefined,
  }
  // The CLI and scheduler can target the same SQLite file at the same time.
  const busy = store.db
    .transaction(() => {
      const current = store.get<typeof result | null>('refresh', null)
      if (current?.running && Date.now() - Date.parse(current.started) < 900000) return current
      Object.assign(sourceSuccess, current?.sourceSuccess)
      result.lastSuccess = current?.lastSuccess ?? (current?.checked ? current.finished : undefined)
      store.put('refresh', result)
    })
    .immediate()
  if (busy) return busy
  const checked = (name: string) => {
    result.checked++
    result.lastSuccess = sourceSuccess[name] = started
  }
  const fetchPage = async (url: string) => {
    deadline.throwIfAborted()
    const response = await read(url, deadline)
    if (!response.ok) throw new SourceError(response.status)
    return response
  }

  // Two workers overlap slow responses. Preserve the original request spacing
  // and deterministic sector order when the same paper matches two subjects.
  const cursors = store.get<Record<string, string>>('cursors', {})
  const sectors = store.catalog.sectors
  const batches = sectors.map(() => [] as Person[])
  const queue = sectors.entries()
  let available = 0,
    stopPapers = false
  async function papers() {
    for (const [index, sector] of queue) {
      if (stopPapers) return
      try {
        const at = Math.max(available, Date.now())
        available = at + delay
        if (!deadline.aborted && at > Date.now()) await wait(at - Date.now())
        if (stopPapers) return
        const url = new URL('https://api.openalex.org/works')
        const since = cursors[sector.id] || iso(new Date(+now - 7 * 864e5))
        url.searchParams.set(
          'filter',
          'title.search:' +
            sector.topic +
            ',has_doi:true,is_retracted:false,from_publication_date:' +
            since +
            ',to_publication_date:' +
            today
        )
        url.searchParams.set('sort', 'publication_date:desc')
        url.searchParams.set('per_page', '8')
        url.searchParams.set('select', 'id,doi,title,authorships,publication_date,is_retracted')
        const { results } = (await (await fetchPage(url.href)).json()) as any
        if (!Array.isArray(results)) throw Error('Missing works')
        batches[index] = results.flatMap((item) =>
          ingestWork(item, sector.id, sector.topic, started)
        )
        cursors[sector.id] = iso(new Date(+now - 2 * 864e5))
        checked(sector.name)
      } catch (err) {
        if (err instanceof SourceError && [401, 403, 429].includes(err.status)) {
          if (!stopPapers) errors.push('OpenAlex · remaining sectors paused · ' + err.message)
          stopPapers = true
        } else errors.push(sector.name + ' · ' + String(err))
      }
      store.put('refresh', result)
    }
  }
  const tips: Lead[] = []
  async function headlines() {
    for (const url of [
      'https://openai.com/news/rss.xml',
      'https://blog.google/rss/',
      'https://techcrunch.com/feed/',
    ]) {
      const host = new URL(url).host
      try {
        const text = await (await fetchPage(url)).text()
        if (!/<rss\b/i.test(text) || !/<channel\b/i.test(text)) throw Error('No RSS feed')
        tips.push(...feedLeads(text, started))
        checked(host)
      } catch (err) {
        errors.push(host + ' · ' + String(err))
      }
    }
  }

  // A publication-only catalog has no configured feed or roster sample.
  const feed = store.feed()
  const monitoring = feed && monitor(store, now, deadline, read === request ? undefined : fetchPage)
  const [next, rosters, extra, signals] = await Promise.all([
    feed &&
      refreshSignals(
        feed,
        fetchPage,
        started,
        read === request ? process.env.BTO_X_BEARER_TOKEN : undefined,
        deadline
      ),
    feed ? checkRosters(store.catalog.people, fetchPage) : [],
    monitoring,
    monitoring && store.catalog.monitorFormation
      ? pollFormation(
          store,
          now,
          monitoring.then((m) => m.ycCompanies),
          read === request ? formationRequest(deadline) : fetchPage
        )
      : undefined,
    papers(),
    papers(),
    headlines(),
  ])
  if (signals)
    for (const c of signals.coverage) {
      if (c.lastSuccess === started) checked(c.name)
      if (c.failed) errors.push(c.name + ' · ' + c.detail)
    }
  for (const check of rosters) {
    if (check.error) {
      errors.push(check.title + ' · ' + check.error)
      continue
    }
    checked(check.title)
    for (const [action, names] of [
      ['New name', check.added],
      ['No longer listed', check.missing],
    ] as const) {
      for (const name of names)
        tips.push({
          id: 'roster-' + sha([check.key, action, name].join('|')),
          url: check.url,
          text: check.title + ' · ' + action + ' · ' + name,
          notice: true,
          observed: started,
          status: 'open',
        })
    }
  }
  if (feed && next) {
    result.signalCheck = true
    for (const source of next.sources) checked(new URL(source).host)
    const previous = new Set(feed.posts.map((p) => p.id))
    result.tips += next.posts.filter((p) => !previous.has(p.id)).length
    errors.push(...next.errors.map((host) => host + ' · ArfurGrok source unavailable'))
  }
  if (extra) {
    extra.successful.forEach(checked)
    errors.push(...extra.unavailable.map((name) => name + ' · unavailable'))
    result.roles = extra.checks.length
    const failed = extra.checks.filter((c) => c.status === 'Unavailable').length
    if (failed) errors.push(failed + ' of ' + result.roles + ' role pages unavailable')
    tips.push(...extra.tips)
  }

  const prev = store.get<Person[]>('fresh', [])
  const fresh = new Map(prev.map((p) => [p.id, p]))
  const base = new Map(store.catalog.people.map((p) => [p.id, p]))
  for (const p of prev) base.set(p.id, p)
  for (const p of combine([...base.values()], batches.flat())) {
    if (base.has(p.id)) result.updated++
    else result.added++
    fresh.set(p.id, p)
  }

  // Read decisions after polling, inside the write transaction. A user can
  // dismiss or verify a report while this process is waiting on a source.
  store.db
    .transaction(() => {
      const previous = store.leads()
      const seen = new Map(previous.map((l) => [l.id, l]))
      for (const l of tips) {
        const old = seen.get(l.id)
        if (!old) {
          store.event(l)
          seen.set(l.id, l)
          result.tips++
        } else if (
          old.status === 'open' &&
          ((!old.published && l.published) || old.text !== l.text)
        ) {
          store.event({ ...l, ...old, text: l.text })
        }
      }
      if (!errors.length) {
        for (const l of previous)
          if (
            l.status === 'open' &&
            l.id === sha(l.url) &&
            !l.published &&
            !tips.some((t) => t.id === l.id)
          ) {
            store.event({ ...l, status: 'dismissed' })
          }
      }
      if (extra) {
        store.put('role-checks', extra.checks)
        if (extra.ycIds) store.put('yc-ids', extra.ycIds)
      }
      if (signals) store.put('formation', signals)
      if (next) store.put('signal-feed', next)
      store.put('fresh', [...fresh.values()])
      store.put('cursors', cursors)
      result.running = false
      result.finished = new Date().toISOString()
      store.put('refresh', result)
    })
    .immediate()
  return result
}

import { refreshSignals } from './signals'
import { checkRosters } from './rosters'
import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import { type Store } from './store'
import type { Lead, Person, Claim } from '../src/types'
const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 20)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const wait = (n: number) => new Promise<void>((r) => setTimeout(r, n))
export async function request(url: string) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'BTO/0.1 (local research index)' },
    signal: AbortSignal.timeout(15000),
  })
  if (!r.ok) throw Error('HTTP ' + r.status)
  return r
}
export function ingestWork(work: any, sector: string, topic: string, now: string) {
  const people: Person[] = []
  if (
    !work.title ||
    work.is_retracted ||
    !/^https:\/\/doi.org\//.test(work.doi) ||
    work.authorships?.length > 18 ||
    work.authorships?.length < 2 ||
    work.publication_date > now
  )
    return people
  for (const a of work.authorships) {
    const raw = a.author?.id?.split('/').pop()
    if (!/^A[0-9]+$/.test(raw) || !a.author.display_name?.includes(' ')) continue
    const org = a.institutions[0]?.display_name,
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
      name: a.author.display_name,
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
    if (known?.claims.some((c) => c.url === p.claims[0].url)) continue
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
    if (typeof item.title !== 'string' || !/^https:\/\//.test(item.link)) continue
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
      url: item.link,
      text,
      status: 'open',
      observed: now,
      published: new Date(time).toISOString(),
    })
  }
  return hits.slice(0, 20)
}
export async function refresh(store: Store, read = request, delay = 600) {
  const current = store.get<any>('refresh', null)
  if (current?.running && Date.now() - Date.parse(current.started) < 900000) return current
  const now = new Date(),
    today = iso(now),
    started = now.toISOString(),
    errors: string[] = []
  const result = {
    started,
    finished: '',
    running: true,
    errors,
    checked: 0,
    added: 0,
    updated: 0,
    tips: 0,
    signalCheck: false,
  }
  store.put('refresh', result)
  const tips: Lead[] = []
  const feed = store.feed()
  if (feed) {
    const [next, checks] = await Promise.all([
      refreshSignals(
        feed,
        read,
        started,
        read === request ? process.env.BTO_X_BEARER_TOKEN : undefined
      ),
      checkRosters(store.catalog.people, read),
    ])
    for (const check of checks) {
      if (check.error) {
        errors.push(check.title + ' · ' + check.error)
        continue
      }
      result.checked++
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
    result.signalCheck = true
    result.checked += next.sources.length
    result.tips += next.posts.length - feed.posts.length
    errors.push(...next.errors.map((host) => host + ' · ArfurGrok source unavailable'))
    store.put('signal-feed', next)
  }
  const prev = store.get<Person[]>('fresh', []),
    incoming: Person[] = []
  const fresh = new Map(prev.map((p) => [p.id, p]))
  const cursors = store.get<Record<string, string>>('cursors', {})
  for (const sector of store.catalog.sectors) {
    try {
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
      const { results } = (await (await read(url.href)).json()) as any
      if (!Array.isArray(results)) throw Error('Missing works')
      for (const item of results) incoming.push(...ingestWork(item, sector.id, sector.topic, today))
      cursors[sector.id] = iso(new Date(+now - 2 * 864e5))
      result.checked++
    } catch (err) {
      errors.push(sector.name + ' · ' + String(err))
    }
    store.put('refresh', result)
    if (delay) await wait(delay)
  }
  for (const url of [
    'https://openai.com/news/rss.xml',
    'https://blog.google/rss/',
    'https://techcrunch.com/feed/',
  ]) {
    try {
      const text = await (await read(url)).text()
      if (!text.includes('<rss')) throw Error('No RSS feed')
      tips.push(...feedLeads(text, started))
      result.checked++
    } catch (err) {
      errors.push(new URL(url).host + ' · ' + String(err))
    }
  }
  const base = new Map(store.catalog.people.map((p) => [p.id, p]))
  for (const p of prev) base.set(p.id, p)
  for (const p of combine([...base.values()], incoming)) {
    if (base.has(p.id)) result.updated++
    else result.added++
    fresh.set(p.id, p)
  }
  const previous = store.saved().leads
  const seen = new Map(previous.map((l) => [l.id, l]))
  store.db.transaction(() => {
    for (const l of tips) {
      const old = seen.get(l.id)
      if (!old) {
        store.event(l)
        seen.set(l.id, l)
        result.tips++
      } else if (!old.published) store.event({ ...l, ...old, text: l.text })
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
    store.put('fresh', [...fresh.values()])
    store.put('cursors', cursors)
    result.running = false
    result.finished = new Date().toISOString()
    store.put('refresh', result)
  })()
  return result
}

import { applyCreditBatch } from './credited-work'
import { addRoleContributors, attachRoleSources, roleEdit } from './roles'
import { addPractitioners } from './practitioners'
import { profilePhoto, publicId } from './pictures'
import { profileLinks } from './profile-links'
import { reconcileProfiles, type IdentityReview } from './identities'
import { addOlympiads } from './olympiads'
import { addBuilders } from './builders'
import { addProgram } from './programs'
import { workKey } from './connections'
import { shouldList } from './curation'
import { indexedPosts, mergePosts, signalRecords, timeOf, type FeedState } from './signals'
import { addCompanies, appendCredits, CompanyIndex, norm } from './companies'
export { norm } from './companies'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { dateInLA } from '../src/daily'
import type {
  Person,
  Company,
  Claim,
  Saved,
  Lead,
  Mark,
  Filters,
  Sector,
  Branch,
  Row,
  Stats,
  Profile,
} from '../src/types'
import { Vectors, voiceReady } from './models'
import { search } from './search'
export type Catalog = {
  monitorFormation?: boolean
  identities?: IdentityReview
  program?: Stats['program']
  feed?: FeedState
  companies?: Company[]
  captured?: string
  people: Person[]
  sectors: Sector[]
  sources: Stats['sources']
  updated: string
}
export function readCatalog(includeReviewed = false): Catalog {
  const c = JSON.parse(fs.readFileSync('data/catalog.json', 'utf8'))
  const photos = JSON.parse(fs.readFileSync('data/credits.json', 'utf8'))
  const pmid = JSON.parse(fs.readFileSync('data/pubmed.json', 'utf8'))
  for (const p of c.people) {
    if (photos[p.name] && !p.id.startsWith('oa-')) p.photo = photos[p.name]
    for (const claim of p.claims) {
      if (claim.url.startsWith('https://doi.org/'))
        claim.pmid = pmid[claim.url.slice(16).toLowerCase()]
    }
  }
  if (process.env.BTO_CLOUD) for (const p of c.people) delete p.photo
  addCompanies(c)
  addPractitioners(c)
  addRoleContributors(c)
  addBuilders(c.people)
  if (fs.existsSync('data/identities.json'))
    c.identities = JSON.parse(fs.readFileSync('data/identities.json', 'utf8'))
  if (fs.existsSync('data/programs.json'))
    c.program = addProgram(c.people, JSON.parse(fs.readFileSync('data/programs.json', 'utf8')))
  if (fs.existsSync('data/olympiads.json'))
    addOlympiads(c.people, JSON.parse(fs.readFileSync('data/olympiads.json', 'utf8')))
  c.monitorFormation = true
  c.feed = JSON.parse(fs.readFileSync('data/arfurgrok.json', 'utf8'))
  c.sources.push(
    {
      name: 'Macrogrants',
      url: 'https://macrogrants.com/#people',
      note: 'Director and review board.',
    },
    {
      name: 'Jmail',
      url: 'https://jmail.world/about#built-by',
      note: 'Creator and contributor credits.',
    },
    {
      name: 'ArfurGrok',
      url: 'https://x.com/ArfurGrok',
      note: 'Public reports. Verification is separate.',
    },
    {
      name: 'Amazing People',
      url: 'https://lucasigel.com/amazing-people',
      note: 'Luke Igel’s public recommendations.',
    }
  )
  const batch = 'data/reviewed-work.json'
  if (includeReviewed && fs.existsSync(batch))
    applyCreditBatch(c.people, c.companies || [], JSON.parse(fs.readFileSync(batch, 'utf8')))
  return c
}
const clean = (s: any, n = 200) => (typeof s === 'string' ? s.trim().slice(0, n) : '')
const link = (s: string) => {
  const u = new URL(s)
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
    throw Error('Enter a public http or https link')
  return u.toString()
}
const calendarDay = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith('0000')) return false
  const d = new Date(s)
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s
}
// A different fragment or campaign tag does not make a second source. The
// reviewer still needs to check what a distinct page actually corroborates.
function sourceKey(url: URL) {
  const params = new URLSearchParams(url.search)
  for (const k of [...params.keys()])
    if (/^(utm_.*|fbclid|gclid|ref|ref_src|source)$/i.test(k)) params.delete(k)
  params.sort()
  return url.host.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + '?' + params
}
function independentSource(lead: Lead, proof: string) {
  const url = new URL(proof)
  if (sourceKey(url) === sourceKey(new URL(lead.url))) return false
  if (!lead.post) return true
  const host = url.hostname.replace(/\.$/, '')
  const path = decodeURIComponent(url.pathname)
  return !(
    path.includes('/status/' + lead.post) ||
    (/(^|\.)(twitter|x)\.com$/i.test(host) && /^\/+arfurgrok(\/|$)/i.test(path)) ||
    (lead.via && sourceKey(url) === sourceKey(new URL(lead.via)))
  )
}
function validConfirmation(lead: Lead, today: string) {
  if (!lead.person || lead.notice || !lead.proof || !calendarDay(lead.date) || lead.date > today)
    return false
  try {
    return independentSource(lead, link(lead.proof))
  } catch {
    return false
  }
}
const unique = <T>(a: T[]) => [...new Set(a)]
const branchKey = (c: Claim) => (c.kind === 'Organization' ? 'org:' + norm(c.title) : workKey(c))
// Technical bylines use lowercase tags while older credits use display names.
// Keep the source as written but present a single skill in the private filter.
const languageNames = new Map(
  ['Rust', 'TypeScript', 'JavaScript', 'Python', 'C++', 'Go', 'Java', 'Swift', 'Ruby', 'SQL'].map(
    (name) => [name.toLowerCase(), name]
  )
)
export const toRow = (p: Person): Row => ({
  builder: p.builder,
  id: p.id,
  name: p.name,
  org: p.org,
  role: p.role,
  kind: p.kind,
  sectors: p.sectors,
  shaper: p.shaper,
  photo: p.photo,
  skills: unique(
    p.claims
      .flatMap((c) => c.skills)
      .map((skill) => languageNames.get(skill.toLowerCase()) || skill)
  ),
  count: p.claims.length,
  reason: p.claims[0].detail,
  latest:
    p.claims
      .map((c) => c.date || '')
      .sort()
      .pop() || '',
})
export class Store {
  db: Database.Database
  catalog: Catalog
  vectors = new Vectors()
  people: Person[] = []
  rows: Row[] = []
  docs: string[] = []
  names: string[] = []
  redirects = new Map<string, string>()
  ids = new Map<string, number>()
  links = new Map<string, number[]>()
  private mergedInto = new Map<string, string>()
  stats!: Stats
  companies!: CompanyIndex
  constructor(catalog = readCatalog(), file = '.local/bto.sqlite', defer = false) {
    this.catalog = catalog
    this.db = new Database(file)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('busy_timeout = 5000')
    this.db.exec(`
   CREATE TABLE IF NOT EXISTS personal(key TEXT PRIMARY KEY,value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS merges(id TEXT PRIMARY KEY,target TEXT NOT NULL,at TEXT,active INTEGER);
   CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, record TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS history(id TEXT,at TEXT,record TEXT,UNIQUE(id,record));
   CREATE TABLE IF NOT EXISTS edges(person TEXT,kind TEXT,target TEXT,role TEXT,source TEXT,dated TEXT,observed TEXT,claim TEXT);
   CREATE INDEX IF NOT EXISTS related ON edges(target,person);
   CREATE VIRTUAL TABLE IF NOT EXISTS lookup USING fts5(name,org,body,tokenize='unicode61 remove_diacritics 2');
  `)
    if (!defer) this.rebuild()
  }
  get<T>(key: string, fallback: T): T {
    const r = this.db.prepare('SELECT value FROM personal WHERE key=?').get(key) as any
    return r ? JSON.parse(r.value) : fallback
  }
  put(key: string, value: any) {
    this.db.prepare('INSERT OR REPLACE INTO personal VALUES(?,?)').run(key, JSON.stringify(value))
  }
  signals: Lead[] = []
  feed() {
    const feed = this.catalog.feed
    if (!feed) return
    const persisted = this.get<FeedState>('signal-feed', feed)
    const prior = new Map(persisted.posts.map((p) => [p.id, p]))
    const newer = Date.parse(persisted.lastSuccess || persisted.checked) > Date.parse(feed.checked)
    const seed = feed.posts.map((p) => {
      const checked = p.observed || feed.checked
      const old = prior.get(p.id)
      if (!old) return { ...p, observed: checked }
      const earlier = old.observed || persisted.checked
      const correction = !p.notice && /correct|retract|withdr/i.test(old.notice || '')
      return { ...(correction ? old : p), observed: earlier < checked ? earlier : checked }
    })
    // Keep reviewed notices and never overwrite the seed with an older move.
    const reviewed = new Set(seed.filter((p) => p.notice || !newer).map((p) => p.id))
    const withdrawn = [
      ...new Map(
        [...(persisted.withdrawn || []), ...(feed.withdrawn || [])].map((w) => [w.id, w])
      ).values(),
    ]
    const latest =
      persisted.reported &&
      (!feed.reported || (persisted.reportedAt || '') > (feed.reportedAt || ''))
        ? persisted
        : feed
    return {
      ...persisted,
      withdrawn,
      reported: latest.reported,
      reportedAt: latest.reportedAt,
      posts: indexedPosts(
        mergePosts(
          seed,
          persisted.posts.filter((p) => !reviewed.has(p.id))
        ),
        withdrawn
      ),
    }
  }
  leads(): Lead[] {
    const rows = this.db.prepare('SELECT value FROM events ORDER BY rowid DESC').all() as {
      value: string
    }[]
    const leads: Lead[] = []
    const current = new Map(this.signals.map((l) => [l.id, l]))
    let today: string | undefined
    for (const row of rows) {
      const l: Lead = JSON.parse(row.value)
      // Older snapshots could accept impossible dates or the original URL
      // with a fragment. Return these to review without rewriting history.
      if (l.status === 'verified' && !validConfirmation(l, (today ??= dateInLA())))
        l.status = 'open'
      if (l.post || l.source === 'ArfurGrok' || /^x-\d{19}/.test(l.id)) {
        // An event is a decision about a particular edition of a post. Never
        // replay withdrawn text or transfer verification to a revised claim.
        const live = current.get(l.id)
        if (!live || live.text !== l.text || live.move?.handle !== l.move?.handle) continue
        current.delete(l.id)
        leads.push({
          ...live,
          status: l.status,
          proof: l.proof,
          date: l.date,
          person: l.person || live.person,
        })
      } else {
        // Before tips had a source tag, only manual submissions used UUIDs.
        if (!l.source && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(l.id))
          l.source = 'Private'
        leads.push(l)
      }
    }
    return leads.concat([...current.values()])
  }
  // Project active identities without moving private data on a merge. Undo
  // can expose the original profiles again, including their own decisions.
  marks(raw = this.get<Saved['marks']>('marks', {})) {
    if (!this.mergedInto.size) return raw
    const result = { ...raw }
    for (const [from, to] of this.mergedInto) {
      const source = raw[from]
      if (!source) continue
      const m = { ...result[to] }
      if (source.pinned) m.pinned = true
      if (source.watch) m.watch = true
      if (source.note && !m.note) m.note = source.note
      if (source.list && !m.list) m.list = source.list
      if (source.followUp && (!m.followUp || source.followUp < m.followUp))
        m.followUp = source.followUp
      if (source.interestSince && (!m.interestSince || source.interestSince < m.interestSince))
        m.interestSince = source.interestSince
      if (m.pinned || m.watch || m.followUp) delete m.passed
      else if (source.passed) m.passed = true
      result[to] = m
      delete result[from]
    }
    return result
  }
  saved(): Saved {
    // Hide dead profile links in the UI, keeping the ID in storage for undo.
    const leads = this.leads().map((l) => {
      if (!l.person || this.ids.has(l.person)) return l
      return { ...l, person: this.mergedInto.get(l.person) }
    })
    return {
      marks: this.marks(),
      views: this.get('views', {}),
      leads,
      readUpdates: this.get('readUpdates', []),
    }
  }
  // Edits are snapshots. An earlier correction must neither freeze future
  // publications nor re-import the original citation after a URL change.
  private editedCopy(edited: Person, fresh?: Person) {
    const copy = structuredClone(edited)
    if (!fresh) return copy
    const papers = edited.claims.filter((c) => c.kind === 'Paper')
    const titles = new Set(papers.map((c) => norm(c.title)))
    const keys = new Set(papers.map((c) => workKey(c).toLowerCase()))
    if (papers.some((c) => c.source === 'Manual correction')) {
      const history = this.db
        .prepare('SELECT record FROM history WHERE id=? AND record IS NOT NULL')
        .all(edited.id) as { record: string }[]
      for (const row of history) {
        const previous: Person = JSON.parse(row.record)
        for (const c of previous.claims)
          if (c.kind === 'Paper' && titles.has(norm(c.title))) keys.add(workKey(c).toLowerCase())
      }
    }
    for (const c of fresh.claims) {
      if (c.kind !== 'Paper' || c.source !== 'OpenAlex' || c.evidence !== 'Publication') continue
      const key = workKey(c).toLowerCase(),
        title = norm(c.title)
      if (keys.has(key) || titles.has(title)) continue
      keys.add(key)
      titles.add(title)
      copy.claims.push(c)
    }
    if (copy.claims.length > edited.claims.length)
      copy.sectors = unique([...copy.sectors, ...fresh.sectors])
    return copy
  }
  rebuild() {
    const previous = this.stats
    const { sources, updated, sectors } = this.catalog
    const edits = this.get<Record<string, Person | null>>('edits', {})
    const fresh = this.get<Person[]>('fresh', [])
    const freshById = new Map(fresh.map((p) => [p.id, p]))
    const byId = new Map<string, Person>()
    const feed = this.feed()
    const records = feed
      ? signalRecords(
          feed,
          this.catalog.people.filter((p) => !p.id.startsWith('olympiad-'))
        )
      : { leads: [], profiles: [] }
    this.signals = records.leads
    for (const p of [...this.catalog.people, ...fresh, ...records.profiles]) {
      const current = byId.get(p.id)
      if (Object.hasOwn(edits, p.id)) {
        const edit = edits[p.id]
        if (edit && !current) byId.set(p.id, this.editedCopy(edit, freshById.get(p.id)))
      } else if (current) appendCredits(current, p)
      else byId.set(p.id, structuredClone(p))
    }
    for (const l of this.leads()) {
      const p = l.person && byId.get(l.person)
      if (p && l.status === 'verified' && l.proof)
        p.claims.unshift({
          kind: 'Role change',
          title: 'Confirmed update',
          role: 'Reviewed',
          detail: l.text,
          url: l.proof,
          source: 'Manual confirmation',
          skills: [],
          date: l.date,
          captured: l.observed,
        })
    }
    const merges = this.db
      .prepare('SELECT * FROM merges WHERE active=1 ORDER BY rowid')
      .all() as any[]
    this.mergedInto.clear()
    for (const m of merges) {
      const p = byId.get(m.target),
        from = byId.get(m.id)
      if (!p || !from) continue
      p.claims.push(...from.claims)
      if (from.meetings) p.meetings = { ...from.meetings, ...p.meetings }
      p.aliases.push(from.name, from.id)
      p.sectors = unique([...p.sectors, ...from.sectors])
      p.shaper = unique([...p.shaper, ...from.shaper])
      this.mergedInto.set(m.id, m.target)
      byId.delete(m.id)
    }
    // Existing notes, explicit decisions and manual merges always take priority.
    const protectedIds = new Set([
      ...Object.keys(edits),
      ...Object.keys(this.get('marks', {})),
      ...Object.values(this.get<Saved['views']>('views', {}))
        .map((v) => v.focus)
        .filter(Boolean),
      ...merges.flatMap((m) => [m.id, m.target]),
    ])
    for (const row of this.db.prepare('SELECT value FROM events').all() as { value: string }[]) {
      const id = JSON.parse(row.value).person
      if (id) protectedIds.add(id)
    }
    this.redirects = reconcileProfiles(byId, this.catalog.identities, protectedIds)
    attachRoleSources(byId, this.catalog)
    for (const lead of this.signals) {
      if (!lead.person) continue
      lead.person = this.redirects.get(lead.person) || lead.person
      protectedIds.add(lead.person)
    }
    // Keep the unfiltered catalog and discoveries intact. A later independent
    // contribution can surface the same person, including their earlier work.
    this.people = [...byId.values()].filter((p) => protectedIds.has(p.id) || shouldList(p))
    for (const p of this.people) {
      const picture = profilePhoto(publicId(p.id), p.name, p.claims)
      if (picture) p.photo = picture
    }
    this.companies = new CompanyIndex(this.catalog.companies || [], this.people)
    this.ids = new Map()
    this.links = new Map()
    this.rows = this.people.map(toRow)
    this.docs = []
    this.names = []
    const work = new Set<string>(),
      orgs = new Set<string>()
    const insert = this.db.prepare('INSERT INTO people VALUES(?,?)')
    const edge = this.db.prepare('INSERT INTO edges VALUES(?,?,?,?,?,?,?,?)')
    const fts = this.db.prepare('INSERT INTO lookup(rowid,name,org,body) VALUES(?,?,?,?)')
    const fingerprint = (people: Person[]) =>
      createHash('sha256')
        .update('work-keys-v3')
        .update(JSON.stringify(people))
        .digest('hex')
        .slice(0, 16)
    const version = fingerprint(this.people)
    const dirty = this.get('version', '') !== version
    this.db.transaction(() => {
      if (dirty) this.db.exec('DELETE FROM people; DELETE FROM edges; DELETE FROM lookup')
      this.people.forEach((p, i) => {
        this.ids.set(p.id, i)
        const body = norm(
          [
            p.name,
            p.org,
            ...(p.builder?.orgAliases || []),
            ...p.aliases,
            ...(p.builder?.links.flatMap((l) => l.components || []) || []),
            p.role,
            p.kind,
            ...sectors.filter((s) => p.sectors.includes(s.id)).map((s) => s.name),
            ...p.claims.flatMap((c) => [c.role, c.title, c.org, c.detail, ...c.skills]),
          ].join(' ')
        )
        this.docs.push(body)
        this.names.push(norm(p.name))
        if (dirty) {
          insert.run(p.id, JSON.stringify(p))
          fts.run(i + 1, p.name, p.org, body)
        }
        for (const c of p.claims) {
          const key = branchKey(c)
          if (c.kind === 'Organization') orgs.add(norm(c.title))
          if (c.org && c.org !== 'Affiliation unlisted') orgs.add(norm(c.org))
          if (['Paper', 'Project'].includes(c.kind)) work.add(key)
          if (dirty)
            edge.run(
              p.id,
              c.kind,
              key,
              c.role,
              c.url,
              c.date || null,
              c.captured,
              JSON.stringify(c)
            )
          if (['Role change', 'Achievement', 'Report'].includes(c.kind)) continue
          const group = this.links.get(key) || []
          if (group[group.length - 1] !== i) group.push(i)
          this.links.set(key, group)
        }
      })
      if (dirty) this.put('version', version)
    })()
    this.stats = {
      program: this.catalog.program,
      signals: feed
        ? {
            count: feed.posts.length,
            reports: this.signals.filter((l) => l.move).length,
            notices: this.signals.filter((l) => l.notice).length,
            reported: feed.reported,
            reportedAt: feed.reportedAt,
            checked: feed.checked,
            lastSuccess:
              feed.lastSuccess ??
              (feed.sources?.length || !feed.errors?.length ? feed.checked : undefined),
            errors: feed.errors,
            people: new Set(this.signals.filter((l) => l.move).map((l) => l.person)).size,
            latest: feed.posts.length ? timeOf(feed.posts[0].id) : undefined,
          }
        : undefined,
      people: this.people.length,
      works: work.size,
      orgs: orgs.size,
      updated,
      sources,
      version,
      semantic: false,
      voice: voiceReady(),
      refresh: this.get('refresh', null),
      sectors: sectors.map((s) => {
        const local = this.people.filter((p) => p.sectors.includes(s.id)),
          deep = new Set<string>()
        for (const p of local)
          for (const c of p.claims) {
            const org = c.kind === 'Organization' ? c.title : c.org
            if (
              org &&
              org !== 'Affiliation unlisted' &&
              (this.links.get(branchKey(c))?.length || 0) > 1
            )
              deep.add(org)
          }
        return {
          ...s,
          n: local.length,
          shapers: local.filter((p) => p.shaper.includes(s.id)).length,
          deep: deep.size,
          examples: [...deep].slice(0, 5),
        }
      }),
    }
    if (this.warming) {
      // A vector hit is a row offset. Reuse it during a rebuild only if the
      // entire indexed prefix (including its evidence) is still identical.
      const active = this.people
      const reusable =
        previous?.people &&
        (previous.version === version ||
          (previous.people < active.length &&
            previous.version === fingerprint(active.slice(0, previous.people))))
      if (!reusable) this.vectors = new Vectors()
      if (!active.length) return
      this.stats.semantic = this.vectors.enabled
      const next = new Vectors()
      next
        .build(
          active,
          process.env.BTO_VECTOR_ROOT ||
            (process.env.BTO_CLOUD ? '/tmp/bto-vectors' : '.local/vectors')
        )
        .then(() => {
          if (active === this.people) {
            this.vectors = next
            this.stats.semantic = next.enabled
          }
        })
        .catch((error) => console.error('Vector update failed', error))
    }
  }
  warming = false
  async warm() {
    this.warming = true
    const v = this.vectors
    try {
      await v.build(
        this.people,
        process.env.BTO_VECTOR_ROOT ||
          (process.env.BTO_CLOUD ? '/tmp/bto-vectors' : '.local/vectors')
      )
      if (this.vectors === v) this.stats.semantic = v.enabled
    } catch (e) {
      console.error('Semantic index unavailable, retaining keyword search.', e)
    }
  }
  search(params: Partial<Filters> & { offset?: number; limit?: number; ids?: string[] }) {
    if (params.ids)
      params = { ...params, ids: params.ids.map((id) => this.redirects.get(id) || id) }
    return search(this, params)
  }
  profile(id: string): Profile {
    const ix = this.ids.get(this.redirects.get(id) || id)
    if (ix === undefined) throw Error('Profile unavailable')
    const person = this.people[ix],
      branches: Branch[] = []
    for (const c of person.claims) {
      const key = branchKey(c)
      if (branches.some((b) => b.id === key) || c.kind === 'Role change') continue
      const people = (this.links.get(key) || [])
        .filter((i) => i !== ix)
        .map((i) => {
          const item = this.people[i].claims.filter((v) => branchKey(v) === key)
          const link = item.find((v) => v.date) || item[0]
          return { ...this.rows[i], match: link.role }
        })
      branches.push({
        id: key,
        title: c.title,
        kind: c.kind,
        role: c.role,
        detail: c.detail,
        date: c.date || person.claims.find((q) => branchKey(q) === key && q.date)?.date,
        url: c.url,
        people,
      })
    }
    return {
      person,
      branches,
      socialLinks: profileLinks(publicId(person.id), person, person.claims, person.photo),
    }
  }
  event(l: Lead) {
    this.db.prepare('INSERT OR REPLACE INTO events VALUES (?,?)').run(l.id, JSON.stringify(l))
  }
  change(body: any) {
    const requested = clean(body.id, 180)
    const id = this.redirects.get(requested) || requested
    const p = this.people[this.ids.get(id) ?? -1]
    switch (body.action) {
      case 'mark': {
        if (!p) throw Error('Unknown person')
        const marks = this.get<Saved['marks']>('marks', {})
        const beforeMergeEdit: Mark = this.marks(marks)[id] || {}
        const m: Mark = { ...beforeMergeEdit }
        const interested = m.watch || m.pinned
        if ('expected' in body) {
          const before = body.expected
          if (!before || typeof before !== 'object' || Array.isArray(before))
            throw Error('Invalid prior values')
          for (const [key, value] of Object.entries(before)) {
            if (
              (key !== 'note' && key !== 'list' && key !== 'followUp') ||
              typeof value !== 'string'
            )
              throw Error('Invalid prior values')
            if ((m[key] ?? '') !== value) {
              const conflict = Error('Workspace changed. Review the latest values and retry.')
              conflict.name = 'MarkPreconditionError'
              throw conflict
            }
          }
        }
        const active = () => m.pinned || m.watch || m.followUp
        if (body.passed && active())
          throw Error('Clear saved, watched or scheduled status before passing')
        for (const k of ['watch', 'pinned', 'passed'] as const) {
          if (!(k in body)) continue
          if (typeof body[k] !== 'boolean') throw Error('Expected a yes or no decision')
          m[k] = body[k]
        }
        if ('followUp' in body) {
          if (body.followUp === '') delete m.followUp
          else if (calendarDay(body.followUp)) m.followUp = body.followUp
          else throw Error('Choose a valid follow-up date')
        }
        if (body.passed && active()) throw Error('Cannot save, watch or schedule and pass together')
        if (active()) delete m.passed
        if (!m.watch && !m.pinned) delete m.interestSince
        else if (!interested) m.interestSince = dateInLA()
        for (const k of ['note', 'list'] as const) {
          if (!(k in body)) continue
          const limit = k === 'note' ? 5000 : 80
          if (typeof body[k] !== 'string' || body[k].trim().length > limit)
            throw Error('Enter a ' + k + ' of up to ' + limit + ' characters')
          m[k] = body[k].trim()
        }
        const sources = [...this.mergedInto].filter(([, to]) => to === id).map(([from]) => from)
        if (!sources.length) marks[id] = m
        else {
          // Change only fields the reader acted on. A rescheduled date
          // follows its owner. Completing it reveals the next due date.
          const primary = (marks[id] ??= {})
          const members = [primary, ...sources.map((from) => marks[from]).filter(Boolean)]
          for (const key of ['note', 'list', 'followUp'] as const) {
            if (m[key] === beforeMergeEdit[key]) continue
            const owners = members.filter((x) => x[key] && x[key] === beforeMergeEdit[key])
            for (const owner of owners.length ? owners : [primary]) {
              if (m[key]) owner[key] = m[key]
              else delete owner[key]
            }
          }
          for (const key of ['watch', 'pinned', 'passed'] as const) {
            if (body[key] && !beforeMergeEdit[key]) primary[key] = true
            if (
              body[key] === false ||
              (key === 'passed' && (body.watch || body.pinned || body.followUp))
            )
              for (const member of members) delete member[key]
          }
          for (const member of members) {
            if (!member.pinned && !member.watch) delete member.interestSince
          }
          if (!interested && (m.pinned || m.watch)) primary.interestSince = m.interestSince
        }
        this.put('marks', marks)
        break
      }
      case 'read': {
        if (body.id !== id || !/^[a-f0-9]{32}$/.test(id) || typeof body.read !== 'boolean')
          throw Error('Choose an update and its read status')
        const receipts = new Set(this.get<string[]>('readUpdates', []))
        if (body.read) receipts.add(id)
        else receipts.delete(id)
        this.put('readUpdates', [...receipts].slice(-2000))
        break
      }
      case 'view': {
        const views = this.get<Saved['views']>('views', {})
        if (!id || Object.hasOwn(Object.prototype, id)) throw Error('Choose a view name')
        if (body.view) views[id] = body.view
        else delete views[id]
        this.put('views', views)
        break
      }
      case 'tip': {
        const text = clean(body.text, 800)
        if (!text) throw Error('Describe the lead')
        // A saved announcement is a private, dated clipping, never evidence
        // for a role change. Key it to the signal to make retries idempotent.
        const clip = typeof body.signalId === 'string' && /^[a-f0-9]{32}$/.test(body.signalId)
        this.event({
          id: clip ? 'signal-' + body.signalId : randomUUID(),
          ...(clip && { notice: true }),
          source: 'Private',
          text,
          url: link(body.url),
          observed: new Date().toISOString(),
          person: clip ? undefined : p?.id,
          status: 'open',
        })
        break
      }
      case 'review': {
        const l = this.leads().find((l) => l.id === id)
        if (!l) throw Error('Unknown lead')
        if (body.proof) {
          if (l.notice) throw Error('Source notices cannot confirm a job change')
          const confirmed: Lead = {
            ...l,
            status: 'verified',
            proof: link(body.proof),
            person: body.person || l.person,
            date: body.date,
          }
          // Keep the event tied to its source ID for undo.
          const person = confirmed.person || ''
          if (
            !this.ids.has(this.mergedInto.get(person) || person) ||
            !validConfirmation(confirmed, dateInLA())
          )
            throw Error('Choose a profile, event date and independent source')
          this.event(confirmed)
        } else this.event({ ...l, status: body.reopen ? 'open' : 'dismissed' })
        this.rebuild()
        break
      }
      case 'merge':
      case 'undo': {
        if (body.action === 'undo') this.db.prepare('UPDATE merges SET active=0 WHERE id=?').run(id)
        else {
          if (
            !p ||
            !this.ids.has(body.target) ||
            id === body.target ||
            this.db.prepare('SELECT id FROM merges WHERE active=1 AND target=?').get(id)
          )
            throw Error('Select two distinct profiles')
          const current = this.marks()
          for (const key of ['note', 'list'] as const) {
            const a = current[id]?.[key],
              b = current[body.target]?.[key]
            if (a && b && a !== b)
              throw Error(
                key === 'note'
                  ? 'Both profiles have different notes. Combine them on one profile before merging.'
                  : 'These profiles have different shortlists. Choose one before merging.'
              )
          }
          this.db
            .prepare("INSERT OR REPLACE INTO merges VALUES(?,?,datetime('now'),1)")
            .run(id, body.target)
        }
        this.rebuild()
        break
      }
      case 'correct':
      case 'remove':
      case 'restore': {
        const edits = this.get<Record<string, Person | null>>('edits', {})
        if (body.action === 'restore') {
          delete edits[id]
        } else {
          if (!p) throw Error('Unknown profile')
          const seed = this.catalog.people.find((q) => q.id === id)
          const fresh = this.get<Person[]>('fresh', []).find((q) => q.id === id)
          const copy = edits[id]
            ? this.editedCopy(edits[id], fresh)
            : structuredClone(seed || fresh)
          if (copy && seed && fresh && !edits[id]) appendCredits(copy, fresh)
          const prior = JSON.stringify(copy)
          if (body.action === 'remove') edits[id] = null
          else {
            const selected = p.claims[body.index]
            if (
              !copy ||
              (!seed && !fresh) ||
              selected?.kind === 'Report' ||
              selected?.kind === 'Role change'
            )
              throw Error('Review reports and confirmations in Whispers')
            const detail = clean(body.detail, 1000)
            if (!detail) throw Error('Supply a corrected fact')
            const raw = copy.claims.find(
              (item) =>
                item.kind === selected?.kind &&
                item.url === selected?.url &&
                item.title === selected?.title &&
                (!selected.roleProof || item.role === selected.role) &&
                (!selected.result ||
                  (item.date === selected.date &&
                    item.result?.event === selected.result.event &&
                    item.result.team === selected.result.team &&
                    item.result.medal === selected.result.medal))
            )
            const c = selected && roleEdit(copy, selected, raw)
            if (!c) throw Error('Restore or unmerge this imported record before editing it')
            // A corrected citation invalidates the old recommendation until reviewed.
            for (const [org, m] of Object.entries(copy.meetings || {})) {
              if ([m.proof, m.workUrl, m.otherUrl].includes(c.url)) delete copy.meetings![org]
            }
            Object.assign(c, {
              detail,
              url: link(body.url),
              source: 'Manual correction',
              captured: new Date().toISOString(),
            })
            edits[id] = copy
          }
          if (prior)
            this.db
              .prepare("INSERT OR IGNORE INTO history VALUES(?,datetime('now'),?)")
              .run(id, prior)
        }
        this.put('edits', edits)
        this.rebuild()
        break
      }
      default:
        throw Error('Unknown action')
    }
    return this.saved()
  }
}

import { profilePhoto, publicId } from './pictures'
import { reconcileProfiles, type IdentityReview } from './identities'
import { addOlympiads } from './olympiads'
import { addBuilders } from './builders'
import { addProgram } from './programs'
import { mergePosts, signalRecords, timeOf, type FeedState } from './signals'
import { addCompanies, appendCredits, CompanyIndex, norm } from './companies'
export { norm } from './companies'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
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
export function readCatalog(): Catalog {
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
  addBuilders(c.people)
  if (fs.existsSync('data/identities.json'))
    c.identities = JSON.parse(fs.readFileSync('data/identities.json', 'utf8'))
  if (fs.existsSync('data/programs.json'))
    c.program = addProgram(c.people, JSON.parse(fs.readFileSync('data/programs.json', 'utf8')))
  if (fs.existsSync('data/olympiads.json'))
    addOlympiads(c.people, JSON.parse(fs.readFileSync('data/olympiads.json', 'utf8')))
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
  return c
}
const clean = (s: any, n = 200) => (typeof s === 'string' ? s.trim().slice(0, n) : '')
const link = (s: string) => {
  const u = new URL(s)
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
    throw Error('Enter a public http or https link')
  return u.toString()
}
const unique = <T>(a: T[]) => [...new Set(a)]
const branchKey = (c: Claim) =>
  c.kind === 'Organization' ? 'org:' + norm(c.title) : c.kind + ':' + c.url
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
  pictureKey: p.pictureKey,
  skills: unique(p.claims.flatMap((c) => c.skills)),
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
    const seed = feed.posts.map((p) => ({ ...p, observed: p.observed || feed.checked }))
    return { ...persisted, posts: mergePosts(seed, persisted.posts) }
  }
  saved(): Saved {
    const leads = (
      this.db.prepare('SELECT value FROM events ORDER BY rowid DESC').all() as any[]
    ).map((r) => JSON.parse(r.value))
    const seen = new Set(leads.map((l) => l.id))
    leads.push(...this.signals.filter((l) => !seen.has(l.id)))
    return { marks: this.get('marks', {}), views: this.get('views', {}), leads }
  }
  rebuild() {
    const old = this.people.length > 0
    const previousIds = this.rows.map((p) => p.id)
    const { sources, updated, sectors } = this.catalog
    const edits = this.get<Record<string, Person | null>>('edits', {})
    const fresh = this.get<Person[]>('fresh', [])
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
      const q = Object.hasOwn(edits, p.id) ? edits[p.id] : p
      if (!q) continue
      const current = byId.get(p.id)
      if (current && q === p) appendCredits(current, p)
      else byId.set(p.id, structuredClone(q))
    }
    for (const l of this.saved().leads) {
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
    for (const m of merges) {
      const p = byId.get(m.target),
        from = byId.get(m.id)
      if (!p || !from) continue
      p.claims.push(...from.claims)
      if (from.meetings) p.meetings = { ...from.meetings, ...p.meetings }
      p.aliases.push(from.name, from.id)
      p.sectors = unique([...p.sectors, ...from.sectors])
      p.shaper = unique([...p.shaper, ...from.shaper])
      byId.delete(m.id)
    }
    // Existing notes, explicit decisions and manual merges always take priority.
    const protectedIds = new Set([
      ...Object.keys(edits),
      ...Object.keys(this.get('marks', {})),
      ...merges.flatMap((m) => [m.id, m.target]),
    ])
    for (const row of this.db.prepare('SELECT value FROM events').all() as { value: string }[]) {
      const id = JSON.parse(row.value).person
      if (id) protectedIds.add(id)
    }
    this.redirects = reconcileProfiles(byId, this.catalog.identities, protectedIds)
    for (const lead of this.signals)
      if (lead.person) lead.person = this.redirects.get(lead.person) || lead.person
    this.people = [...byId.values()]
    for (const p of this.people) {
      p.pictureKey = publicId(p.id)
      const picture = profilePhoto(p.pictureKey, p.name, p.claims)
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
    const version = createHash('sha256')
      .update(JSON.stringify(this.people))
      .digest('hex')
      .slice(0, 16)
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
            reported: feed.reported,
            checked: feed.checked,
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
    if (old && this.warming) {
      // Publish only a complete side index. Preserve the active index during append-only refreshes.
      const next = new Vectors()
      const active = this.people
      if (!previousIds.every((id, i) => id === active[i]?.id)) this.vectors = new Vectors()
      this.stats.semantic = this.vectors.enabled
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
    return { person, branches }
  }
  event(l: Lead) {
    this.db.prepare('INSERT OR REPLACE INTO events VALUES (?,?)').run(l.id, JSON.stringify(l))
  }
  change(body: any) {
    const { marks, views, leads } = this.saved(),
      requested = clean(body.id, 180),
      id = this.redirects.get(requested) || requested
    const p = this.people[this.ids.get(id) ?? -1]
    switch (body.action) {
      case 'mark': {
        if (!p) throw Error('Unknown person')
        const m: Mark = { ...marks[id] }
        for (const k of ['watch', 'pinned'] as const) if (k in body) m[k] = !!body[k]
        for (const k of ['note', 'list'] as const)
          if (k in body) m[k] = clean(body[k], k === 'note' ? 5000 : 80)
        marks[id] = m
        this.put('marks', marks)
        break
      }
      case 'view': {
        if (!id || Object.hasOwn(Object.prototype, id)) throw Error('Choose a view name')
        if (body.view) views[id] = body.view
        else delete views[id]
        this.put('views', views)
        break
      }
      case 'tip': {
        const text = clean(body.text, 800)
        if (!text) throw Error('Describe the lead')
        this.event({
          id: randomUUID(),
          text,
          url: link(body.url),
          observed: new Date().toISOString(),
          person: p?.id,
          status: 'open',
        })
        break
      }
      case 'review': {
        const l = leads.find((l) => l.id === id)
        if (!l) throw Error('Unknown lead')
        if (body.proof) {
          if (l.notice) throw Error('Source notices cannot confirm a job change')
          const proof = link(body.proof)
          if (
            proof === l.url ||
            (l.post &&
              (proof.includes('/status/' + l.post) ||
                /^https?:\/\/(?:www\.)?(?:twitter|x)\.com\/arfurgrok\//i.test(proof) ||
                proof === l.via)) ||
            !this.ids.has(body.person || l.person) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(body.date)
          )
            throw Error('Choose a profile, event date and independent source')
          Object.assign(l, {
            status: 'verified',
            proof,
            person: body.person || l.person,
            date: body.date,
          })
        } else l.status = body.reopen ? 'open' : 'dismissed'
        this.event(l)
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
          const orig = [...this.catalog.people, ...this.get<Person[]>('fresh', [])].find(
            (q) => q.id === id
          )!
          const copy = structuredClone(edits[id] || orig)
          this.db
            .prepare("INSERT OR IGNORE INTO history VALUES(?,datetime('now'),?)")
            .run(id, JSON.stringify(copy))
          if (body.action === 'remove') edits[id] = null
          else {
            const detail = clean(body.detail, 1000)
            if (!detail) throw Error('Supply a corrected fact')
            const selected = p.claims[body.index]
            const c = copy.claims.find(
              (item) => item.url === selected?.url && item.title === selected?.title
            )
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

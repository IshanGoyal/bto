import { resolveQuery } from './resolve'
import { fold, investorIntent, investorRows, evidence } from './investor'
export { fold } from './investor'
import { olympiadIntent, qualifies, medals, type Result, type EventCode } from './olympiads'
import { evidenceFor, type Facet } from './founders'
import { eligible, type Order } from './priority'
export type PublicCredit = {
  roleProof?: import('./types').Claim['roleProof']
  topics?: string[]
  specialty?: string
  result?: Result
  kind: 'Organization' | 'Project' | 'Paper' | 'Achievement'
  title: string
  role: string
  // The citation can be a third party even when the credit names an employer.
  url: string
  website?: string
  org?: string
  year?: string
  published?: string
  family?: string
}
export type PublicPerson = {
  programCheck?: 'Paradigm Fellowship'
  ycBatches?: string[]
  ycReview?: {
    research?: {
      position: number
      status: string
      evidence: string
      next: string
      links: string[]
    }
    stage: string
    note: string
    history: string
    ended: string
    acquired: string
    recent: boolean
    active: number
    date: string
  }
  activeFounder?: boolean
  leadership?: boolean
  socialChecks?: import('./social').SocialCheck[]
  socialLinks?: import('./types').SocialLinks
  foundingSource?: string
  readiness?: import('./founders').Readiness
  basis?: import('./priority').FounderBasis
  founder?: import('./founders').FounderReview
  photo?: import('./types').ProfilePhoto
  id: string
  name: string
  org?: string
  role?: string
  teams: string[]
  fields: string[]
  tags: string[]
  credits: PublicCredit[]
}
export type Directory = {
  ycOrder?: string[]
  sectors: { id: string; name: string }[]
  companies: { name: string; sector: string; focus: string; aliases: string[] }[]
  people: PublicPerson[]
  sources: { name: string; url: string }[]
}

export function creditTitleUrl(credit: PublicCredit) {
  return credit.kind === 'Organization' ? credit.website : credit.url
}

const publicationDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
export function creditDate(credit: PublicCredit) {
  return credit.published ? publicationDate.format(Date.parse(credit.published)) : credit.year
}

const filler = new Set(
  'find show me who has have had built worked working people person researchers researcher with experience building work on in at the for and of from an a about doing'.split(
    ' '
  )
)
const synonyms: Record<string, string[]> = {
  ai: ['artificial intelligence', 'machine learning'],
  ml: ['machine learning', 'artificial intelligence'],
  llm: ['language model', 'foundation model'],
  rl: ['reinforcement learning'],
  llms: ['language model', 'foundation model'],
  robots: ['robot'],
  robotics: ['robot'],
  founders: ['founder'],
  engineers: ['engineer'],
  coreauto: ['core automation'],
  '3d': ['3d', 'three dimensional'],
  biotech: ['biotechnology'],
  chips: ['semiconductor', 'chip'],
  spaceflight: ['aviation', 'space'],
}
export function terms(q: string) {
  const tokens = fold(q).split(' ').filter(Boolean)
  const core = tokens.filter((t) => !filler.has(t))
  return (core.length ? core : tokens).map((t) => [t, ...(synonyms[t] || [])])
}
// Keep partial matching in autocomplete. A free-text acronym such as ACH
// must match a token, and never a substring of a surname or another word.
export function matches(text: string, words: string[][], prefix = false) {
  const body = ' ' + text + ' '
  return words.every((alts) =>
    alts.some(
      (t) =>
        body.includes(' ' + t + (prefix ? '' : ' ')) ||
        (t.length > 3 &&
          (t.endsWith('s')
            ? body.includes(' ' + t.slice(0, -1) + ' ')
            : body.includes(' ' + t + 's ')))
    )
  )
}
export type Group = {
  id: string
  name: string
  kind: string
  url: string
  role?: string
  ids: string[]
}
// Keep individual commit links on profiles, with one common key per repository.
export function repositoryURL(url: string) {
  return url.match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?=\/commits\?author=)/i)?.[0]
}
export function repositoryTags(url: string) {
  if (
    /github\.com\/(paradigmxyz\/reth|alloy-rs\/alloy|foundry-rs\/foundry|rust-lang\/rust)/i.test(
      url
    )
  )
    return 'Rust open source'
  if (url.includes('github.com/ithacaxyz/'))
    return 'Ithaca open source' + (url.endsWith('/porto') ? '' : ' Rust')
  return ''
}
export function creditRole(c: PublicCredit) {
  if (c.kind === 'Paper')
    return /^(?:first |co-|lead )?author$/i.test(c.role)
      ? 'Research ' + c.role.toLowerCase()
      : c.role
  if (c.kind !== 'Project') return c.role
  if (/^(speaker|presenter|video credit)$/i.test(c.role)) return c.role
  if (/^(?:co-)?author$/i.test(c.role)) {
    if (/\/(?:research|publications?)\//.test(c.url)) return 'Research ' + c.role.toLowerCase()
    if (/\/(?:cookbook|docs|guides?|tutorials?)\//.test(c.url))
      return 'Guide ' + c.role.toLowerCase()
    return 'Article ' + c.role.toLowerCase()
  }
  return c.role
}
export function displayRole(p: Pick<PublicPerson, 'role' | 'org'>, work: PublicCredit) {
  if (!work) return p.role || ''
  if (
    p.role &&
    !/^(?:project credit|publication (?:credit|affiliation)|listed affiliation)$/i.test(p.role) &&
    (!work.org || p.org === work.org)
  )
    return p.role
  return creditRole(work)
}
export function networkSearchName({ id, name }: Pick<Group, 'id' | 'name'>) {
  if (id === 'rust') return 'Rust compiler repository rustc'
  if (id === 'porto') return 'Porto Relay Ithaca'
  if (id === 'spc') return 'South Park Commons SPC'
  if (id === 'thiel') return 'Thiel Fellows Fellowship'
  if (id === 'z-fellows') return 'Z Fellows ZFellows'
  return id === 'yc' ? 'YC ' + name : name
}

export function workKey(c: PublicCredit) {
  return (repositoryURL(c.url) || c.url) + '|' + fold(c.title)
}

// One roster for related projects. Keep the original credit and source on each profile.
const mergedProjects = new Map([
  ['https://rust-lang.org/governance/teams/compiler/|rust compiler', 'rust'],
  ['https://github.com/rust-lang/rust|rust repository', 'rust'],
  ['https://github.com/ithacaxyz/porto|porto', 'porto'],
  ['https://github.com/ithacaxyz/relay|porto relay', 'porto'],
])
const programs = new Map([
  ['Thiel Fellows', ['thiel', 'Thiel Fellow']],
  ['Z Fellows', ['z-fellows', 'Z Fellows alum']],
  ['Neo Scholars', ['neo', 'Neo Scholar']],
  ['South Park Commons', ['spc', 'SPC member']],
])
const projectEvidence = new Set([
  'Instacart|Blueberry',
  'AssemblyAI|Universal-1 multilingual speech recognition',
  'AssemblyAI|Universal-2 speech recognition and transcript formatting',
])

// Preserve every credit on the profile. Only team evidence creates membership.
export function groupKey(c: PublicCredit) {
  const program = programs.get(c.title)
  if (program) return c.kind === 'Achievement' && c.role === program[1] ? program[0] : ''
  if (projectEvidence.has(c.org + '|' + c.title)) return ''
  const key = workKey(c)
  const merged = mergedProjects.get(key)
  if (c.title.endsWith(' · X list'))
    return c.role === 'Self-reported fellow' && communityProject(c.title.replace(' · X list', ''))
      ? key
      : ''
  if (c.title === 'Macrogrants') return /^(Director|Review board)$/.test(c.role) ? key : ''
  if (c.kind !== 'Project') return ''
  if (communityProject(c.title)) return /^(?:(?:co-)?founder|fellow)$/i.test(c.role) ? key : ''
  if (repositoryURL(c.url)) {
    const commits = Number(c.role.match(/^(?:Contributor · )?(\d+) commits?$/)?.[1])
    return commits >= 3 ? merged || key : ''
  }
  // A founding pair, patent, talk, byline or hack-week entry alone is not a product team.
  if (
    /marketing|research review|project backing|author|speaker|presenter|video credit|filmmaker|writer|inventor|founder|recommended by/i.test(
      c.role
    ) ||
    /hack-?week|\/customers\//i.test(c.url) ||
    /\bprototype\b/i.test(c.title)
  )
    return ''
  if (
    /\b(?:benchmarks?|bench)\b/.test(fold(c.title)) &&
    !/contributor|maintainer|engineer|lead/i.test(c.role)
  )
    return ''
  return merged || key
}
export function communityProject(title: string) {
  return /^(hackher house|.* hacker house|.* fellowship( \d{4})?)$/.test(fold(title))
}
export function indexDirectory(data: Directory) {
  const byId = new Map(data.people.map((p) => [p.id, p]))
  const sectors = new Map(data.sectors.map((s) => [s.id, s.name]))
  const fieldCounts = new Map<string, number>()
  const groups = new Map<string, Group>()
  const companies = new Map(data.companies.map((c) => [c.name, c]))
  const aliases = new Map<string, string>()
  for (const c of data.companies)
    for (const a of [c.name, ...c.aliases]) {
      if (a === c.name || !['luma', 'scale', 'figure', 'modal', 'fair', 'cfs'].includes(fold(a)))
        aliases.set(fold(a), c.name)
    }
  const roster = new Map(data.companies.map((c) => [c.name, [] as string[]]))
  const rows = data.people
    .map((p) => {
      for (const field of new Set(p.fields))
        fieldCounts.set(field, (fieldCounts.get(field) || 0) + 1)
      if (p.programCheck === 'Paradigm Fellowship') {
        const id = 'paradigm-review'
        const pending = groups.get(id) || {
          id,
          name: 'Private · Paradigm Fellowship to verify',
          kind: 'Directory',
          url: 'https://www.paradigm.xyz/',
          ids: [] as string[],
        }
        pending.ids.push(p.id)
        groups.set(id, pending)
      }
      if (p.ycBatches?.length) {
        const yc = groups.get('yc') || {
          id: 'yc',
          name: 'Y Combinator founders',
          kind: 'Directory',
          url: 'https://www.ycombinator.com/founders',
          ids: [] as string[],
        }
        yc.ids.push(p.id)
        groups.set(yc.id, yc)
      }
      for (const c of p.credits) {
        const key = groupKey(c)
        if (!key) continue
        const kind = c.title.endsWith(' · X list')
          ? 'X list'
          : c.kind === 'Paper'
            ? 'Paper'
            : c.kind === 'Project'
              ? 'Project'
              : 'Directory'
        const g = groups.get(key) || {
          id: key,
          name:
            key === 'rust' ? 'Rust' : key === 'porto' ? 'Porto' : c.title.replace(' · X list', ''),
          kind,
          url:
            key === 'rust'
              ? 'https://github.com/rust-lang/rust'
              : key === 'porto'
                ? 'https://github.com/ithacaxyz/porto'
                : key === 'thiel'
                  ? 'https://thielfellowship.org/'
                  : repositoryURL(c.url) || c.url,
          role: c.role,
          ids: [] as string[],
        }
        if (!g.ids.includes(p.id)) g.ids.push(p.id)
        groups.set(key, g)
      }
      for (const t of p.teams) roster.get(t)?.push(p.id)
      const name = fold(p.name)
      const org = fold(p.org || '')
      const top = fold(
        [
          p.org,
          p.role,
          ...p.tags,
          ...p.teams,
          ...p.teams.flatMap((t) => companies.get(t)?.aliases || []),
        ].join(' ')
      )
      const body = fold(
        [
          p.name,
          top,
          p.ycBatches?.length ? 'YC Y Combinator' : undefined,
          ...(p.ycBatches || []),
          ...(p.ycBatches && p.ycBatches.length > 1 ? ['repeat founder'] : []),
          p.ycReview?.history,
          p.ycReview?.stage,
          p.ycReview?.research?.status,
          p.ycReview?.recent ? 'recent transition' : undefined,
          p.basis?.summary,
          p.basis?.contribution?.text,
          p.basis?.alumni?.text,
          p.basis?.alumni?.field,
          ...(p.basis?.sources.flatMap((c) => [c.text, c.url]) || []),
          ...p.fields.map((id) => sectors.get(id)),
          ...p.credits.flatMap((c) => [
            c.title,
            creditRole(c),
            c.specialty,
            c.roleProof?.title,
            ...(c.topics || []),
            c.org,
            c.role,
            c.result?.team,
            c.result?.medal,
            c.result && c.year,
          ]),
        ].join(' ')
      )
      const awards = p.credits.filter(
        (c): c is PublicCredit & { result: Result } => c.kind === 'Achievement' && !!c.result
      )
      const work =
        p.credits.find(
          (c) =>
            c.kind === 'Project' ||
            c.kind === 'Paper' ||
            (c.kind === 'Achievement' && c.role === 'Gold medalist')
        ) ||
        p.credits.find((c) => c.kind !== 'Organization') ||
        p.credits[0]
      const score =
        Number(!!p.org) * 10 +
        Number(!!p.teams.length) * 5 +
        Number(work.kind === 'Project') * 5 +
        Math.min(p.credits.length, 6) +
        Math.min(p.tags.length, 3)
      return {
        p,
        facts: evidence(p, companies, aliases),
        name,
        org,
        names: name.split(' '),
        body,
        top,
        work,
        awards,
        score,
      }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  for (const [key, g] of groups) if (g.ids.length < 2) groups.delete(key)
  const networks = [...groups.values()].sort(
    (a, b) =>
      b.ids.length - a.ids.length || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  )
  // Resolve existing links after enumeration so aliases never inflate counts.
  for (const [alias, id] of mergedProjects) {
    const group = groups.get(id)
    if (group) groups.set(alias, group)
  }
  // Autocomplete counts use the very same rows and evidence as a committed search.
  // Start a company query with its credited people rather than scanning every person.
  const byCompany = new Map<string, typeof rows>()
  const exactNames = new Set<string>()
  for (const row of rows) {
    exactNames.add(row.name)
    for (const org of new Set(row.facts.map((f) => f.company))) {
      if (!org) continue
      let list = byCompany.get(org)
      if (!list) byCompany.set(org, (list = []))
      list.push(row)
    }
  }
  return {
    ycOrder: new Map((data.ycOrder || []).map((id, i) => [id, i])),
    byCompany,
    exactNames,
    rows,
    networks,
    byId,
    groups,
    roster,
    sectors,
    fieldCounts,
    companies,
    firms: data.companies,
  }
}
export type PublicIndex = ReturnType<typeof indexDirectory>

// Build one stable ring so the end of one cycle can share a day with
// the start of the next. Also space collaborators across the seam.
const dailySize = 5
type Rows = PublicIndex['rows']
function sameTeam(a: Rows[number], b: Rows[number]) {
  if (a.org && a.org === b.org) return true
  const left = a.p.founder!.evidence
  const right = b.p.founder!.evidence
  return [left.work, left.range].some(
    (c) => c && (c.url === right.work?.url || c.url === right.range?.url)
  )
}

function rotation(rows: Rows) {
  const ring = rows.filter((row) => row.p.founder).sort((a, b) => a.p.id.localeCompare(b.p.id))
  const size = ring.length
  function fits(row: Rows[number], slot: number) {
    for (let d = 1; d < dailySize; d++) {
      if (sameTeam(row, ring[(slot + d) % size]) || sameTeam(row, ring[(slot + size - d) % size]))
        return false
    }
    return true
  }
  if (size >= dailySize * 2) {
    for (let i = 0; i < size; i++) {
      if (fits(ring[i], i)) continue
      // Move both builders only if neither conflicts with their new neighbors.
      for (let distance = dailySize; distance <= size - dailySize; distance++) {
        const j = (i + distance) % size
        if (fits(ring[i], j) && fits(ring[j], i)) {
          ;[ring[i], ring[j]] = [ring[j], ring[i]]
          break
        }
      }
    }
  }
  return ring
}

export function dailyBuilders(index: PublicIndex, date: string) {
  const ring = rotation(index.rows)
  if (!ring.length) return { rows: ring, today: 0 }
  const day = Math.floor((Date.parse(date) - Date.UTC(2026, 11, 1)) / 86400000)
  const step = Math.min(
    dailySize,
    new Set(ring.map((r) => r.org || r.p.founder!.evidence.work?.url)).size
  )
  const start = (((day * step) % ring.length) + ring.length) % ring.length
  const picks: Rows = []
  const rest: Rows = []
  for (const row of ring.slice(start).concat(ring.slice(0, start))) {
    // Small or highly concentrated catalogs may not admit five independent picks.
    if (picks.length < dailySize && !picks.some((other) => sameTeam(row, other))) picks.push(row)
    else rest.push(row)
  }
  return { rows: picks.concat(rest), today: picks.length }
}

// Take the next five and wrap only after every entry has been shown.
// Keep the original order across the wrap so Rising ranks stay ascending.
export function builderBatch<T>(entries: T[], round: number, size = dailySize) {
  if (entries.length <= size) return entries
  const start = (round * size) % entries.length
  const end = start + size
  const wrapped = Math.max(0, end - entries.length)
  return entries.slice(0, wrapped).concat(entries.slice(start, end))
}

type Suggestion = {
  name: string
  kind: 'Company' | 'Field' | 'Network' | 'Person'
  params: Record<string, string>
  photo?: string
  detail?: string
}

// Suggest named destinations. Free-form queries still use the full people search.
export function suggestDirectory(index: PublicIndex, text: string) {
  const q = fold(text)
  if (!q) return []
  const hits: (Suggestion & { rank: number })[] = []
  const rank = (name: string) => {
    if (name === q) return 4
    if (name.startsWith(q + ' ')) return 3
    if (name.startsWith(q)) return 2
    return name.includes(' ' + q) ? 1 : 0
  }
  for (const { name, aliases } of index.companies.values()) {
    const score = Math.max(rank(fold(name)), ...aliases.map((alias) => rank(fold(alias))))
    if (score) hits.push({ name, kind: 'Company', rank: score, params: { team: name } })
  }
  for (const [field, name] of index.sectors) {
    const score = Math.max(rank(fold(name)), field === q ? 3 : 0)
    if (score) hits.push({ name, kind: 'Field', rank: score, params: { field } })
  }
  for (const { p, name } of index.rows) {
    const score = rank(name)
    if (score)
      hits.push({
        name: p.name,
        kind: 'Person',
        rank: score,
        params: { id: p.id, q: p.name },
        photo: p.photo?.path,
        detail: p.org,
      })
  }
  for (const { id, name } of index.networks) {
    const score =
      id === 'yc' && q === 'yc'
        ? 4
        : Math.max(rank(fold(name)), rank(fold(networkSearchName({ id, name }))))
    if (score) hits.push({ name, kind: 'Network', rank: score, params: { group: id } })
  }
  return hits
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 5)
    .map(({ rank, ...hit }) => ({ ...hit, exact: rank === 4 }))
}

export function findPeople(index: PublicIndex, q: string, field = '', team = '', group = '') {
  return searchDirectory(index, q, field, team, group).rows
}

export function searchDirectory(
  index: PublicIndex,
  q: string,
  field = '',
  team = '',
  group = '',
  readiness?: Facet,
  order?: Order,
  literal = false
) {
  const resolved = literal ? q : resolveQuery(index, q)
  const competition = olympiadIntent(fold(resolved))
  const query = competition?.rest ?? fold(resolved)
  const words = query.split(' ').some((t) => !filler.has(t)) || !competition ? terms(query) : []
  const counts = new Map<EventCode, number>()
  const evidenceCounts = new Map<Facet, number>()
  function passes(p: PublicPerson) {
    const facts = evidenceFor(p)
    for (const key of facts) evidenceCounts.set(key, (evidenceCounts.get(key) || 0) + 1)
    return !readiness || facts.includes(readiness)
  }
  let total = 0
  group = mergedProjects.get(group) || group
  const groupIds = group ? new Set(index.groups.get(group)?.ids) : undefined
  const rosterIds = team ? new Set(index.roster.get(team)) : undefined
  const fullName = query.includes(' ') && index.exactNames.has(query)
  const intent = !competition && !fullName && investorIntent(query || team, index.firms, team)
  const candidates = intent && intent.org ? index.byCompany.get(intent.org) || [] : index.rows
  const hits = candidates.filter(
    (r) =>
      (!order || eligible(r.p, order)) &&
      (!groupIds || groupIds.has(r.p.id)) &&
      (!rosterIds || rosterIds.has(r.p.id)) &&
      (!field || r.p.fields.includes(field)) &&
      (fullName ? r.name === query : !!intent || matches(r.body, words))
  )
  if (competition) {
    const rows: typeof hits = []
    const { event, ...other } = competition.filter
    for (const row of hits) {
      const matches = row.awards.filter((c) => qualifies(c.result, c.year, other))
      if (!matches.length) continue
      const awards = event ? matches.filter((c) => c.result.event === event) : matches
      if (awards.length && passes(row.p)) rows.push({ ...row, awards, work: awards[0] })
      if (readiness && !evidenceFor(row.p).includes(readiness)) continue
      total++
      for (const code of new Set(matches.map((c) => c.result.event)))
        counts.set(code, (counts.get(code) || 0) + 1)
    }
    rows.sort(
      (a, b) =>
        Number(!!b.p.org) - Number(!!a.p.org) ||
        medals.indexOf(a.awards[0].result.medal) - medals.indexOf(b.awards[0].result.medal) ||
        b.awards.length - a.awards.length ||
        b.score - a.score
    )
    return { rows, counts, total, evidenceCounts, resolved }
  }
  if (intent) {
    const rows = investorRows(hits, intent, !query && !!team).filter(({ p }) => passes(p))
    return { rows, counts, total, evidenceCounts, resolved }
  }
  const filtered = hits
    .filter(({ p }) => passes(p))
    .map((row) => {
      const work = group
        ? row.p.credits.find((c) => groupKey(c) === group)
        : words.length
          ? row.p.credits.find((c) => (!team || c.org === team) && matches(fold(c.title), words))
          : undefined
      return work ? { ...row, work } : row
    })
  if (group && group !== 'rust' && repositoryURL(filtered[0]?.work.url || '')) {
    const commits = (c: PublicCredit) => Number(c.role.match(/(\d+) commits?$/)?.[1] || 0)
    filtered.sort((a, b) => commits(b.work) - commits(a.work))
  }
  // Apply the published order before pagination, without overriding name relevance.
  if (!order && !team && (!group || group === 'yc')) {
    const roster = (group === 'yc' && !query) || query === 'yc' || query === 'y combinator'
    const review = query === 'recent transition'
    if (roster || review) {
      const position = (p: PublicPerson) =>
        (review ? p.ycReview?.research?.position : index.ycOrder.get(p.id)) ??
        Number.MAX_SAFE_INTEGER
      filtered.sort((a, b) => position(a.p) - position(b.p))
      return { rows: filtered, counts, total, evidenceCounts, resolved }
    }
  }
  if (!words.length && !team) return { rows: filtered, counts, total, evidenceCounts, resolved }
  const rank = (r: (typeof hits)[number]) => {
    if (!query) return r.score + Number(r.p.org === team) * 30
    if (r.name === query) return 1000
    if (r.name.startsWith(query)) return 500
    if (r.name.includes(query) || words.every(([t]) => r.names.includes(t))) return 400
    if (r.org === query) return 200 + r.score
    return (r.top.includes(query) ? 90 : r.body.includes(query) ? 45 : 0) + r.score
  }
  const rows = filtered
    .map((r) => ({ r, n: rank(r) }))
    .sort((a, b) => b.n - a.n)
    .map((v) => v.r)
  return { rows, counts, total, evidenceCounts, resolved }
}

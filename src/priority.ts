import {
  hasFoundingRole,
  isContributor,
  isOwnershipRole,
  type Citation,
  type EvidenceProfile,
} from './founders'

export type Contribution = Citation & { role?: string; identity?: string; project?: true }
export type FounderBasis = {
  contribution?: Contribution
  emerging: boolean
  identity?: string
  alumni?: { text: string; url: string; year: string; field?: string }
  execution: 'release' | 'project' | 'research' | 'writing' | 'talk'
  role?: string
  prior?: boolean
  // Explicit owner review of a repeat founder. Past work alone cannot opt someone in.
  returning?: true
  foundingSource?: string
  repeat?: 'independent' | 'supporting'
  sources: Citation[]
  summary: string
  narrative?: boolean
}

export const day = (s: string) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return
  const n = Date.parse(s)
  if (Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s) return n / 86400000
}

// The directory carries facts, not weights. Each check can contribute
// one point. Null leaves the point unresolved, including in the total.
type Point = 0 | 0.5 | 1 | null
function assess(basis: FounderBasis, date: string) {
  const today = day(date)
  let latest = ''
  let age = Infinity
  for (const { published } of basis.sources) {
    if (!published || today === undefined) continue
    const when = day(published)
    if (when === undefined || when > today || today - when >= age) continue
    latest = published
    age = today - when
  }

  const { execution, role, repeat } = basis
  const scope = basis.contribution?.role
  const building = execution === 'release' || execution === 'project'
  const criteria = {
    execution: building || basis.contribution?.project ? 1 : 0.5,
    ownership:
      isOwnershipRole(role) || isOwnershipRole(scope)
        ? 1
        : isContributor(role) || isContributor(scope) || scope === 'Sole author'
          ? 0.5
          : null,
    repeat: !repeat ? null : building && repeat === 'independent' ? 1 : 0.5,
    recency: !latest ? null : age <= 365 ? 1 : age <= 730 ? 0.5 : 0,
  } satisfies Record<string, Point>

  let value = 0
  let unknown = 0
  for (const point of Object.values(criteria)) {
    if (point === null) unknown++
    else value += point
  }
  return { value, upper: value + unknown, unknown, criteria, latest }
}

export type Assessment = ReturnType<typeof assess>
export function scoreLabel({ value, upper }: Assessment) {
  return value === upper ? value.toFixed(1) : value.toFixed(1) + '–' + upper.toFixed(1)
}

function excludedFounder(p: EvidenceProfile) {
  if (p.activeFounder) return true
  const reviewed = p.basis?.returning && p.basis.prior && p.basis.emerging &&
    p.basis.repeat === 'independent' && new Set(p.basis.sources.map(s => s.url)).size >= 2
  return hasFoundingRole(p) && !reviewed
}

export function founderScore(basis: FounderBasis, date: string) {
  if (excludedFounder({ basis })) return { value: 'N/A' as const }
  return assess(basis, date)
}

export function readinessAssessment(p: EvidenceProfile, date: string) {
  if (excludedFounder(p)) return 'N/A'
  return p.basis ? assess(p.basis, date) : 'Unknown'
}

export type Order = 'meet' | 'ranked'
export function eligible(p: EvidenceProfile, order: Order) {
  return !!p.basis && (order === 'ranked' || (p.basis.emerging && !excludedFounder(p)))
}

export function readinessValue(p: EvidenceProfile, date: string) {
  const result = readinessAssessment(p, date)
  return typeof result === 'string' ? result : result.value
}

type Candidate = { p: EvidenceProfile & { id: string; name: string; org?: string } }
export function rankPeople<T extends Candidate>(hits: T[], date: string) {
  const founders: T[] = []
  const scored = hits.flatMap((row) => {
    if (!row.p.basis) return []
    const result = readinessAssessment(row.p, date)
    if (typeof result === 'string') {
      founders.push(row)
      return []
    }
    return [{ row, value: result.value, latest: result.latest, unknown: result.unknown }]
  })
  const places = new Map<string, { rank: number; tied: boolean }>()
  const rows: T[] = []
  // Never use the optimistic end of a range for a rank or tiebreak.
  scored.sort(
    (a, b) =>
      b.value - a.value ||
      a.unknown - b.unknown ||
      Number(b.row.p.basis?.emerging) - Number(a.row.p.basis?.emerging) ||
      b.latest.localeCompare(a.latest) ||
      a.row.p.name.localeCompare(b.row.p.name) ||
      a.row.p.id.localeCompare(b.row.p.id)
  )
  // Mix evidence types and affiliations within the same score only. All tied people, including
  // those beyond the visible page, share one competition rank.
  for (let start = 0; start < scored.length;) {
    let end = start
    const buckets = [[], []] as T[][]
    const teams = new Map<string, number>()
    const works = new Map<string, number>()
    const peers = []
    while (end < scored.length && scored[end].value === scored[start].value) {
      const { row } = scored[end++]
      const evidence = row.p.basis!
      const bucket = evidence.execution === 'research' ? 1 : 0
      const work = evidence.sources
        .slice(0, 2)
        .map((c) => c.url)
        .sort()
        .join('|')
      const team = bucket + '|' + (row.p.org || work)
      const round = teams.get(team) || 0
      const shared = works.get(work) || 0
      teams.set(team, round + 1)
      works.set(work, shared + 1)
      peers.push({ row, round, shared, bucket })
    }
    // Show distinct bodies of work before returning to the same pair of citations.
    for (const peer of peers.sort(
      (a, b) =>
        Number(a.shared > 0) - Number(b.shared > 0) || a.round - b.round || a.shared - b.shared
    ))
      buckets[peer.bucket].push(peer.row)
    // A large wave of recent papers should not hide shipped work at
    // the same score. Every row in both buckets keeps the same rank.
    for (let i = 0; i < Math.max(...buckets.map((b) => b.length)); i++)
      for (const bucket of buckets) {
        const row = bucket[i]
        if (!row) continue
        places.set(row.p.id, { rank: start + 1, tied: end - start > 1 })
        rows.push(row)
      }
    start = end
  }
  // Retain reviewed founders and their evidence without assigning a place.
  return { rows: rows.concat(founders), places }
}

export const peopleSorts = [
  ['readiness', 'Founder readiness'],
  ['relevance', 'Relevance'],
  ['name', 'Name (A–Z)'],
] as const

// Sort only after search and filtering. Leave unranked matches in search
// order, including founders and people without a scoring basis.
export function orderDirectory<T extends Candidate>(
  hits: T[],
  date: string,
  sort: (typeof peopleSorts)[number][0] = 'readiness'
) {
  if (sort !== 'readiness') {
    const rows =
      sort === 'name'
        ? hits
            .slice()
            .sort((a, b) => a.p.name.localeCompare(b.p.name) || a.p.id.localeCompare(b.p.id))
        : hits
    return { rows, places: new Map<string, { rank: number; tied: boolean }>() }
  }
  const { rows, places } = rankPeople(hits, date)
  return {
    rows: rows.filter((r) => places.has(r.p.id)).concat(hits.filter((r) => !places.has(r.p.id))),
    places,
  }
}

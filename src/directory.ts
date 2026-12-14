import { olympiadIntent, qualifies, medals, type Result, type EventCode } from './olympiads'
export type PublicCredit = {
  result?: Result
  kind: 'Organization' | 'Project' | 'Paper' | 'Achievement'
  title: string
  role: string
  // The citation can be a third party even when the credit names an employer.
  url: string
  website?: string
  org?: string
  year?: string
}
export type PublicPerson = {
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
  sectors: { id: string; name: string }[]
  companies: { name: string; sector: string; focus: string; aliases: string[] }[]
  people: PublicPerson[]
  sources: { name: string; url: string }[]
}

export function creditTitleUrl(credit: PublicCredit) {
  return credit.kind === 'Organization' ? credit.website : credit.url
}

export function fold(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim()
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
function closeName(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false
  if (a.length > b.length) return closeName(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}
export function matches(text: string, words: string[][], names?: string[]) {
  return words.every(
    (alts) =>
      alts.some((t) =>
        t.length <= 2 ? (' ' + text + ' ').includes(' ' + t + ' ') : text.includes(t)
      ) || names?.some((n) => closeName(alts[0], n))
  )
}
export type Group = { id: string; name: string; kind: string; url: string; ids: string[] }
export function groupKey(c: PublicCredit) {
  if (
    c.kind === 'Paper' ||
    c.kind === 'Project' ||
    c.title === 'Macrogrants' ||
    c.title === 'Amazing People' ||
    c.title.endsWith(' · X list')
  ) {
    return c.url + '|' + fold(c.title)
  }
  return ''
}
export function indexDirectory(data: Directory) {
  const byId = new Map(data.people.map((p) => [p.id, p]))
  const sectors = new Map(data.sectors.map((s) => [s.id, s.name]))
  const groups = new Map<string, Group>()
  const companies = new Map(data.companies.map((c) => [c.name, c]))
  const roster = new Map(data.companies.map((c) => [c.name, [] as string[]]))
  const rows = data.people
    .map((p) => {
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
          name: c.title.replace(' · X list', ''),
          kind,
          url: c.url,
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
          ...p.fields.map((id) => sectors.get(id)),
          ...p.credits.flatMap((c) => [
            c.title,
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
        Math.min(p.tags.length, 3) +
        Number(/founder|ceo|professor/i.test(p.role || '')) * 5
      return { p, name, org, names: name.split(' '), body, top, work, awards, score }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  for (const [key, g] of groups) if (g.ids.length < 2) groups.delete(key)
  const networks = [...groups.values()].sort(
    (a, b) =>
      Number(a.kind === 'Paper') - Number(b.kind === 'Paper') ||
      b.ids.length - a.ids.length ||
      a.name.localeCompare(b.name)
  )
  return { rows, networks, byId, groups, roster, sectors, companies }
}
export type PublicIndex = ReturnType<typeof indexDirectory>
export function findPeople(index: PublicIndex, q: string, field = '', team = '', group = '') {
  return searchDirectory(index, q, field, team, group).rows
}

export function searchDirectory(
  index: PublicIndex,
  q: string,
  field = '',
  team = '',
  group = '',
  photosOnly = false
) {
  const competition = olympiadIntent(fold(q))
  const query = competition?.rest ?? fold(q)
  const words = query.split(' ').some((t) => !filler.has(t)) || !competition ? terms(query) : []
  const counts = new Map<EventCode, number>()
  let total = 0
  const members = group
    ? new Set(index.groups.get(group)?.ids)
    : team
      ? new Set(index.roster.get(team))
      : undefined
  const hits = index.rows.filter(
    (r) =>
      (!photosOnly || !!r.p.photo) &&
      (!members || members.has(r.p.id)) &&
      (!field || r.p.fields.includes(field)) &&
      matches(r.body, words, r.names)
  )
  if (competition) {
    const rows: typeof hits = []
    const { event, ...other } = competition.filter
    for (const row of hits) {
      const matches = row.awards.filter((c) => qualifies(c.result, c.year, other))
      if (!matches.length) continue
      total++
      for (const code of new Set(matches.map((c) => c.result.event)))
        counts.set(code, (counts.get(code) || 0) + 1)
      const awards = event ? matches.filter((c) => c.result.event === event) : matches
      if (awards.length) rows.push({ ...row, awards, work: awards[0] })
    }
    rows.sort(
      (a, b) =>
        Number(!!b.p.org) - Number(!!a.p.org) ||
        medals.indexOf(a.awards[0].result.medal) - medals.indexOf(b.awards[0].result.medal) ||
        b.awards.length - a.awards.length ||
        b.score - a.score
    )
    return { rows, counts, total }
  }
  if (!words.length && !team) return { rows: hits, counts, total }
  const rank = (r: (typeof hits)[number]) => {
    if (!query) return r.score + Number(r.p.org === team) * 30
    if (r.name === query) return 1000
    if (r.name.startsWith(query)) return 500
    if (
      r.name.includes(query) ||
      words.every(([t]) => r.names.some((n) => n === t || closeName(t, n)))
    )
      return 400
    if (r.org === query) return 200 + r.score
    return (r.top.includes(query) ? 90 : r.body.includes(query) ? 45 : 0) + r.score
  }
  const rows = hits
    .map((r) => ({ r, n: rank(r) }))
    .sort((a, b) => b.n - a.n)
    .map((v) => v.r)
  return { rows, counts, total }
}

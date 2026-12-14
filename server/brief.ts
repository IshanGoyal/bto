import type { Store } from './store'
import type { Lead, Person } from '../src/types'
import { directRole } from '../src/types'
import { createHash } from 'node:crypto'

export const dateInLA = (now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(now)
export type RoleCheck = {
  id: string
  name: string
  company: string
  url: string
  date: string
  status: 'Both names found' | 'Review page' | 'Unavailable'
}
export function introductions(store: Store, target: Person, anchors: Set<string>) {
  // Only a shared project or paper is evidence of a possible introduction.
  const paths: { id: string; name: string; work: string; url: string }[] = []
  if (anchors.size)
    for (const b of store.profile(target.id).branches) {
      if (!['Project', 'Paper'].includes(b.kind)) continue
      for (const p of b.people)
        if (anchors.has(p.id) && !paths.some((a) => a.id === p.id))
          paths.push({ id: p.id, name: p.name, work: b.title, url: b.url })
    }
  return paths.slice(0, 3)
}
export function brief(store: Store, now = new Date()) {
  const { marks, leads } = store.saved()
  const anchors = new Set(Object.keys(marks).filter((k) => marks[k].pinned || marks[k].watch))
  const interests = new Set(store.people.filter((p) => anchors.has(p.id)).flatMap((p) => p.sectors))
  const date = dateInLA(now)
  const age = (l: Lead) => (+now - Date.parse(l.published || l.observed)) / 86400000
  const current = leads
    .filter((l) => l.status === 'open' && age(l) >= 0 && age(l) < 7)
    .sort(
      (a, b) =>
        +!!marks[b.person || '']?.watch - +!!marks[a.person || '']?.watch ||
        (b.published || b.observed).localeCompare(a.published || a.observed)
    )
  const starts = (l: Lead) =>
    /stealth|launch|found(ed|er)|startup|new venture|start(s|ed) (a|an|his|her|their)/i.test(l.text)
  const exits = current.filter(
    (l) => l.move?.from || /leaves|departs|resigns|steps down/i.test(l.text)
  )
  const moves = current.filter((l) => l.move?.to)
  const companies = new Map<string, Set<string>>()
  for (const l of moves) {
    const to = l.move!.to!
    const ids = companies.get(to) || new Set<string>()
    ids.add(l.move!.name)
    companies.set(to, ids)
  }
  const picks = store.people
    .flatMap((p) => {
      if (anchors.has(p.id)) return []
      const match = Object.entries(p.meetings || {}).find(
        ([, m]) => directRole(m) && m.rank && m.built && m.why
      )
      if (!match) return []
      const [company, m] = match
      const paths = introductions(store, p, anchors)
      const shared = store.stats.sectors
        .filter((s) => interests.has(s.id) && p.sectors.includes(s.id))
        .map((s) => s.name)
      const priority =
        (paths.length ? 10 : 0) +
        (shared.length ? 3 : 0) +
        createHash('sha256')
          .update(date + p.id)
          .digest()
          .readUInt32LE(0) /
          2 ** 32
      return [
        {
          id: p.id,
          name: p.name,
          company,
          role: m.role,
          built: m.built!,
          why: m.why!,
          proof: m.proof,
          url: m.workUrl || m.proof,
          shared,
          paths,
          priority,
        },
      ]
    })
    .sort((a, b) => b.priority - a.priority)
  const selected: typeof picks = []
  for (const p of picks)
    if (!selected.some((s) => s.company === p.company) && selected.length < 4) selected.push(p)
  return {
    date,
    asOf: store.get<any>('refresh', null)?.finished || store.stats.signals?.checked,
    personalized: anchors.size > 0,
    picks: selected,
    starts: current.filter(starts).slice(0, 12),
    departures: exits.slice(0, 12),
    arrivals: moves.slice(0, 12),
    watching: current.filter((l) => l.person && marks[l.person]?.watch),
    clusters: [...companies]
      .filter(([, v]) => v.size >= 2)
      .map(([company, names]) => ({ company, names: [...names] })),
    checks: store.get<RoleCheck[]>('role-checks', []),
  }
}
export type Brief = ReturnType<typeof brief>

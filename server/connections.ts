import type { Claim, Mark, Person, WorkCredit, WorkPath } from '../src/types'
import type { Store } from './store'
import { fold } from '../src/investor'
import { ledgers } from './review-data'
const practitioners = ledgers.practitioners
const roles = ledgers.roles

// A digest can credit unrelated projects on one page. Use the full reviewed
// ledger so removing a person from a private view cannot change anyone else's
// branch ID. Keep existing branch and read-state keys for single-work pages.
function multiProjectPages() {
  const titles = new Map<string, string>()
  const pages = new Set<string>()
  type Project = { url: string; title: string }
  const additions: { work?: Project }[] = roles
  const entries: { work: Project[] }[] = [
    ...practitioners.people,
    ...additions.flatMap(({ work }) => (work ? [{ work: [work] }] : [])),
  ]
  for (const { work } of entries) {
    for (const { url, title } of work) {
      const name = fold(title)
      if (titles.has(url) && titles.get(url) !== name) pages.add(url)
      titles.set(url, name)
    }
  }
  return pages
}
const separateProjects = multiProjectPages()

// Keep original citations on each claim. Only the graph key is canonicalized.
export function workKey(c: Claim) {
  // A free-text correction may dispute attribution entirely. Do not use
  // the old title or a replacement link to connect people automatically.
  if (c.source === 'Manual correction') return 'Correction:' + c.kind + ':' + c.url
  // Match the public directory's normalized project titles. The suffix is
  // part of the graph key only. Both credits still cite a single source URL.
  if (c.kind === 'Project' && separateProjects.has(c.url))
    return 'Project:' + c.url + '#project=' + encodeURIComponent(fold(c.title))
  if (c.kind === 'Paper') {
    const arxiv =
      /^https:\/\/(?:doi\.org\/10\.48550\/arxiv\.|arxiv\.org\/abs\/)(\d{4}\.\d{4,5})(?:v\d+)?$/i.exec(
        c.url
      )
    if (arxiv) return 'Paper:https://arxiv.org/abs/' + arxiv[1]
  }
  return c.kind + ':' + c.url
}

type Edge = { credit: WorkCredit; size: number }

// Walk the work credits of saved people once per brief. Each step is a paper
// or a named project. Employers, directories and inferred relationships stay out.
export function savedConnections(store: Store, marks: Record<string, Mark>) {
  const anchors = new Set(
    Object.keys(marks).filter((id) => store.ids.has(id) && (marks[id].pinned || marks[id].watch))
  )
  function visit(person: Person, callback: (other: Person, edge: Edge) => void) {
    const visited = new Set<string>()
    for (const c of person.claims) {
      if (
        (c.kind !== 'Paper' && c.kind !== 'Project') ||
        c.source === 'Manual correction' ||
        c.role === 'Work history'
      )
        continue
      const key = workKey(c)
      const team = store.links
        .get(key)
        ?.filter((index) =>
          store.people[index].claims.some(
            (claim) => claim.role !== 'Work history' && workKey(claim) === key
          )
        )
      if (!team || team.length < 2 || visited.has(key)) continue
      visited.add(key)
      const edge = {
        credit: { id: person.id, name: person.name, work: c.title, url: c.url },
        size: team.length,
      }
      for (const index of team) {
        const other = store.people[index]
        if (other.id !== person.id) callback(other, edge)
      }
    }
  }
  const direct = new Map<string, Map<string, Edge>>()
  for (const id of anchors) {
    visit(store.people[store.ids.get(id)!], (other, edge) => {
      const byAnchor = direct.get(other.id) || new Map<string, Edge>()
      const known = byAnchor.get(id)
      if (!known || edge.size < known.size) byAnchor.set(id, edge)
      direct.set(other.id, byAnchor)
    })
  }
  function pathsFor(person: Person): WorkPath[] {
    if (!direct.size) return []
    const shared = direct.get(person.id)
    if (shared)
      return [...shared.values()]
        .sort((a, b) => a.size - b.size || a.credit.id.localeCompare(b.credit.id))
        .slice(0, 3)
        .map((edge) => edge.credit)

    // Prefer a single short, specific route over many paths through large teams.
    let best: WorkPath | undefined
    let smallest = Infinity
    visit(person, (other, second) => {
      const firstSteps = direct.get(other.id)
      if (!firstSteps || anchors.has(other.id)) return
      for (const { credit, size } of firstSteps.values()) {
        if (credit.id === person.id || size + second.size >= smallest) continue
        if (credit.url === second.credit.url || credit.work === second.credit.work) continue
        smallest = size + second.size
        best = { ...credit, via: { ...second.credit, id: other.id, name: other.name } }
      }
    })
    return best ? [best] : []
  }
  return { anchors, pathsFor }
}

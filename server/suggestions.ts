import { dateInLA, type Suggestion } from '../src/daily'
import { directRole, type Claim, type Mark, type Person, type WorkPath } from '../src/types'
import { norm } from './companies'
import { savedConnections, workKey } from './connections'
import { executiveRole, founderReview } from './founders'
import type { Store } from './store'

// A preprint, its DOI and the proceedings version do not count as three separate works.
function credits(person: Person) {
  const titles = new Set<string>(),
    urls = new Set<string>()
  return person.claims.filter((c) => {
    if (c.kind !== 'Project' && c.kind !== 'Paper') return false
    if (c.evidence === 'Directory' || c.source === 'Manual correction') return false
    if (
      !c.role.trim() ||
      /^(?:work history|project backing|list only|research review|contributor)$/i.test(c.role)
    )
      return false
    const title = norm(c.title.replace(/\s+: .* collaboration \d+$/i, ''))
    const key = workKey(c)
      .slice(c.kind.length + 1)
      .split(/[?#]/)[0]
      .replace(/\/$/, '')
    if (!title || !/^https:\/\//.test(c.url) || urls.has(key) || titles.has(title)) return false
    titles.add(title)
    urls.add(key)
    return true
  })
}

function prompt(p: Person, _work: Claim[], _defaultPair: boolean) { return p.builder?.why || '' }
type Candidate = Suggestion & { sector: string; project?: 'shared' | 'other' }

function workIdea(store: Store, p: Person, path?: WorkPath) {
  const work = credits(p)
  const project = work.filter((c) => c.kind === 'Project' && c.evidence === 'Reviewed')
  const sharedWithAnchor =
    path && !path.via
      ? work.filter((c) => store.links.get(workKey(c))?.includes(store.ids.get(path.id)!))
      : []
  const papers = sharedWithAnchor
    .filter((c) => c.kind === 'Paper')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  const joint = sharedWithAnchor.filter((c) => project.includes(c))
  const chosen = (joint.length >= 2 ? joint : papers.length >= 2 ? papers : project).slice(0, 2)
  if (chosen.length < 2 && !(joint.length && p.builder?.why)) return
  const defaultPair = chosen.every((c, i) => c === project[i])
  const why = prompt(p, chosen, defaultPair)
  if (chosen.length === 1 && !why) return
  const both = chosen.length === 2 && chosen.every((c) => sharedWithAnchor.includes(c))
  return { chosen, why, both }
}

// Reuse the same evidence selection even after this person leaves the daily rotation.
export function conversationFor(store: Store, p: Person, path?: WorkPath) {
  const meetings = Object.values(p.meetings || {})
  if (p.builder?.why || meetings.some((m) => directRole(m) && m.rank && m.built && m.why)) return
  const idea = workIdea(store, p, path)
  if (!idea?.why || meetings.some((m) => m.why === idea.why)) return
  return { why: idea.why, works: idea.chosen.map(({ title, url }) => ({ title, url })) }
}

// Use a calendar rotation within each evidence group. A stable catalog will
// advance through the group before wrapping. No merit scores or writes on open.
function rotate(pool: Candidate[], start: number) {
  if (!pool.length) return []
  pool.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en'))
  return pool.slice(start % pool.length).concat(pool.slice(0, start % pool.length))
}

// A pair of patents can name several inventors. Visit each distinct pair
// before returning to it to show someone else on the same work.
function projectRotation(pool: Candidate[], day: number) {
  const groups = new Map<string, Candidate[]>()
  for (const p of rotate(pool, 0)) {
    const key = [p.url, p.otherUrl].sort().join('|')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(p)
  }
  if (!groups.size) return []
  const turn = Math.floor(day / groups.size)
  const entries = [...groups.values()].map((group) => group[turn % group.length])
  return entries.slice(day % groups.size).concat(entries.slice(0, day % groups.size))
}

export function suggestions(store: Store, marks: Record<string, Mark>, now: Date) {
  const { anchors, pathsFor } = savedConnections(store, marks)
  const interests = new Set([...anchors].flatMap((id) => store.people[store.ids.get(id)!].sectors))
  const catalogued = new Set(store.catalog.people.map((p) => p.id))
  const sectors = new Map(store.stats.sectors.map((s) => [s.id, s.name]))
  const today = dateInLA(now)
  const day = Date.parse(today) / 86400000
  const direct: Candidate[] = [],
    via: Candidate[] = [],
    projects: Candidate[] = [],
    meetings: Candidate[] = []
  for (const p of store.people) {
    const { id, name } = p,
      mark = marks[id]
    if (anchors.has(id) || mark?.passed || mark?.followUp || p.shaper.length) continue
    const roles = Object.entries(p.meetings || {}).filter(([, m]) => directRole(m))
    const reviewed = roles.find(([, m]) => m.rank && m.built && m.why)
    if (!p.builder && (p.kind === 'Leader' || p.kind === 'Founder')) continue
    if (!reviewed && (p.claims.length < 2 || !catalogued.has(id))) continue
    const paths = pathsFor(p)
    const path = paths[0]
    // Preserve direct work connections a save explicitly requested, while
    // keeping executive profiles out of the independent daily rotation.
    const executive = executiveRole(p)
    if (executive && (!path || path.via)) continue
    const shared = p.sectors.filter((s) => interests.has(s)).map((s) => sectors.get(s) || s)
    const sector = p.sectors[0] || ''
    const reason = path
      ? path.via
        ? 'Two steps from ' + path.name
        : 'Shared work with ' + path.name
      : shared.length
        ? 'Shared field · ' + shared[0]
        : sectors.get(sector) || 'Company research'
    const base = { id, name, paths, shared, sector, reason, founder: founderReview(p) }
    if (reviewed) {
      const [company, m] = reviewed
      // Keep mass bylines in the dossier. A place on a hundred-person
      // list gives little evidence of a specific person's contribution.
      if (m.byline && m.byline.authors >= 100) continue
      const entry: Candidate = {
        ...base,
        company,
        role: m.role,
        status: m.status,
        proof: m.proof,
        built: m.built!,
        why: m.why!,
        url: m.workUrl || m.proof,
        otherUrl: m.otherUrl,
        byline: m.byline,
      }
      if (path) (path.via ? via : direct).push(entry)
      else meetings.push(entry)
      continue
    }
    // The cold rotation requires two reviewed projects. A saved anchor
    // can instead bring in two joint papers, or one shared project with
    // a named contribution and an individually curated conversation prompt.
    const idea = workIdea(store, p, path)
    if (!idea) continue
    const { chosen, why, both } = idea
    const patents = chosen.every((c) => c.role === 'Named inventor')
    const isProject = chosen.length === 2 && chosen[0].kind === 'Project'
    const cue = both
      ? (patents ? 'Two patents with ' : isProject ? 'Two projects with ' : 'Two papers with ') +
        path.name
      : path
        ? reason
        : patents
          ? 'Named on two patents'
          : 'Two project credits'
    const [company, m] = roles[0] || []
    const entry: Candidate = {
      ...base,
      reason: cue,
      project: isProject ? (both ? 'shared' : 'other') : undefined,
      company: company || '',
      role: m?.role || '',
      status: m?.status,
      proof: m?.proof || '',
      built: chosen.map((c) => c.role + ' · ' + c.title).join('. '),
      url: chosen[0].url,
      otherUrl: chosen[1]?.url,
      why,
      works: chosen.map(({ title, role, url, date, detail }) => ({
        title,
        role,
        url,
        date,
        detail: p.builder && detail !== title ? detail : undefined,
      })),
    }
    if (path && !path.via) direct.push(entry)
    else projects.push(entry)
  }

  const selected: Candidate[] = []
  function take(pool: Candidate[]) {
    const pick = pool.find(
      (p) =>
        !selected.some(
          (q) =>
            q.id === p.id ||
            q.name === p.name ||
            (p.company && q.company === p.company) ||
            (p.works && q.url === p.url && q.otherUrl === p.otherUrl)
        )
    )
    if (pick) selected.push(pick)
    return !!pick
  }
  // Rotate after filtering so a long run of byline-only records cannot make
  // the next person with a specific question appear on consecutive days.
  const individual = (p: Candidate) =>
    /\?|\bask\b/i.test(p.why) && !p.built.startsWith('Listed author')
  const focused = (pool: Candidate[]) => {
    const withContext = pool.filter((p) => individual(p) || p.works)
    return withContext.length ? withContext : pool
  }
  // Start with the strongest shared pair on the first day of a new
  // interest. Older workspaces have no save date, so never invent one.
  const sharedProjects = direct.filter((p) => p.project === 'shared')
  const start = sharedProjects
    .map((p) => marks[p.paths[0].id]?.interestSince || '')
    .sort()
    .at(-1)
  const freshPairs = start
    ? sharedProjects.filter((p) => marks[p.paths[0].id]?.interestSince === start)
    : sharedProjects
  if (freshPairs.length && start === today) take(rotate(freshPairs, day))
  else take(rotate(focused(direct), day))
  take(rotate(via, day))
  // Keep a cold brief useful when new project credits lack meeting questions.
  if (!selected.some((p) => p.project)) {
    const prepared = projects.filter((p) => p.why)
    take(projectRotation(prepared.length ? prepared : projects, day))
  }

  // Preserve a route outside the user's network. Spacing the remaining
  // choices through the list avoids clusters of names with the same initials.
  const calls = focused(meetings)
  if (!direct.length && !via.length)
    take(
      rotate(
        calls.filter((p) => p.shared.length),
        day
      )
    )
  const slots = 4 - selected.length
  for (let i = 0; i < slots; i++) {
    const pool = rotate(calls, day + Math.floor((i * calls.length) / slots))
    const firstField = selected[0]?.sector
    if (
      selected.length === 3 &&
      selected.every((p) => p.sector === firstField) &&
      take(pool.filter((p) => p.sector !== firstField))
    )
      break
    if (!take(pool) && !take(rotate(meetings, day))) break
  }
  const picks: Suggestion[] = selected.map(({ sector, project, ...pick }) => pick)
  return { picks, personalized: anchors.size > 0 }
}

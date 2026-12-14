import type { BuilderLink, Person, ProgramDirectory } from '../src/types'

type Member = {
  handle: string
  name: string
  existingId?: string
  sectors: string[]
  kind?: Person['kind']
  org?: string
  role?: string
  detail?: string
  past?: boolean
  identitySource?: string
  confirmation?: string
  yearUnspecified?: boolean
}
type Roster = Omit<ProgramDirectory, 'excluded'> & {
  members: Member[]
  excludedStaff: string[]
}

// A curated list is discovery evidence. It cannot create a team, work credit,
// or fellowship claim. Only a separate first-person source supports the latter.
export function addProgram(people: Person[], roster: Roster): ProgramDirectory {
  const { members, excludedStaff, name, captured, url, count, owner, staffSource, related } = roster
  const handles = [...excludedStaff, ...members.map((m) => m.handle)].map((h) => h.toLowerCase())
  if (
    handles.length !== count ||
    new Set(handles).size !== count ||
    handles.some((h) => !/^\w{1,15}$/.test(h))
  )
    throw Error('Check the list count, handles and staff exclusions')
  const byId = new Map(people.map((p) => [p.id, p]))
  const ids = new Set<string>()
  for (const m of members) {
    const { handle, confirmation, detail, org, identitySource } = m
    const profile = 'https://x.com/' + handle
    const id = m.existingId || 'program-x-' + handle.toLowerCase()
    let p = byId.get(id)
    if (ids.has(id) || (m.existingId ? p?.name !== m.name : !!p))
      throw Error('Check program identity for @' + handle)
    ids.add(id)
    if (!p) {
      p = {
        id,
        name: m.name,
        kind: m.kind || 'Contributor',
        aliases: [],
        sectors: m.sectors,
        shaper: [],
        org: org ? org + (m.past ? ' · past' : '') : 'Affiliation unlisted',
        role: m.role || 'Role unlisted',
        claims: [],
        builder: { site: profile, links: [] },
      }
      if (detail && org && m.role) {
        const proof = identitySource || profile
        p.meetings = { [org]: { status: m.past ? 'Past' : 'Self', proof, role: m.role } }
        p.claims.push({
          kind: 'Organization',
          title: org,
          role: (m.past ? 'Former ' : '') + m.role,
          detail,
          url: proof,
          source: new URL(proof).hostname,
          captured,
          skills: [],
          connection: m.past ? 'Directory' : 'Team',
          evidence: 'Biography',
        })
      }
      people.push(p)
    }
    // Preserve existing employment, aliases, saved IDs and unrelated networks.
    p.builder ??= { links: [] }
    if (!p.aliases.some((a) => a.toLowerCase() === handle.toLowerCase())) p.aliases.push(handle)
    const role = confirmation ? 'Self-reported fellow' : 'List only'
    const basis = confirmation
      ? m.yearUnspecified
        ? 'Identifies as a Paradigm fellow without specifying the year.'
        : 'Identifies as a 2026 Paradigm fellow.'
      : 'Appears on the X list. Fellowship participation is unconfirmed.'
    const link: BuilderLink = {
      key: 'paradigm',
      work: name,
      role,
      url,
      handle,
      confirmation,
      yearUnspecified: m.yearUnspecified,
      detail: detail || basis,
    }
    p.builder.links.push(link)
    if (!p.claims.some((c) => c.url === profile) && (!identitySource || !org)) {
      const sourceUrl = identitySource || profile
      p.claims.push({
        kind: 'Achievement',
        title: 'Public profile',
        role: '@' + handle,
        url: sourceUrl,
        detail: detail || 'Public profile for @' + handle + '. ' + basis,
        source: new URL(sourceUrl).hostname,
        captured,
        skills: [],
      })
    }
    p.claims.push({
      kind: 'Achievement',
      title: name + ' · X list',
      role,
      detail: '@' + handle + ' · ' + basis,
      url,
      source: new URL(url).hostname,
      captured,
      skills: [],
      evidence: 'Directory',
    })
    if (confirmation)
      p.claims.push({
        kind: 'Achievement',
        title: 'Fellowship statement',
        role,
        detail: basis,
        url: confirmation,
        source: new URL(confirmation).hostname,
        captured,
        skills: [],
        evidence: 'Biography',
      })
  }
  return { name, url, count, owner, captured, staffSource, excluded: excludedStaff.length, related }
}

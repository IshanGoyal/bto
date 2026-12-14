import fs from 'node:fs'
import { directRole, type Builder, type Person, type Claim, type Meeting } from '../src/types'
import { normalizeName } from './signals'

type Employer = {
  org: string
  aliases?: string[]
  role: string
  status: 'Company' | 'Self' | 'Directory' | 'Dated' | 'Past'
  url: string
  detail: string
  captured: string
}
type BuilderRecord = Builder & {
  id?: string
  kind?: Person['kind']
  name: string
  aliases?: string[]
  sectors: string[]
  employers?: Employer[]
}

// Within each tier the curator puts the most meaningful role first. The order of
// project credits, board memberships and recommendations has no bearing on it.
const priority = { Company: 0, Self: 0, Directory: 1, Dated: 2, Past: 3 }
export function addBuilders(
  people: Person[],
  rows: BuilderRecord[] = JSON.parse(fs.readFileSync('data/builders.json', 'utf8'))
) {
  const byId = new Map(people.map((p) => [p.id, p]))
  for (const {
    name,
    kind,
    aliases = [],
    employers = [],
    sectors,
    id = 'builder-' + normalizeName(name),
    ...builder
  } of rows) {
    let p = byId.get(id)
    const existing = !!p
    if (!p) {
      if (!id.startsWith('builder-')) throw Error('Unknown profile ' + id)
      p = {
        id,
        name,
        kind: kind || 'Contributor',
        aliases,
        org: 'Affiliation unlisted',
        role: kind || 'Contributor',
        sectors,
        shaper: [],
        claims: [],
      }
      byId.set(id, p)
      people.push(p)
    }
    if (p.name !== name) throw Error('Identity needs review: ' + name)
    p.builder = builder
    const ranked = [...employers].sort((a, b) => priority[a.status] - priority[b.status])
    const primary = ranked[0]
    const verified = Object.values(p.meetings || {}).some(directRole)
    const unlisted = p.org === 'Affiliation unlisted' || p.org.endsWith(' · project credit')
    const promote =
      primary && !verified && (!existing || unlisted || priority[primary.status] === 0)
    if (promote) {
      p.org = primary.org + (primary.status === 'Past' ? ' · past' : '')
      p.role = primary.role + (primary.status === 'Directory' ? ' (listed)' : '')
      if (primary.aliases?.length) builder.orgAliases = primary.aliases
    }
    for (const e of ranked) {
      const m: Meeting = { status: e.status, role: e.role, proof: e.url }
      // Ranked meeting notes are reviewed together in reviewTeams. A new source
      // here must not silently promote a dated pick after the ranking is done.
      p.meetings ??= {}
      p.meetings[e.org] ??= m
      const claim: Claim = {
        kind: 'Organization',
        title: e.org,
        role: e.status === 'Past' ? 'Former ' + e.role : e.role,
        detail: e.detail,
        url: e.url,
        captured: e.captured,
        source: new URL(e.url).hostname,
        skills: [],
        connection: directRole(m) || e.status === 'Dated' ? 'Team' : 'Directory',
        evidence: directRole(m) ? 'Biography' : e.status === 'Directory' ? 'Directory' : 'Reviewed',
      }
      if (promote && e === primary) p.claims.unshift(claim)
      else p.claims.push(claim)
    }
    const captured = '2026-12-13'
    for (const { work, role, detail, url, key } of builder.links) {
      const kind =
        key === 'recommended' ? 'Achievement' : key === 'macro' ? 'Organization' : 'Project'
      const claim: Claim = {
        kind,
        title: work,
        role,
        detail,
        url,
        captured,
        source: new URL(url).hostname,
        skills: [],
        evidence: 'Reviewed',
      }
      p.claims.push(claim)
    }
    if (builder.site) {
      const handle = /^https:\/\/x\.com\/(\w+)$/.exec(builder.site)?.[1]
      if (handle) p.aliases.push(handle)
      p.claims.push({
        kind: 'Achievement',
        title: 'Public profile',
        detail: builder.bio || 'Public profile linked from the project directory.',
        url: builder.site,
        role: 'Profile',
        source: new URL(builder.site).hostname,
        captured,
        skills: [],
      })
    }
  }
}

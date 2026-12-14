import fs from 'node:fs'
import type { Builder, Person, Claim } from '../src/types'
import { normalizeName } from './signals'

export function addBuilders(people: Person[]) {
  const rows: (Builder & {
    id?: string
    kind?: Person['kind']
    name: string
    aliases?: string[]
    sectors: string[]
  })[] = JSON.parse(fs.readFileSync('data/builders.json', 'utf8'))
  const byId = new Map(people.map((p) => [p.id, p]))
  for (const {
    name,
    kind,
    aliases = [],
    sectors,
    id = 'builder-' + normalizeName(name),
    ...builder
  } of rows) {
    let p = byId.get(id)
    const first = builder.links[0]
    if (!p) {
      if (!id.startsWith('builder-')) throw Error('Unknown profile ' + id)
      p = {
        id,
        name,
        kind: kind || 'Contributor',
        aliases,
        org: first.key === 'recommended' ? 'Independent profile' : first.work,
        role: first.role,
        sectors,
        shaper: [],
        claims: [],
      }
      byId.set(id, p)
      people.push(p)
    }
    if (p.name !== name) throw Error('Identity needs review: ' + name)
    p.builder = builder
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

import { directRole } from '../src/types'
import fs from 'node:fs'
import type { Claim, Company, CompanyInfo, CompanyPerson, Connection, Person } from '../src/types'
import type { Catalog } from './store'

export const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim()

export function appendCredits(base: Person, incoming: Person) {
  const known = new Set(base.claims.map((c) => [c.kind, c.url, c.title, c.org].join('|')))
  for (const c of incoming.claims) {
    if (!known.has([c.kind, c.url, c.title, c.org].join('|'))) base.claims.push(c)
  }
  base.sectors = [...new Set([...base.sectors, ...incoming.sectors])]
  base.aliases = [
    ...new Set([
      ...base.aliases,
      ...incoming.aliases,
      ...(base.name !== incoming.name ? [incoming.name] : []),
    ]),
  ]
}
export function addCompanies(catalog: Catalog) {
  const extra: { companies: Company[]; people: Person[]; captured: string } = JSON.parse(
    fs.readFileSync('data/companies.json', 'utf8')
  )
  const index = new Map(catalog.people.map((p) => [p.id, p]))
  for (const incoming of extra.people) {
    const p = index.get(incoming.id)
    if (p) appendCredits(p, incoming)
    else catalog.people.push(incoming)
  }
  catalog.companies = extra.companies
  catalog.captured = extra.captured

}

const strength = { Team: 4, Affiliation: 3, Credit: 2, Directory: 1 }
function connection(c: Claim): Connection {
  if (c.connection) return c.connection
  if (c.evidence === 'Directory') return 'Directory'
  if (c.kind === 'Organization') return 'Team'
  if (c.evidence === 'Publication' && !c.org?.includes('project credit')) return 'Affiliation'
  return 'Credit'
}
function priority(c: Claim) {
  return strength[connection(c)]
}

export class CompanyIndex {
  aliases = new Map<string, string>()
  groups = new Map<string, Map<string, CompanyPerson>>()
  companies: CompanyInfo[] = []
  total = 0
  constructor(companies: Company[], people: Person[]) {
    if (!companies.length) return
    for (const c of companies) {
      this.groups.set(c.name, new Map())
      for (const alias of [c.name, ...c.aliases]) this.aliases.set(norm(alias), c.name)
    }
    for (const p of people) {
      const byOrg = new Map<string, Claim[]>()
      for (const c of p.claims) {
        if (!['Organization', 'Paper', 'Project'].includes(c.kind)) continue
        const raw = c.kind === 'Organization' ? c.title : c.org
        if (!raw) continue
        const key = norm(raw.split(' · ')[0].replace(/ \((United States|United Kingdom)\)$/, ''))
        // Short query aliases can name unrelated organizations in source records.
        if (['luma', 'scale', 'figure', 'modal', 'fair', 'cfs'].includes(key)) continue
        const name = this.aliases.get(key)
        if (!name) continue
        if (!byOrg.has(name)) byOrg.set(name, [])
        byOrg.get(name)!.push(c)
      }
      if (byOrg.size) this.total++
      for (const [name, claims] of byOrg) {
        const evidence = claims.sort(
          (a, b) => priority(b) - priority(a) || (b.date || '').localeCompare(a.date || '')
        )[0]
        this.groups.get(name)!.set(p.id, {
          id: p.id,
          meeting: p.meetings?.[name],
          name: p.name,
          kind: p.kind,
          photo: p.photo,
          pictureKey: p.pictureKey,
          evidence,
          connection: connection(evidence),
          sources: new Set(claims.map((c) => c.url)).size,
          related: [...byOrg.keys()].filter((n) => n !== name),
        })
      }
    }
    for (const c of companies) {
      const group = this.groups.get(c.name)!
      const counts = { Team: 0, Affiliation: 0, Credit: 0, Directory: 0 }
      let multiple = 0
      for (const p of group.values()) {
        counts[p.connection]++
        if (p.sources > 1) multiple++
      }
      const roster = [...group.values()]
      this.companies.push({
        ...c,
        counts,
        total: group.size,
        multiple,
        current: roster.filter((p) => directRole(p.meeting)).length,
        shortlist: roster.filter((p) => p.meeting?.rank && directRole(p.meeting)).length,
        meetings: roster.filter((p) => p.meeting?.rank).length,
      })
    }
  }
  matches(key: string) {
    const name = this.aliases.get(norm(key))
    return name ? this.groups.get(name) : undefined
  }
  roster(name: string) {
    const group = this.matches(name)
    if (!group) throw Error('Unknown company')
    return [...group.values()].sort(
      (a, b) =>
        Number(a.connection === 'Directory') - Number(b.connection === 'Directory') ||
        b.sources - a.sources ||
        strength[b.connection] - strength[a.connection] ||
        (b.evidence.date || '').localeCompare(a.evidence.date || '') ||
        a.name.localeCompare(b.name)
    )
  }
  // Keep ambiguous words available for ordinary skill searches like "at scale".
  intent(q: string) {
    const names = new Set<string>()
    let rest = ' ' + q + ' '
    const aliases = [...this.aliases.keys()].sort((a, b) => b.length - a.length)
    for (const alias of aliases) {
      const index = rest.indexOf(' ' + alias + ' ')
      if (index < 0) continue
      if (
        ['scale', 'figure', 'fair', 'modal', 'cfs', 'luma'].includes(alias) &&
        q !== alias &&
        !/\b(at|from|with|for|and|or)$/.test(rest.slice(0, index))
      )
        continue
      if (
        alias === 'scale' &&
        /\b(at|to) scale$/.test(q) &&
        /\b(data|systems|training|inference|computing|distributed|production|operate)\b/.test(q)
      )
        continue
      names.add(this.aliases.get(alias)!)
      rest = rest.replaceAll(' ' + alias + ' ', ' ')
    }
    const all = names.size > 1 && /\bboth\b/.test(q)
    return { names: [...names], rest: (all ? rest.replace(/\bboth\b/, '') : rest).trim(), all }
  }
}

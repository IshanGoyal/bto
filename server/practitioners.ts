import type { Catalog } from './store'
import type { Claim, Company } from '../src/types'
import { publicUrl } from './founders'
import { ledgers } from './review-data'
const ledger = ledgers.practitioners

type Credit = {
  specialty?: string
  title: string
  role: string
  url: string
  topics: string[]
  date?: string
}
type Entry = {
  id: string
  name: string
  company: string
  work: Credit[]
  leadership?: boolean
  existing?: boolean
}
// A specialist label only travels with the reviewed person's own source.
type Label = { name: string; url: string; specialty: string }
const labels = new Map((ledger.labels as Label[]).map((l) => [l.url, l]))
export function reviewedSpecialty(name: string, claim: Claim) {
  const l = labels.get(claim.url)
  return l?.name === name ? l.specialty : undefined
}
const reviewed: { companies: Company[]; people: Entry[] } = ledger
// A project is evidence of work at the time of the citation. Do not
// synthesize a current job, responsibility for the whole product or a launch.
export function addPractitioners(catalog: Catalog) {
  const companies = (catalog.companies ||= [])
  const sectors = new Map(companies.map((c) => [c.name, c.sector]))
  for (const c of reviewed.companies) {
    if (sectors.has(c.name) || !catalog.sectors.some((s) => s.id === c.sector))
      throw Error('Invalid company ' + c.name)
    companies.push(c)
    sectors.set(c.name, c.sector)
  }
  const ids = new Set(catalog.people.map((p) => p.id))
  for (const p of reviewed.people) {
    const sector = sectors.get(p.company)
    if (!sector || !p.name || ids.has(p.id) !== !!p.existing || !p.work.length)
      throw Error('Invalid practitioner ' + p.id)
    ids.add(p.id)
    const claims = p.work.map(({ title, role, url, date, topics, specialty }): Claim => {
      const source = new URL(url)
      if (
        !publicUrl(source) ||
        !title ||
        !topics.length ||
        !['Author', 'Co-author', 'Contributor', 'Maintainer'].includes(role)
      )
        throw Error('Invalid work ' + p.id)
      return {
        kind: 'Project',
        org: p.company,
        role,
        title,
        url,
        skills: topics,
        ...(specialty && { specialty }),
        source: source.hostname,
        captured: '2026-12-14',
        connection: 'Credit',
        evidence: 'Reviewed',
        detail: role + ' · ' + title + ' · ' + p.company,
        ...(date && { date }),
      }
    })
    if (p.existing) {
      const original = catalog.people.find((x) => x.id === p.id)
      if (!original || original.name !== p.name || original.org.split(' · ')[0] !== p.company)
        throw Error('Changed identity ' + p.id)
      original.claims.push(...claims)
      continue
    }
    catalog.people.push({
      id: p.id,
      name: p.name,
      org: p.company + ' · project credit',
      role: 'Project credit',
      kind: p.leadership ? 'Leader' : 'Contributor',
      claims,
      sectors: [sector],
      aliases: [],
      shaper: [],
    })
  }
}

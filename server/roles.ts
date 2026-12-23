import type { Claim, Person } from '../src/types'
import { publicId } from './pictures'
import { publicUrl } from './founders'
import type { Catalog } from './store'
import { ledgers } from './review-data'
const ledger = ledgers.roles

type Work = { title: string; role: string; url: string; year?: string; topics: string[] }
type RecordEntry = {
  id: string
  name: string
  company: string
  role: string
  year?: string
  url: string
  anchor?: Pick<Claim, 'title' | 'url' | 'role'> & { kind: string }
  work?: Work
}
const records: RecordEntry[] = ledger
const checked = '2026-12-15'
const valid = (date?: string) =>
  date === undefined || (/^\d{4}$/.test(date) && date <= checked.slice(0, 4) && date >= '1900')
const clean = (url: string) => url.replace(/\/$/, '')
const roleLabel = (title: string, year?: string) =>
  title + (year ? ' · source ' + year : ' · undated source')
const titleProof = (r: RecordEntry) => ({
  title: r.role,
  url: r.url,
  ...(r.year && { year: r.year }),
})
function roleClaim(r: RecordEntry): Claim {
  return {
    kind: 'Organization',
    role: r.role,
    org: r.company,
    title: r.company,
    url: r.url,
    detail:
      r.role +
      ' · ' +
      r.company +
      ' · ' +
      (r.year ? 'Source from ' + r.year : 'Undated source') +
      '. Confirm current role.',
    source: new URL(r.url).hostname,
    captured: checked,
    evidence: 'Reviewed',
    connection: 'Affiliation',
    skills: [],
    roleProof: titleProof(r),
  }
}

// New identities require both a named work and an independently explicit role.
// A role citation cannot count as a second project or create a collaborator edge.
export function addRoleContributors(catalog: Catalog) {
  const sectors = new Map(catalog.companies?.map((c) => [c.name, c.sector]))
  const ids = new Set(catalog.people.map((p) => p.id))
  for (const r of records) {
    const sector = sectors.get(r.company)
    if (
      !sector ||
      !r.role ||
      !r.name ||
      !publicUrl(new URL(r.url)) ||
      !valid(r.year) ||
      !!r.work === !!r.anchor
    )
      throw Error('Invalid role source ' + r.id)
    const w = r.work
    if (!w) continue
    if (
      ids.has(r.id) ||
      !w.title ||
      !w.topics.length ||
      !valid(w.year) ||
      !publicUrl(new URL(w.url)) ||
      !['Author', 'Co-author', 'Contributor'].includes(w.role)
    )
      throw Error('Invalid contributor ' + r.id)
    ids.add(r.id)
    const work: Claim = {
      kind: 'Project',
      title: w.title,
      role: w.role,
      url: w.url,
      org: r.company,
      source: new URL(w.url).hostname,
      captured: checked,
      skills: w.topics,
      evidence: 'Reviewed',
      connection: 'Credit',
      date: w.year,
      detail: w.role + ' · ' + w.title + ' · ' + r.company,
    }
    const claims = [work]
    if (clean(r.url) === clean(w.url)) work.roleProof = titleProof(r)
    else claims.push(roleClaim(r))
    catalog.people.push({
      id: r.id,
      name: r.name,
      org: r.company + ' · project credit',
      role: roleLabel(r.role, r.year),
      kind: /\b(engineer|developer)\b/i.test(r.role) ? 'Engineer' : 'Contributor',
      claims,
      sectors: [sector],
      aliases: [],
      shaper: [],
    })
  }
}

const existing = new Map<string, RecordEntry[]>()
for (const r of records) {
  if (!r.anchor) continue
  const key = r.name
  const group = existing.get(key) || []
  group.push(r)
  existing.set(key, group)
}

// This marker lives on the private correction, so changing its URL or
// rebuilding the search projection cannot bring the old source back.
type EditedClaim = Claim & { retiredRole?: string }
const roleKey = (r: RecordEntry) => publicId(JSON.stringify([r.id, r.company, clean(r.url)]))

export function roleEdit(person: Person, selected: Claim, raw?: EditedClaim) {
  const proof = selected.roleProof
  if (!proof) return raw
  const record = existing
    .get(person.name)
    ?.find(
      (r) =>
        r.id === publicId(person.id) &&
        r.role === proof.title &&
        clean(r.url) === clean(proof.url) &&
        (selected.kind !== 'Organization' || r.company === selected.title)
    )
  // Only materialize the selected, derived citation. Do not snapshot
  // unrelated role joins, imported aliases, or merged profiles.
  if (!raw) {
    if (
      !record?.anchor ||
      selected.kind !== 'Organization' ||
      selected.url !== record.url ||
      (record.anchor.kind !== 'Paper' && clean(record.anchor.url) === clean(record.url))
    )
      return
    raw = roleClaim(record)
    person.claims.push(raw)
  }
  if (record) raw.retiredRole = roleKey(record)
  delete raw.roleProof
  if (person.role === roleLabel(proof.title, proof.year)) {
    person.role = 'Project credit'
    person.kind = 'Contributor'
  }
  if (raw.kind === 'Organization') {
    if (person.role === raw.role && person.org.split(' · ')[0] === raw.title)
      person.role = 'Affiliation'
    raw.role = 'Affiliation'
  }
  return raw
}

// Join after resolving reviewed duplicates. An edit, namesake, changed byline
// or different company must not inherit a role from an earlier snapshot.
export function attachRoleSources(people: Map<string, Person>, catalog: Catalog) {
  const orgs = new Map(
    catalog.companies?.flatMap((c) => [c.name, ...c.aliases].map((a) => [a, c.name] as const))
  )
  for (const person of people.values()) {
    for (const r of existing.get(person.name) || []) {
      if (publicId(person.id) !== r.id) continue
      const key = roleKey(r)
      if (
        person.claims.some(
          (c: EditedClaim) => c.source === 'Manual correction' && c.retiredRole === key
        )
      )
        continue
      const a = r.anchor!
      const claim = person.claims.find((c) => {
        if (
          c.kind !== a.kind ||
          c.url !== a.url ||
          c.title !== a.title ||
          c.role !== a.role ||
          c.source === 'Manual correction' ||
          /private|arfurgrok/i.test(c.source)
        )
          return false
        const org = (c.kind === 'Organization' ? c.title : c.org || '')
          .split(' · ')[0]
          .replace(/ \((United States|United Kingdom)\)$/, '')
        return orgs.get(org) === r.company
      })
      if (!claim) continue
      if (clean(claim.url) === clean(r.url) && claim.kind !== 'Paper') {
        claim.roleProof = titleProof(r)
      } else if (
        !person.claims.some(
          (c) => c.kind === 'Organization' && c.url === r.url && c.title === r.company
        )
      ) {
        person.claims.push(roleClaim(r))
      }
    }
  }
}

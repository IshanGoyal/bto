import type { Person, Claim, Company } from '../src/types'
import { publicId } from './pictures'
import { publicUrl } from './founders'
import { canonicalWork, validDate } from './verified-work'

export type CreditBatch = {
  reviewed: string
  profiles: {
    id: string
    name: string
    company: string
    anchor?: string
    founder?: { company: string; url: string }
    credits: {
      title: string
      url: string
      date: string
      role: 'Author' | 'Presenter' | 'Co-author'
    }[]
  }[]
}

const nameKey = (value: string) =>
  value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const workKey = (url: string) => canonicalWork(url.replace('www.youtube.com/watch?v=', 'youtu.be/'))

// The company is the publisher. A byline alone cannot establish employment.
// Existing profiles need both the reviewed ID and an unchanged source.
export function applyCreditBatch(people: Person[], companies: Company[], batch: CreditBatch) {
  if (!batch.reviewed || !validDate(batch.reviewed)) throw Error('Invalid credit review date')
  const index = new Map(people.map((p) => [publicId(p.id), p]))
  const names = new Set(people.flatMap((p) => [p.name, ...p.aliases].map(nameKey)))
  const updates = new Map<string, Person>()
  const created: Person[] = []
  for (const row of batch.profiles) {
    const team = companies.find((c) => c.name === row.company)
    const key = nameKey(row.name)
    if (
      !team ||
      !key ||
      !row.credits.length ||
      updates.has(row.anchor ? row.id : publicId('credited-' + row.id))
    )
      throw Error('Invalid credit batch target')
    const id = 'credited-' + row.id
    const current = index.get(row.anchor ? row.id : publicId(id))
    if (
      row.anchor
        ? !current ||
          nameKey(current.name) !== key ||
          !current.claims.some((c) => c.url === row.anchor)
        : !/^[a-f0-9]{14}$/.test(row.id) ||
          (current ? current.id !== id || nameKey(current.name) !== key : names.has(key))
    ) {
      throw Error('Credit identity needs review: ' + row.id)
    }
    const p: Person = current
      ? { ...current, claims: [...current.claims] }
      : {
          id,
          name: row.name,
          org: team.name + ' · project credit',
          role: row.credits[0].role,
          kind: 'Contributor',
          aliases: [],
          sectors: [team.sector],
          shaper: [],
          claims: [],
        }
    if (!current) created.push(p)
    names.add(key)
    function append(url: string, role: string, title: string, kind: Claim['kind'], date?: string) {
      const source = new URL(url)
      if (!publicUrl(source) || !title.trim() || (date && !validDate(date, batch.reviewed)))
        throw Error('Invalid reviewed credit')
      if (
        p.claims.some(
          (c) =>
            workKey(c.url) === workKey(url) &&
            c.kind === kind &&
            (kind !== 'Organization' || (c.title === title && c.role === role))
        )
      )
        return
      p.claims.push({
        kind,
        title,
        role,
        url,
        source: source.hostname,
        detail: role + ' · ' + title,
        captured: batch.reviewed,
        skills: [],
        evidence: 'Reviewed',
        connection: 'Credit',
        ...(kind !== 'Organization' && { org: row.company }),
        ...(date && { date }),
      })
    }
    for (const c of row.credits) {
      if (
        !['Author', 'Co-author', 'Presenter'].includes(c.role) ||
        (c.role === 'Presenter' && !/^https:\/\/youtu\.be\/[\w-]{11}$/.test(c.url))
      )
        throw Error('Invalid reviewed role')
      append(c.url, c.role, c.title, c.role === 'Co-author' ? 'Paper' : 'Project', c.date)
    }
    if (row.founder) append(row.founder.url, 'Founder', row.founder.company, 'Organization')
    updates.set(row.anchor ? row.id : publicId(id), p)
  }
  for (const [id, p] of updates) {
    const current = index.get(id)
    if (current) current.claims = p.claims
  }
  people.push(...created)
}

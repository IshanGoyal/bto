import type { Person, Claim } from '../src/types'
import type { Directory } from '../src/directory'
import { publicUrl } from './founders'
import { validDate } from './verified-work'

export type ReviewFile = {
  reviewed: string
  talks: { company: string; video: string; title: string; date: string; speakers: string[] }[]
  founders: {
    name: string
    anchor: string
    company: string
    role: 'Founder' | 'Co-founder'
    url: string
  }[]
}

// Only apply editorial records to tracked companies. Refuse ambiguous names
// or a name without corroborating company evidence instead of merging people.
export function addReviews(
  people: Map<string, Person>,
  companies: Directory['companies'],
  reviews: ReviewFile
) {
  if (!reviews.reviewed || !validDate(reviews.reviewed)) throw Error('Invalid review date')
  const names = new Map<string, Person[]>()
  function index(p: Person) {
    for (const key of new Set([p.name, ...p.aliases].map((name) => name.trim().toLowerCase()))) {
      names.set(key, [...(names.get(key) || []), p])
    }
  }
  people.forEach(index)
  function match(name: string, company: string, create = false) {
    const team = companies.find((c) => c.name === company)
    if (!team) return
    const key = name.trim().toLowerCase()
    const candidates = names.get(key) || []
    if (candidates.length) {
      if (
        candidates.length === 1 &&
        candidates[0].claims.some(
          (c) => (c.kind === 'Organization' ? c.title : c.org?.split(' · ')[0]) === company
        )
      )
        return candidates[0]
      console.warn('Unresolved review', name, company)
      return
    }
    if (!create || !key) return
    const p: Person = {
      id: 'speaker-' + company + '-' + key,
      name,
      org: company + ' · project',
      role: 'Presenter',
      kind: 'Contributor',
      claims: [],
      aliases: [],
      sectors: [team.sector],
      shaper: [],
    }
    people.set(p.id, p)
    index(p)
    return p
  }
  function append(p: Person | undefined, claim: Claim) {
    if (p && !p.claims.some((c) => c.url === claim.url && c.role === claim.role))
      p.claims.push(claim)
  }
  for (const { company, video, title, date, speakers } of reviews.talks) {
    if (!/^[\w-]{11}$/.test(video) || !date || !validDate(date, reviews.reviewed) || !title.trim())
      throw Error('Invalid talk')
    for (const name of speakers)
      append(match(name, company, true), {
        kind: 'Project',
        title,
        role: 'Presenter',
        org: company,
        url: 'https://youtu.be/' + video,
        source: 'YouTube',
        evidence: 'Reviewed',
        connection: 'Credit',
        date,
        captured: reviews.reviewed,
        skills: [],
        detail: '',
      })
  }
  for (const { name, anchor, company, role, url } of reviews.founders) {
    if (!publicUrl(new URL(url)) || !['Founder', 'Co-founder'].includes(role))
      throw Error('Invalid founder source')
    append(match(name, anchor), {
      kind: 'Organization',
      title: company,
      role,
      url,
      source: new URL(url).hostname,
      evidence: 'Reviewed',
      captured: reviews.reviewed,
      skills: [],
      detail: '',
    })
  }
}

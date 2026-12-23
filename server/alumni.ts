import type { Claim, Person } from '../src/types'
import type { Citation } from '../src/founders'
import type { FounderBasis } from '../src/priority'
import { executiveRole, publicUrl } from './founders'
import { ledgers } from './review-data'
import { soleAuthor } from './contributions'
const reviews = ledgers.alumni

// Match the complete event history. Person pages are reused across years,
// and some competitions share one result URL for an entire delegation.
type ResultKey = [event: string, year: string, medal: string, team: string, url: string]
type Work = {
  url: string
  title: string
  date: string
  authors?: number
  position?: number
  by?: string
  // Preserve a publisher's abbreviated title or print date for rechecking.
  indexedTitle?: string
  indexedDate?: string
}
type Role = 'Project lead' | 'Founder' | 'Co-creator' | 'Maintainer'
export type AlumniReview = {
  id: string
  name: string
  results: ResultKey[]
  through: number
  bridge: Citation
  profile?: string
  kind: 'research' | 'pair' | 'technical' | 'mixed' | 'release'
  first: Work
  second: Work
  role?: Role
  established: boolean
  summary: string
  field?: string
}

const records = new Map((reviews as unknown as AlumniReview[]).map((r) => [r.id, r]))
if (records.size !== reviews.length) throw Error('Duplicate alumni review')
const allowedRoles = new Set<Role>(['Project lead', 'Founder', 'Co-creator', 'Maintainer'])
const canonical = (url: string) =>
  url
    .toLowerCase()
    .split(/[?#]/)[0]
    .replace('https://doi.org/10.48550/arxiv.', 'https://arxiv.org/abs/')
    .replace(/(arxiv\.org\/abs\/\d+\.\d+)v\d+$/, '$1')
    .replace(/\/$/, '')
const norm = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
const publicLink = (url: string) => URL.canParse(url) && publicUrl(new URL(url))
// These publishers and universities identify a particular public page with a query.
// Keep the original URL intact without admitting arbitrary query parameters.
export const indexedBiographies = new Set<string>()
function history(record: AlumniReview, claims: Claim[]) {
  const medals = claims.filter((c) => c.result)
  if (!medals.length || medals.length !== record.results.length) return false
  const seen = new Set<string>()
  return record.results.every(([event, year, medal, team, url]) => {
    if (!/^\d{4}$/.test(year) || Number(year) > record.through || seen.has(event + year))
      return false
    seen.add(event + year)
    return medals.some(
      (c) =>
        c.kind === 'Achievement' &&
        c.result?.event === event &&
        c.result.team === team &&
        c.result.medal === medal &&
        c.date === year &&
        c.url === url &&
        c.source === event + ' results' &&
        c.role === medal + ' medalist' &&
        c.evidence === 'Reviewed'
    )
  })
}

function cite(w: Work, review: AlumniReview): Citation | undefined {
  const { date, url, title, authors, position } = w
  if (
    !title ||
    !publicLink(url) ||
    !/^\d{4}(-\d\d-\d\d)?$/.test(date) ||
    +date.slice(0, 4) <= review.through ||
    date > '2026-12-14'
  )
    return
  const exact = date.length === 10
  if (
    exact &&
    (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
  )
    return
  let text = title
  if (review.kind === 'research') {
    if (
      !/^https:\/\/(arxiv\.org\/abs\/\d{4}\.\d{4,5}|doi\.org\/10\.\d{4,9}\/[-a-z\d_./():]+)$/i.test(
        url
      ) ||
      !authors ||
      !Number.isInteger(authors) ||
      authors > 12 ||
      !position ||
      !Number.isInteger(position) ||
      position < 1 ||
      position > authors
    )
      return
    if (w.by) text += ' · ' + w.by
    text += ' · ' + (authors === 1 ? 'Sole author' : 'Author ' + position + ' of ' + authors)
  }
  return { url, text: text + (exact ? '' : ' · ' + date), ...(exact && { published: date }) }
}

// The competition is an identity check only. Neither the medal nor the
// biography contributes to execution, leadership, repeat work or recency.
export function alumniBasis(
  person: Person,
  claims: Claim[],
  review = records.get(person.id)
): FounderBasis | undefined {
  if (
    !review ||
    review.id !== person.id ||
    review.name !== person.name ||
    !Number.isInteger(review.through) ||
    review.through < 2008 ||
    review.through >= 2026 ||
    !history(review, claims)
  )
    return
  const { first, second, summary, role, kind, bridge, profile } = review
  if (
    !['pair', 'research', 'technical', 'mixed', 'release'].includes(kind) ||
    !summary ||
    typeof review.established !== 'boolean' ||
    !bridge.text ||
    (!publicLink(bridge.url) && !indexedBiographies.has(bridge.url)) ||
    (profile && !publicLink(profile))
  )
    return
  if (role && (!allowedRoles.has(role) || kind === 'research')) return
  const a = cite(first, review),
    b = cite(second, review)
  if (
    !a ||
    !b ||
    canonical(a.url) === canonical(b.url) ||
    norm(first.title) === norm(second.title) ||
    (kind === 'release' && !b.published)
  )
    return
  if (review.results.some((x) => [a, b, bridge].some((s) => canonical(s.url) === canonical(x[4]))))
    return
  const sources = [a, b]
  if (
    profile &&
    !review.results.some((x) => canonical(x[4]) === canonical(profile)) &&
    ![a, b, bridge].some((s) => canonical(s.url) === canonical(profile))
  )
    sources.push({
      url: profile,
      text: 'Additional source · ' + new URL(profile).hostname.replace(/^www\./, ''),
    })
  const solo = kind === 'research' && soleAuthor([first, second])
  return {
    ...(solo && { contribution: solo }),
    emerging:
      !review.established && role !== 'Founder' && !person.shaper.length && !executiveRole(person),
    execution:
      kind === 'pair' || kind === 'mixed' ? 'project' : kind === 'technical' ? 'writing' : kind,
    ...(role && { role }),
    ...(role === 'Founder' && { foundingSource: bridge.url }),
    ...(kind !== 'release' && {
      repeat: kind === 'technical' || kind === 'mixed' ? 'supporting' : 'independent',
    }),
    summary,
    sources,
    alumni: {
      text: bridge.text,
      url: bridge.url,
      year: [first.date, second.date].sort()[1].slice(0, 4),
      field: review.field,
    },
  }
}

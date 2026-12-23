import { dateInLA } from '../src/daily'
import type { Claim, Person } from '../src/types'
import type { Citation } from '../src/founders'
import { publicId } from './pictures'
import type { PublicPerson, PublicCredit } from '../src/directory'
import type { FounderBasis } from '../src/priority'
import { publicUrl } from './founders'
import { ledgers } from './review-data'
const ledger = ledgers.verified

type Article = {
  url: string
  title: string
  authors: number
  position: number
  year: string
  published?: string
}
export type Match = 'bibliography' | 'orcid' | 'collaborators' | 'affiliation'
type Contribution =
  | 'Engineering lead'
  | 'Creator'
  | 'Co-creator'
  | 'Component lead'
  | 'Core contributor'
  | 'Maintainer'
  | 'Named inventor'
  | 'Research lead'
  | 'Systems lead'
  | 'Co-lead'
  | 'Equal contributor'
type CreditKey = Pick<Claim, 'kind' | 'url' | 'title' | 'role'>
type RecordBase = {
  id: string
  name: string
  anchor: CreditKey
  supports?: CreditKey[]
  established: boolean
  summary: string
}
export type WorkRecord = RecordBase &
  (
    | {
        kind: 'research'
        first: Article
        second: Article
        profile: string
        match: Match
        bridge?: [Match, Match]
      }
    | {
        kind: 'portfolio'
        first: Article
        second: Article
        profile: string
      }
    // Two projects, a project with supporting writing, or two publications.
    | {
        kind: 'pair' | 'mixed' | 'technical'
        first: Citation
        second: Citation
        role?: Contribution
      }
    | {
        kind: 'release'
        first: Citation
        second: Citation
        role?: Contribution
        otherWork?: Citation
      }
  )

// Records are editorial decisions. Adding a publication or collecting a
// matching name never creates one. Only the reviewed profile can claim it.
const records = new Map((ledger as WorkRecord[]).map((r) => [r.id, r]))
if (records.size !== ledger.length) throw Error('Duplicate work review')
const methods: Record<Match, string> = {
  bibliography: 'The author bibliography and a shared coauthor link these papers.',
  orcid: 'Both publication records list the same ORCID for this author.',
  collaborators: 'At least two other named authors appear on both papers.',
  affiliation: 'The papers share a named coauthor and an institutional affiliation.',
}
const allowedRoles = new Set<Contribution>([
  'Engineering lead',
  'Creator',
  'Co-creator',
  'Component lead',
  'Core contributor',
  'Research lead',
  'Systems lead',
  'Co-lead',
  'Maintainer',
  'Equal contributor',
  'Named inventor',
])
const clean = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
export const canonicalWork = (url: string) =>
  url
    .toLowerCase()
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
    .replace(/^https:\/\/arxiv\.org\/(pdf|html)\//, 'https://arxiv.org/abs/')
    .replace(/(arxiv\.org\/abs\/\d+\.\d+(?:v\d+)?)\.pdf$/, '$1')
    .replace('https://doi.org/10.48550/arxiv.', 'https://arxiv.org/abs/')
    .replace(/(arxiv\.org\/abs\/\d+\.\d+)v\d+$/, '$1')
export const validDate = (s?: string, today = dateInLA()) =>
  s === undefined ||
  (/^\d{4}-\d\d-\d\d$/.test(s) &&
    s <= today &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s)
function article(a: Article, claims: Claim[], today: string): Citation | undefined {
  if (
    !/^https:\/\/(?:research\.google\/pubs\/[a-z0-9-]+\/|arxiv\.org\/abs\/\d{4}\.\d{4,5}|doi\.org\/10\.\d{4,9}\/[-a-z0-9_./():]+)$/.test(
      a.url
    ) ||
    !a.title ||
    !Number.isInteger(a.authors) ||
    a.authors > 12 ||
    !Number.isInteger(a.position) ||
    a.position < 1 ||
    a.position > a.authors ||
    !/^\d{4}$/.test(a.year) ||
    a.year > today.slice(0, 4) ||
    (a.published && !a.published.startsWith(a.year))
  )
    return
  // New metadata for a DOI must not silently overwrite a checked byline.
  const existing = claims.filter(
    (c) => c.kind === 'Paper' && canonicalWork(c.url) === canonicalWork(a.url)
  )
  if (
    existing.some(
      (c) =>
        clean(c.title) !== clean(a.title) ||
        (c.byline && (c.byline.authors !== a.authors || c.byline.position !== a.position))
    )
  )
    return
  const byline = a.authors === 1 ? 'Sole author' : 'Author ' + a.position + ' of ' + a.authors
  return {
    text: a.title + ' · ' + byline + (a.published ? '' : ' · ' + a.year),
    url: a.url,
    ...(a.published && { published: a.published }),
  }
}

export function verifiedWork(
  p: Person,
  claims: Claim[],
  emerging: () => boolean,
  record = records.get(p.id),
  asOf?: string
): FounderBasis | undefined {
  if (!record || p.id !== record.id || p.name !== record.name || !record.summary) return
  const today = asOf ?? dateInLA()
  const { anchor, first, second, summary } = record
  // A correction to any supporting directory credit retires the review.
  const active = (ref: CreditKey) =>
    claims.find(
      (c) =>
        c.kind === ref.kind &&
        c.title === ref.title &&
        c.url === ref.url &&
        c.role === ref.role &&
        c.source !== 'Manual correction' &&
        !/private|arfurgrok/i.test(c.source)
    )
  const credit = active(anchor)
  if (!credit || record.supports?.some((ref) => !active(ref))) return
  for (const c of [anchor, first, second]) {
    if (!URL.canParse(c.url) || !publicUrl(new URL(c.url))) return
  }
  if (
    canonicalWork(first.url) === canonicalWork(second.url) ||
    !validDate(first.published, today) ||
    !validDate(second.published, today)
  )
    return
  const result = { summary, narrative: true, emerging: emerging() && !record.established }
  // A manually checked personal or employer bibliography listing BOTH
  // publications can connect a reviewed engineer to small author lists.
  // Bind the page to the active role citation as well as the project.
  if (record.kind === 'portfolio') {
    const { profile } = record
    if (
      anchor.kind !== 'Project' ||
      credit.evidence !== 'Reviewed' ||
      !claims.some(
        (c) =>
          c.roleProof?.url === profile &&
          c.url === profile &&
          c.source !== 'Manual correction' &&
          !/private|arfurgrok/i.test(c.source)
      ) ||
      !URL.canParse(profile) ||
      !publicUrl(new URL(profile)) ||
      [first, second].some((c) => canonicalWork(c.url) === canonicalWork(profile)) ||
      clean(record.first.title) === clean(record.second.title)
    )
      return
    const a = article(record.first, claims, today),
      b = article(record.second, claims, today)
    if (!a || !b) return
    return {
      ...result,
      execution: 'research',
      repeat: 'independent',
      identity: 'Both publications appear on the cited author profile.',
      sources: [a, b, { url: profile, text: 'Author profile and publication list' }],
    }
  }
  if (record.kind === 'research') {
    if (
      anchor.kind !== 'Paper' ||
      !['Publication', 'Reviewed'].includes(credit.evidence || '') ||
      !['Author credit', 'First author', 'Co-author'].includes(credit.role) ||
      !Object.hasOwn(methods, record.match) ||
      clean(record.first.title) === clean(record.second.title)
    )
      return
    const { profile, match } = record
    if (match === 'bibliography') {
      if (
        !/^https:\/\/www\.alphaxiv\.org\/@[\w.-]+$/.test(profile) ||
        !claims.some(
          (c) =>
            c.url === profile &&
            ((c.kind === 'Achievement' && c.role === 'Author record') ||
              (c.kind === 'Organization' && c.evidence === 'Directory'))
        )
      )
        return
    } else if (!/^oa-A\d+$/.test(p.id) || profile !== 'https://openalex.org/' + p.id.slice(3))
      return
    const a = article(record.first, claims, today),
      b = article(record.second, claims, today)
    if (!a || !b) return
    const sources: Citation[] = [a, b]
    const needsBridge = !sources.some((c) => canonicalWork(c.url) === canonicalWork(credit.url))
    let identity = methods[match]
    if (needsBridge) {
      // A shared name on a different paper cannot transfer credit on its own.
      const bridge = record.bridge
      if (!bridge || bridge.length !== 2 || bridge.some((key) => !Object.hasOwn(methods, key)))
        return
      sources.push({ url: credit.url, text: 'Original research credit · ' + credit.title })
      const link: Record<Match, string> = {
        orcid: 'the same ORCID',
        collaborators: 'at least two shared coauthors',
        affiliation: 'a shared coauthor and affiliation',
        bibliography: 'a shared coauthor on the same author profile',
      }
      const [a, b] = bridge.map((key) => link[key])
      identity +=
        ' ' +
        (a === b
          ? 'Both papers also match the original credit through ' + a + '.'
          : 'The original credit matches the first paper through ' +
            a +
            ' and the second through ' +
            b +
            '.')
    }
    sources.push({
      url: profile,
      text:
        match === 'bibliography' ? 'Author bibliography on alphaXiv' : 'Author record on OpenAlex',
    })
    return {
      ...result,
      execution: 'research',
      repeat: 'independent',
      sources,
      identity,
    }
  }
  if (
    !record.first.text ||
    !record.second.text ||
    !['pair', 'mixed', 'technical', 'release'].includes(record.kind)
  )
    return
  const { role } = record
  if (role && !allowedRoles.has(role)) return
  const sources = [record.first, record.second]
  if (clean(record.first.text) === clean(record.second.text)) return
  // A release and the personal attribution describe one product. Only a
  // separately reviewed second work can add repeat credit to a release.
  const other = record.kind === 'release' ? record.otherWork : undefined
  if (other) {
    if (
      !other.text.trim() ||
      !URL.canParse(other.url) ||
      !publicUrl(new URL(other.url)) ||
      !validDate(other.published, today) ||
      sources.some(
        (c) =>
          canonicalWork(c.url) === canonicalWork(other.url) || clean(c.text) === clean(other.text)
      )
    )
      return
    sources.push(other)
  }
  if (!sources.some((c) => canonicalWork(c.url) === canonicalWork(anchor.url)))
    sources.push({ url: anchor.url, text: 'Profile source · ' + anchor.title })
  return {
    ...result,
    execution:
      record.kind === 'release' ? 'release' : record.kind === 'technical' ? 'writing' : 'project',
    repeat:
      record.kind === 'technical' || record.kind === 'mixed'
        ? 'supporting'
        : record.kind === 'pair' || other
          ? 'independent'
          : undefined,
    ...(role && { role }),
    sources,
  }
}

// Show the reviewed publication date alongside the matching public credit.
// Indexing and revision dates should never refresh a research contribution.
export function applyPublicationDates(
  id: string,
  credits: { kind: string; url: string; year?: string; published?: string }[]
): PublicCredit[] {
  const r = records.get(id)
  if (r?.kind !== 'research' && r?.kind !== 'portfolio') return []
  for (const c of credits) {
    if (c.kind !== 'Paper') continue
    const work = [r.first, r.second].find((w) => canonicalWork(w.url) === canonicalWork(c.url))
    if (work) {
      c.year = work.year
      c.published = work.published
    }
  }
  // A verified pair can include a dated paper beyond the original catalog.
  // Append only after the caller has checked the identity and bylines.
  return [r.first, r.second].flatMap(({ title, url, year, published, authors, position }) => {
    if (
      (!published && r.kind !== 'portfolio') ||
      credits.some((c) => canonicalWork(c.url) === canonicalWork(url))
    )
      return []
    const role = authors === 1 ? 'Sole author' : 'Author ' + position + ' of ' + authors
    return [{ kind: 'Paper', title, url, year, published, role }]
  })
}

// Build the schedule's input from the public projection. An identifier in
// the ledger alone is insufficient if a profile has been withdrawn or edited.
export function publicAuthors(people: PublicPerson[]) {
  const profiles = new Map(people.map((p) => [p.id, p]))
  const authors: Record<string, { name: string; org: string }> = {}
  for (const r of records.values()) {
    if (
      r.kind !== 'research' ||
      !/^oa-A\d+$/.test(r.id) ||
      r.profile !== 'https://openalex.org/' + r.id.slice(3)
    )
      continue
    const profile = profiles.get(publicId(r.id))
    if (profile?.basis?.identity && profile.name === r.name && profile.org)
      authors[r.id] = { name: profile.name, org: profile.org }
  }
  return authors
}

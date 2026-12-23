import type { Person } from '../src/types'
import type { Citation, FounderReview } from '../src/founders'
import { reviews } from './founder-reviews'
import { workKey } from './connections'

export function publicUrl(u: URL) {
  return (
    u.protocol === 'https:' &&
    !u.username &&
    !u.password &&
    !u.search &&
    !/arfurgrok/i.test(u.href) &&
    /\./.test(u.hostname) &&
    !/^(localhost|127\.|0\.)/.test(u.hostname)
  )
}

// Check the reconciled profile, before the directory replaces titles with
// "Project credit". A founding engineer need not be a founder.
const executive =
  /\b(?:co[-\s]?)?founders?\b|\b(?:ceo|cto|cfo|coo|cio|cpo|cmo|cso|cro|ciso|chief|president|chair(?:man|woman|person)?|director|[es]?vp|head (?:of|research|scientist)|managing partner|general partner)\b/i
export function executiveRole(person: Person) {
  return (
    person.kind === 'Leader' ||
    person.kind === 'Founder' ||
    executive.test(person.role) ||
    person.claims.some((c) => executive.test(c.role)) ||
    Object.values(person.meetings || {}).some((m) => executive.test(m.role))
  )
}

type Credit = Citation & {
  role: string
  paper?: { title: string; position: number; authors: number }
  detail?: Citation
}
export type Review = {
  name: string
  bibliography?: string
  summary: string
  reviewed: string
  work: Credit
  range?: Credit
  release?: Citation & { forCredit: 'work' | 'range' }
  leadership?: Credit
}

// Public and private views use exactly the same reviewed citations. Never
// infer a signal from saves, private questions, meeting ranks or team size.
export function founderReview(
  person: Person,
  visible: { url: string; role: string }[] = person.claims,
  review = reviews.get(person.id)
): FounderReview | undefined {
  if (!review || review.name !== person.name || person.shaper.length || executiveRole(person))
    return
  // An author name alone cannot tie two publications to the same individual.
  // Require the original profile link as well as each exact reviewed byline.
  if (
    review.bibliography &&
    !person.claims.some(
      (a) =>
        a.url === review.bibliography &&
        a.source !== 'Manual correction' &&
        ((a.kind === 'Achievement' && a.role === 'Author record') ||
          (a.kind === 'Organization' && a.evidence === 'Directory')) &&
        visible.some((v) => v.url === a.url && v.role === a.role)
    )
  )
    return
  const match = (c: Credit) =>
    person.claims.find(
      (a) =>
        (a.kind === 'Project' || a.kind === 'Paper') &&
        (a.evidence === 'Reviewed' || a.evidence === 'Publication') &&
        a.source !== 'Manual correction' &&
        a.role === c.role &&
        a.url === c.url &&
        (!c.paper ||
          (review.bibliography &&
            a.kind === 'Paper' &&
            a.source === 'arXiv' &&
            a.evidence === 'Reviewed' &&
            a.title === c.paper.title &&
            a.byline?.position === c.paper.position &&
            a.byline.authors === c.paper.authors &&
            (!a.date || a.date === c.published))) &&
        visible.some((v) => v.role === a.role && v.url === a.url)
    )
  const { work, range, release, leadership, summary, reviewed } = review
  for (const credit of [work, range]) {
    if (!credit?.paper) continue
    const { position, authors } = credit.paper
    const date = credit.published
    if (
      !Number.isInteger(authors) ||
      !Number.isInteger(position) ||
      position < 1 ||
      position > authors ||
      authors > 12 ||
      !date ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      date > reviewed ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      return
  }
  for (const citation of [work, work.detail, range, release, leadership]) {
    if (citation && (!URL.canParse(citation.url) || !publicUrl(new URL(citation.url)))) return
  }
  const first = match(work)
  if (!first) return
  // Fail closed if a source disappears, was corrected, or now belongs to
  // another identity. Suppress the summary too, since it refers to both works.
  if (range) {
    const second = match(range)
    const family = (title: string) =>
      title
        .replace(/\s*· US \d+$/i, '')
        .trim()
        .toLowerCase()
    if (
      !second ||
      family(first.title) === family(second.title) ||
      workKey(first).split(/[?#]/)[0] === workKey(second).split(/[?#]/)[0]
    )
      return
  }
  if (leadership && !match(leadership)) return
  // A product's existence or a blog byline alone can't show a person
  // contributed to that release. Require the corresponding reviewed credit.
  if (release) {
    const linked = review[release.forCredit]
    if (
      !linked ||
      !['Contributor', 'Core contributor', 'Co-author'].includes(linked.role) ||
      match(linked)?.kind !== 'Project' ||
      linked.url === release.url
    )
      return
  }
  const cite = ({ text, url, published }: Citation) => ({
    text,
    url,
    ...(published && { published }),
  })
  return {
    summary,
    reviewed,
    evidence: {
      work: cite(work.detail || work),
      ...(range && { range: cite(range) }),
      ...(release && { release: cite(release) }),
      ...(leadership && { leadership: cite(leadership) }),
    },
  }
}

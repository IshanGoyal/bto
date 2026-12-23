import { isContributor, isOwnershipRole, hasFoundingRole, type Citation } from '../src/founders'
import type { FounderBasis, Contribution } from '../src/priority'
import type { Person } from '../src/types'
import { publicUrl } from './founders'
import { canonicalWork, validDate } from './verified-work'
import { ledgers } from './review-data'
const ledger = ledgers.contributions

// Editorial reviews are bound to an existing identity and two specific
// supporting citations. A role, company, or byline alone cannot add a score.
export type ContributionReview = {
  id: string
  name: string
  anchors: [string, string]
  reviewed: string
  credit: Contribution
  other?: Citation
  separate?: 'independent' | 'supporting'
  built?: boolean
  samePortfolio?: true
}
const records = new Map((ledger as unknown as ContributionReview[]).map((r) => [r.id, r]))
if (records.size !== ledger.length) throw Error('Duplicate contribution review')

function validLink(url: string) {
  return URL.canParse(url) && publicUrl(new URL(url))
}

// Sole authorship establishes individual responsibility for the publication
// only. Neither author order nor a short author list establishes a lead.
export function soleAuthor(
  works: { authors?: number; position?: number; title: string; url: string }[]
): Contribution | undefined {
  const w = works.find((c) => c.authors === 1 && c.position === 1)
  if (w) return { role: 'Sole author', url: w.url, text: 'Sole author of “' + w.title + '”' }
}

export function withContribution(
  person: Pick<Person, 'id' | 'name' | 'claims'>,
  basis: FounderBasis,
  record = records.get(person.id)
): FounderBasis {
  if (
    !record ||
    record.id !== person.id ||
    record.name !== person.name ||
    hasFoundingRole({ basis })
  )
    return basis
  const { credit, anchors, reviewed, other, separate, built } = record
  if (
    anchors.length !== 2 ||
    canonicalWork(anchors[0]) === canonicalWork(anchors[1]) ||
    !anchors.every((url, i) => basis.sources[i]?.url === url) ||
    !reviewed ||
    !validDate(reviewed) ||
    (credit.role && !isOwnershipRole(credit.role) && !isContributor(credit.role)) ||
    (credit.identity && !validLink(credit.identity))
  )
    return basis
  const evidence = other ? [credit, other] : [credit]
  if (
    evidence.some((c) => !c.text.trim() || !validLink(c.url) || !validDate(c.published, reviewed))
  )
    return basis
  const supports = new Set(
    [...anchors, ...evidence.map((c) => c.url), credit.identity]
      .filter(Boolean)
      .map((url) => canonicalWork(url!))
  )
  if (
    person.claims.some(
      (c) => c.source === 'Manual correction' && supports.has(canonicalWork(c.url))
    )
  )
    return basis
  // Different versions of a publication, or a launch and its roster,
  // are the same work. Distinct projects on one portfolio require an
  // explicit editorial decision and keep one source URL.
  if (
    separate &&
    (basis.repeat ||
      !['independent', 'supporting'].includes(separate) ||
      basis.sources.some(
        (s) =>
          canonicalWork(s.url) === canonicalWork(credit.url) &&
          (record.samePortfolio !== true ||
            s.url !== credit.url ||
            s.text === credit.text ||
            /arxiv\.org|doi\.org|\.pdf/i.test(s.url))
      ))
  )
    return basis

  const sources = basis.sources.slice()
  for (const c of evidence) {
    const at = sources.findIndex((s) => canonicalWork(s.url) === canonicalWork(c.url))
    const cite: Citation = {
      text: c.text,
      url: c.url,
      ...(c.published && { published: c.published }),
    }
    if (at === -1) sources.push(cite)
    else if (!sources[at].published && c.published)
      sources[at] = { ...sources[at], published: c.published }
  }
  // Public evidence excludes internal identity keys and review notes.
  const published =
    credit.published ||
    sources.find((s) => canonicalWork(s.url) === canonicalWork(credit.url))?.published
  return {
    ...basis,
    contribution: {
      url: credit.url,
      text: credit.text,
      ...(credit.role && { role: credit.role }),
      ...(published && { published }),
      ...(credit.identity && { identity: credit.identity }),
      ...(built === true && { project: true }),
    },
    ...(separate && { repeat: separate }),
    sources,
  }
}

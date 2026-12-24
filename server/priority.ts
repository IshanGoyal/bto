import {
  hasFoundingRole,
  isOwnershipRole,
  isContributor,
  releasedProduct,
  type Citation,
  type Readiness,
  type FounderReview,
} from '../src/founders'
import type { FounderBasis } from '../src/priority'
import type { Person, Claim } from '../src/types'
import { withContribution, soleAuthor } from './contributions'
import { alumniBasis } from './alumni'
import { verifiedWork, validDate, canonicalWork } from './verified-work'
import { executiveRole, founderReview } from './founders'
import { skipOutreach, established, priorFounders, scoringReviews } from './founder-reviews'
import { ledgers } from './review-data'
const summaryData = ledgers.summaries

// The public demo ships an empty list, which TypeScript would infer as never[].
const summaries: { name: string; credits: string[]; summary: string }[] = summaryData
const projectSummaries = new Map(summaries.map((s) => [s.name, s]))

// Team credits are only matched to the launch of that specific product.
// Release dates refer to the linked announcements, never the roster date.
const launches = new Map([
  ['https://cursor.com/blog/composer-2', '2026-03-19'],
  ['https://openai.com/index/introducing-chatgpt-pro/', '2024-12-05'],
])
const technical = new Set(['Author', 'Co-author', 'Engineering author'])
type Source = Pick<Claim, 'url' | 'role' | 'title'> &
  Partial<Pick<Claim, 'kind' | 'date' | 'evidence'>>
const published = (c: Source) =>
  c.evidence === 'Reviewed' &&
  (c.kind === 'Project' || c.kind === 'Paper') &&
  c.date &&
  validDate(c.date)
    ? c.date
    : undefined
const newest = (a: Claim, b: Claim) =>
  (published(b) || '').localeCompare(published(a) || '') || a.url.localeCompare(b.url)
const cite = (c: Source): Citation => ({
  url: c.url,
  text: c.role + ' · ' + c.title,
  ...(published(c) && { published: c.date }),
})
const distinct = (a: Pick<Claim, 'title' | 'url'>, b: Claim) =>
  canonicalWork(a.url) !== canonicalWork(b.url) && normTitle(a.title) !== normTitle(b.title)
const normTitle = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// An anchored prior founding can be known even if no work qualifies for a score.
export function priorFounding(p: Person, visible: { claim: Claim }[]) {
  const prior = priorFounders.get(p.id)
  if (!prior || p.name !== prior[0] || !visible.some(({ claim }) => claim.url === prior[1])) return
  return { role: 'Founder', title: prior[2], url: prior[3] }
}

export function founderBasis(
  p: Person,
  visible: { claim: Claim; index: number }[],
  r: Readiness,
  review?: FounderReview
): FounderBasis | undefined {
  const base = reviewedBasis(p, visible, r, review)
  return base && withContribution(p, base)
}

function reviewedBasis(
  p: Person,
  visible: { claim: Claim; index: number }[],
  r: Readiness,
  review?: FounderReview
): FounderBasis | undefined {
  if (skipOutreach.has(p.id)) return
  const claims = visible.map((v) => v.claim)
  const at = (i?: number) => visible.find((v) => v.index === i)?.claim
  const priorRole = priorFounding(p, visible)
  const founding = at(r.founding) || priorRole
  const founderProof = claims.find((c) => c.roleProof && hasFoundingRole({ credits: [c] }))
  const foundingSource = founderProof?.roleProof?.url || founding?.url
  const record = scoringReviews.get(p.id)
  if (!review && record) {
    review = founderReview({ ...p, claims }, claims, record)
  }
  const project = at(r.project)
  const projects = claims.filter((c) => c.kind === 'Project' && c.evidence === 'Reviewed')
  const launchesByPerson = projects.flatMap((c) => {
    const launch = releasedProduct(c)
    return launch ? [{ c, launch: { ...launch, published: launches.get(launch.url) } }] : []
  })
  const ev = review?.evidence
  const released = !!ev?.release || launchesByPerson.length > 0
  const bibliography = claims.find(
    (a) =>
      ((a.role === 'Author record' && a.kind === 'Achievement') ||
        (a.kind === 'Organization' && a.evidence === 'Directory')) &&
      /^https:\/\/www\.alphaxiv\.org\/@[\w.-]+$/.test(a.url)
  )
  const paper =
    record && !review
      ? undefined
      : claims
          .filter((c) => {
            if (c.kind !== 'Paper' || c.evidence !== 'Reviewed') return false
            if (
              c.connection === 'Credit' &&
              c.role === 'Co-author' &&
              ((c.source === 'www.amazon.science' && c.url.startsWith('https://www.amazon.science/publications/')) ||
                (c.source === 'openai.com' && c.url.startsWith('https://openai.com/index/') && published(c)))
            )
              return true
            // Hand-checked canonical credits are distinct from bulk imports.
            const arxiv = /^https:\/\/arxiv\.org\/abs\/\d{4}\.\d{4,5}$/.test(c.url)
            if (!c.byline)
              return (
                c.role === 'Co-author' &&
                ((c.source === 'arxiv.org' && arxiv) ||
                  (c.source === 'doi.org' &&
                    c.url === 'https://doi.org/10.1038/s41586-021-03819-2'))
              )
            const { authors, position } = c.byline
            return (
              (c.role === 'Author credit' || c.role === 'Co-author') &&
              c.source === 'arXiv' &&
              arxiv &&
              bibliography &&
              Number.isInteger(authors) &&
              Number.isInteger(position) &&
              authors <= 12 &&
              position >= 1 &&
              position <= authors
            )
          })
          .sort(newest)[0]
  const articles = projects.filter((c) => technical.has(c.role) && published(c)).sort(newest)
  const otherArticle = articles.find((c) => distinct(articles[0], c))
  const work = launchesByPerson[0]?.c || (otherArticle && articles[0]) || project || paper
  const founder = founding && work && distinct(founding, work) ? founding : undefined
  const extraPaper = paper && project && distinct(paper, project) ? paper : undefined
  // A reviewed pair, two separate technical records, attribution plus a
  // release, or a founding record supported by real work. Never use a raw
  // count of URLs, a title alone or a generic bibliographic import.
  const emerging = () =>
    !p.shaper.length &&
    !executiveRole(p) &&
    !established.has(p.id) &&
    !founding &&
    !founderProof &&
    !projects.some(
      (c) => c.source === 'openai.com' && ['Research lead', 'Systems lead'].includes(c.role)
    )
  // Use the exact reviewed credits before automatic fallbacks. A new
  // incidental byline must not replace a verified product or work pair.
  const lead = projects.find((c) => isOwnershipRole(c.role))
  const core = projects.find((c) => isContributor(c.role))
  // Recover dates on the same work only. Profiles, capture dates and
  // unrelated activity cannot refresh a review. Keep the ledger immutable.
  function withWorkDate(source: Citation): Citation {
    if (source.published) return source
    const match = projects.find(
      (c) => canonicalWork(c.url) === canonicalWork(source.url) && published(c)
    )
    if (!match) return source
    if (source.text.startsWith('Profile source ·')) {
      // A patent used as the identity anchor is itself dated inventor evidence.
      return match.role === 'Named inventor' ? cite(match) : source
    }
    return { ...source, published: match.date }
  }
  const checked = verifiedWork(p, claims, emerging)
  if (checked) {
    // A separate review can supply the work while the exact reviewed
    // project credit supplies the scope. Never promote an employer title.
    const matches = (c: Claim) =>
      checked.sources.some((s) => canonicalWork(s.url) === canonicalWork(c.url))
    const scope =
      projects.find((c) => isOwnershipRole(c.role) && matches(c)) ||
      projects.find((c) => isContributor(c.role) && matches(c))
    if (
      scope &&
      (!checked.role || (isOwnershipRole(scope.role) && !isOwnershipRole(checked.role)))
    ) {
      checked.role = scope.role
    }
    checked.sources = checked.sources.map(withWorkDate)
    const proof = founding || founderProof
    if (proof) {
      if (priorRole) checked.prior = true
      checked.foundingSource = foundingSource
      if (!checked.sources.some((c) => c.url === proof.url)) checked.sources.push(cite(proof))
    }
    return checked
  }
  if (!review && !released && !founder && !extraPaper && !otherArticle) {
    const alumni = alumniBasis(p, claims)
    if (alumni && foundingSource) return { ...alumni, foundingSource, emerging: false }
    if (alumni || record || foundingSource) return alumni
    // One named credit supports a range, never ownership or repeat work by inference.
    const talks = projects
      .filter(
        (c) =>
          c.role === 'Presenter' && published(c) && /^https:\/\/youtu\.be\/[\w-]{11}$/.test(c.url)
      )
      .sort(newest)
    const talk = talks[0]
    const single = project || paper || talk
    if (!single) return
    const other = [
      ...projects.filter((c) => technical.has(c.role)),
      ...talks,
      ...(paper ? [paper] : []),
    ]
      .filter((c) => distinct(single, c))
      .sort(newest)[0]
    return {
      emerging: emerging(),
      execution: project
        ? technical.has(project.role)
          ? 'writing'
          : 'project'
        : paper
          ? 'research'
          : 'talk',
      role: single.role,
      summary: cite(single).text,
      ...(other && { repeat: 'supporting' }),
      sources: other ? [cite(single), cite(other)] : [cite(single)],
    }
  }
  const sources = new Map<string, Citation>()
  function add(c?: Citation) {
    if (!c) return
    const existing = sources.get(c.url)
    if (!existing) sources.set(c.url, c)
    else if (!existing.published && c.published)
      sources.set(c.url, { ...existing, published: c.published })
  }
  for (const c of Object.values(ev || {})) add(withWorkDate(c))
  for (const { c, launch } of launchesByPerson) {
    add(cite(c))
    add(launch)
  }
  if (project && !ev?.leadership) add(cite(project))
  if (founder) add(cite(founder))
  if (founderProof) add(cite(founderProof))
  if (paper && (!review || !ev?.range)) {
    add(cite(paper))
    if (paper.byline && bibliography) add(cite(bibliography))
  }
  for (const c of articles) add({ ...cite(c), published: c.date })
  const ownership = founder || lead || core
  if (ownership) add(cite(ownership))
  const equal =
    ev?.work?.url === 'https://cognition.com/blog/kevin-32b' &&
    ev.release?.url === 'https://huggingface.co/cognition-ai/Kevin-32B'
  const role = ownership?.role || (equal ? 'Equal contributor' : undefined)
  const repeat =
    ev?.range || new Set(launchesByPerson.map((x) => x.launch.url)).size > 1
      ? 'independent'
      : otherArticle || extraPaper
        ? 'supporting'
        : undefined
  const entry = projectSummaries.get(p.name)
  const projectSummary = entry?.credits.every((url) => projects.some((c) => c.url === url))
    ? entry.summary
    : undefined
  const summary =
    (review?.summary &&
      (priorRole ? 'Founder of ' + priorRole.title + '. ' : '') + review.summary) ||
    projectSummary ||
    [
      founder && founder.role + ' at ' + founder.title,
      work && cite(work).text,
      repeat === 'supporting' && (otherArticle || extraPaper)?.title,
    ]
      .filter(Boolean)
      .join(' · ')
  const writing =
    !!otherArticle &&
    !released &&
    !review &&
    !extraPaper &&
    !ownership &&
    projects.every((c) => technical.has(c.role))
  const solo =
    review &&
    soleAuthor(
      claims.flatMap((c) =>
        c.kind === 'Paper' &&
        c.evidence === 'Reviewed' &&
        c.source === 'arXiv' &&
        c.byline &&
        [ev?.work?.url, ev?.range?.url].includes(c.url)
          ? [{ ...c, ...c.byline }]
          : []
      )
    )
  return {
    ...(solo && { contribution: solo }),
    emerging: emerging(),
    execution: released ? 'release' : writing ? 'writing' : project ? 'project' : 'research',
    role,
    ...(priorRole && { prior: true }),
    ...(foundingSource && { foundingSource }),
    repeat,
    summary,
    ...((review?.summary || projectSummary) && { narrative: true }),
    sources: [...sources.values()],
  }
}

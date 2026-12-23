import type { Claim, Person } from '../src/types'
import { founderReview, publicUrl } from './founders'
import { verifiedWork } from './verified-work'

// Checked proceedings and preprints with different catalog titles. Keep
// both source links on the profile, but count them once for admission.
const editions = new Map([
  ['https://doi.org/10.1109/icra57147.2024.10611477', 'https://arxiv.org/abs/2310.08864'], // Open X-Embodiment
  ['https://doi.org/10.18653/v1/2020.emnlp-demos.6', 'https://arxiv.org/abs/1910.03771'], // Transformers
  ['https://doi.org/10.1109/cvpr52729.2023.00110', 'https://arxiv.org/abs/2311.01448'], // UltraLiDAR
])

function citation(url: string) {
  const key = url
    .toLowerCase()
    .split(/[?#]/)[0]
    .replace(/\/$/, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//, 'https://doi.org/')
    .replace(/^https:\/\/doi\.org\/10\.48550\/arxiv\./, 'https://arxiv.org/abs/')
    .replace(
      /^https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?$/,
      'https://arxiv.org/abs/$1'
    )
  return editions.get(key) || key
}

function title(c: Claim) {
  return c.title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/^\s*(?:(?:author|publisher) )?(?:correction|erratum|corrigendum)(?: to)?\s*:/, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function visible(c: Claim) {
  return (
    c.title &&
    c.source !== 'Manual correction' &&
    !/private|arfurgrok/i.test(c.source) &&
    c.role !== 'Work history' &&
    URL.canParse(c.url) &&
    publicUrl(new URL(c.url))
  )
}

// Evaluate reconciled profiles without mutating the source catalog. Personal
// exceptions are handled only in Store.rebuild, never in the public directory.
export function shouldList(p: Person): boolean {
  if (!p.claims.some((c) => c.kind === 'Paper')) return true
  if (p.builder?.links.length || p.claims.some((c) => c.result && c.evidence === 'Reviewed'))
    return true
  const claims = p.claims.filter(visible)
  const papers = claims.filter((c) => c.kind === 'Paper')
  const urls = new Set(papers.map((c) => citation(c.url)))
  if (urls.size > 1 && new Set(papers.map(title)).size > 1) return true
  if (
    claims.some((c) => {
      if (c.kind !== 'Project' && c.kind !== 'Organization' && c.kind !== 'Achievement')
        return false
      if (
        c.evidence === 'Publication' ||
        /^(author record|publication affiliation|bibliography)$/i.test(c.role)
      )
        return false
      if (
        /^https:\/\/(?:[\w.-]+\.)?(?:alphaxiv\.org|openalex\.org|orcid\.org|dblp\.org|semanticscholar\.org|scholar\.google\.com)\//i.test(
          c.url
        )
      )
        return false
      return !urls.has(citation(c.url))
    })
  )
    return true

  // Retain named, editorially selected team contributions, including
  // foundational papers and an explicitly reviewed meeting based on work.
  if (
    papers.some(
      (c) =>
        c.evidence === 'Reviewed' && c.role === 'Co-author' && c.source === new URL(c.url).hostname
    )
  )
    return true
  if (
    Object.values(p.meetings || {}).some(
      (m) => m.rank && m.built && m.why && m.workUrl && urls.has(citation(m.workUrl))
    )
  )
    return true

  // A checked pair can include works available only in the editorial ledger.
  // Revalidate the current credit rather than relying on an ID allowlist.
  return !!(founderReview(p, claims) || verifiedWork(p, claims, () => false))
}

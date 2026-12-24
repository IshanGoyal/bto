export const signals = ['work', 'range', 'release', 'leadership'] as const
export type Signal = (typeof signals)[number]
export type Citation = { text: string; url: string; published?: string }
export type FounderReview = {
  summary: string
  reviewed: string
  evidence: Partial<Record<Signal, Citation>>
}

// Each value indexes a credit on this profile. One source can support
// several facts, so these categories must never be summed into a score.
export type Readiness = Partial<
  Record<'founding' | 'lead' | 'product' | 'project' | 'research' | 'talk' | 'competition', number>
>
export const facets = [
  'founding',
  'product',
  'lead',
  'range',
  'project',
  'research',
  'talk',
  'unknown',
] as const
export type Facet = (typeof facets)[number]
export const evidenceLabel: Record<Facet, string> = {
  founding: 'Founder listed',
  product: 'Release credit',
  lead: 'Lead, co-creator or maintainer',
  range: 'Two distinct works',
  project: 'Project credit',
  research: 'Research credit',
  talk: 'Technical talk',
  unknown: 'Other evidence',
}
const owners = new Set([
  'Co-lead',
  'Maintainer',
  'Co-creator',
  'Project lead',
  'Engineering lead',
  'Component lead',
  'Creator',
  'Research lead',
  'Systems lead',
])
export const isOwnershipRole = (role?: string) => !!role && owners.has(role)

const contributors = new Set([
  'Named inventor',
  'Core contributor',
  'Foundational contributor',
  'Equal contributor',
  'Implementer',
  'Research contribution',
])
export const isContributor = (role?: string) => !!role && contributors.has(role)

export type EvidenceProfile = {
  activeFounder?: boolean
  foundingSource?: string
  basis?: import('./priority').FounderBasis
  readiness?: Readiness
  founder?: FounderReview
  credits?: { roleProof?: { title: string; url: string } }[]
}

// A company role must identify a founder, not simply a founding employee.
export const isFoundingTitle = (title: string) =>
  /^(?:(?:co[- ]?)?founder(?: (?:and|&) .+|, .+)?|(?:CEO|Chief Technology Officer) and (?:co[- ]?)?founder|Former Labs founder)$/i.test(
    title
  )

// Index zero is a valid founding credit. Neither a project byline, a CEO
// title alone nor the presence of an editorial builder review proves founding.
export function hasFoundingRole({ readiness, basis, credits, foundingSource }: EvidenceProfile) {
  return (
    !!foundingSource ||
    readiness?.founding !== undefined ||
    !!basis?.prior ||
    !!basis?.foundingSource ||
    isFoundingTitle(basis?.role || '') ||
    !!credits?.some(
      ({ roleProof }) => roleProof?.url.startsWith('https://') && isFoundingTitle(roleProof.title)
    )
  )
}

export function evidenceFor(profile: EvidenceProfile) {
  const { readiness = {}, founder, basis } = profile
  const found: Facet[] = []
  if (hasFoundingRole(profile)) found.push('founding')
  if (
    readiness.product !== undefined ||
    founder?.evidence.release ||
    basis?.execution === 'release'
  )
    found.push('product')
  if (
    readiness.lead !== undefined ||
    founder?.evidence.leadership ||
    isOwnershipRole(basis?.role) ||
    isOwnershipRole(basis?.contribution?.role)
  )
    found.push('lead')
  if (founder?.evidence.range || basis?.repeat) found.push('range')
  if (
    readiness.project !== undefined ||
    basis?.execution === 'project' ||
    basis?.contribution?.project ||
    basis?.execution === 'writing'
  )
    found.push('project')
  if (readiness.research !== undefined || basis?.execution === 'research') found.push('research')
  if (readiness.talk !== undefined || basis?.execution === 'talk') found.push('talk')
  if (!found.length) found.push('unknown')
  return found
}

// Public release and personal attribution must refer to the same named product.
// Only the named sections of these contributor lists were checked.
export function releasedProduct(c: {
  url: string
  title: string
  role: string
}): Citation | undefined {
  if (
    c.url === 'https://cursor.com/resources/Composer2.pdf#page=21' &&
    c.title === 'Composer 2 research team' &&
    c.role === 'Contributor'
  )
    return { text: 'Composer 2 release', url: 'https://cursor.com/blog/composer-2' }
  if (
    c.url === 'https://openai.com/openai-o1-contributions/' &&
    c.title === 'o1 reasoning research' &&
    ['Core contributor', 'Research lead', 'Foundational contributor'].includes(c.role)
  )
    return {
      text: 'OpenAI o1 release',
      url: 'https://openai.com/index/introducing-chatgpt-pro/',
    }
}

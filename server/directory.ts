import { addReviews, type ReviewFile } from './presenters'
import { attachRoleSources } from './roles'
import { reviewedSpecialty } from './practitioners'
import { shouldList } from './curation'
import { chemistryURL } from './olympiads'
import { profilePhoto, publicId } from './pictures'
import { checkedAccounts } from './social-check'
import { profileLinks } from './profile-links'
import { appendCredits, norm } from './companies'
import { reconcileProfiles } from './identities'
import { founderReview, publicUrl } from './founders'
import { applyPublicationDates } from './verified-work'
import { founderBasis, priorFounding } from './priority'
import { isFoundingTitle, releasedProduct, type Readiness } from '../src/founders'
import type { Catalog } from './store'
import type { Claim, Person } from '../src/types'
import type { Directory, PublicPerson, PublicCredit } from '../src/directory'

function external(value: string) {
  try {
    const u = new URL(value)
    return publicUrl(u)
  } catch {
    return false
  }
}

function credit(c: Claim): PublicCredit | undefined {
  if (
    (!external(c.url) &&
      !(
        c.kind === 'Achievement' &&
        c.result?.event === 'IChO' &&
        /^\d{4}$/.test(c.date || '') &&
        c.url === chemistryURL(Number(c.date))
      )) ||
    c.role === 'Work history' ||
    c.source === 'Manual correction' ||
    !c.title ||
    /private|arfurgrok/i.test(c.source)
  )
    return
  const { kind, title, role, url } = c
  if (kind !== 'Organization' && kind !== 'Paper' && kind !== 'Project' && kind !== 'Achievement')
    return
  const year = c.date?.match(/^\d{4}/)?.[0]
  return {
    kind,
    title,
    role,
    url,
    year,
    ...(c.roleProof &&
      external(c.roleProof.url) &&
      c.roleProof.url.replace(/\/$/, '') === url.replace(/\/$/, '') && {
        roleProof: { title: c.roleProof.title, url: c.roleProof.url, year: c.roleProof.year },
      }),
    ...(kind === 'Achievement' && c.result
      ? { result: { event: c.result.event, team: c.result.team, medal: c.result.medal } }
      : {}),
    org: kind === 'Organization' ? undefined : c.org?.split(' · ')[0] || undefined,
  }
}

// A capture or review date says nothing about when the work was published.
function published({ kind, evidence, date }: Claim) {
  if (
    (kind !== 'Project' && kind !== 'Paper') ||
    (evidence !== 'Reviewed' && evidence !== 'Publication') ||
    !date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date))
  )
    return
  if (new Date(date).toISOString().slice(0, 10) === date) return date
}

// Keep the actual source and evidence class until after the public links
// have been deduplicated. Synthetic employer labels cannot qualify.
function readinessFor(visible: { claim: Claim; index: number }[]) {
  const result: Readiness = {}
  for (const { claim: c, index } of visible) {
    if (c.kind === 'Achievement' && c.result) result.competition ??= index
    if (
      ((c.kind === 'Organization' &&
        (c.evidence === 'Reviewed' || c.evidence === 'Biography' || c.evidence === 'Directory')) ||
        (c.kind === 'Project' && c.evidence === 'Reviewed')) &&
      isFoundingTitle(c.role)
    ) {
      result.founding ??= index
    }
    if (
      c.kind === 'Paper' &&
      (c.evidence === 'Reviewed' || c.evidence === 'Publication') &&
      ['First author', 'Author credit', 'Co-author', 'Project lead'].includes(c.role)
    ) {
      result.research ??= index
    }
    if (c.kind !== 'Project' || c.evidence !== 'Reviewed') continue
    if (['Research lead', 'Co-lead', 'Maintainer', 'Systems lead'].includes(c.role))
      result.lead ??= index
    if (c.role === 'Presenter' && /^https:\/\/youtu\.be\/[\w-]{11}$/.test(c.url))
      result.talk ??= index
    if (releasedProduct(c)) result.product ??= index
    if (
      [
        'Named inventor',
        'Research lead',
        'Co-lead',
        'Maintainer',
        'Systems lead',
        'Contributor',
        'Foundational contributor',
        'Core contributor',
        'Author',
        'Co-author',
        'Co-creator',
        'Developer',
        'Engineering author',
      ].includes(c.role)
    )
      result.project ??= index
  }
  return result
}

function visibleClaims(p: Person) {
  return p.claims.flatMap((claim, index) => {
    const link = credit(claim)
    if (!link) return []
    return [{ claim, link, index }]
  })
}

function uniqueCredit() {
  const seen = new Set<string>()
  return (c: PublicCredit) => {
    const key = [c.kind, c.title, c.url, c.result && c.year].join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }
}

export function profileEvidence(p: Person) {
  const unique = uniqueCredit()
  const visible = visibleClaims(p).filter((c) => unique(c.link))
  const founder = founderReview(
    p,
    visible.map((c) => c.link)
  )
  const readiness = readinessFor(visible)
  const basis = founderBasis(p, visible, readiness, founder)
  return {
    founder,
    readiness,
    basis,
    foundingSource: basis ? undefined : priorFounding(p, visible)?.url,
  }
}

const careerFields: Record<string, string> = {
  cs: 'Computer science',
  math: 'Mathematics',
  physics: 'Physics',
  hardware: 'Hardware',
  chemistry: 'Chemistry',
  linguistics: 'Linguistics',
}

// Build from the checked-in sources and the bundled OpenAlex discoveries only.
// No runtime workspace, posts, user edits, notes, rankings or conversation prompts.
export function directory(
  catalog: Catalog,
  discoveries: Person[] = [],
  sites: Record<string, string> = {},
  reviews?: ReviewFile
): Directory {
  const byId = new Map<string, Person>()
  const add = (p: Person) => {
    if (p.id.startsWith('reported-')) return
    const old = byId.get(p.id)
    if (old) appendCredits(old, p)
    else byId.set(p.id, structuredClone(p))
  }
  catalog.people.forEach(add)
  for (const p of discoveries)
    if (
      p.id.startsWith('oa-') &&
      p.claims.every((c) => c.kind === 'Paper' && /^OpenAlex( · |$)/.test(c.source))
    )
      add(p)
  reconcileProfiles(byId, catalog.identities, new Set())
  attachRoleSources(byId, catalog)
  const sectors = catalog.sectors.map(({ id, name }) => ({ id, name }))
  const companies = (catalog.companies || []).map(({ name, sector, aliases, focus }) => ({
    name,
    sector,
    aliases,
    focus,
  }))
  if (reviews) addReviews(byId, companies, reviews)
  const orgs = new Map<string, string>()
  for (const c of companies) for (const a of [c.name, ...c.aliases]) orgs.set(norm(a), c.name)
  // Only explicitly listed homepages can be company destinations. Never infer one
  // from an evidence URL, which may belong to a publisher or investor.
  const homepages = new Map<string, string>()
  for (const [name, url] of Object.entries(sites)) {
    if (!external(url) || new URL(url).origin + '/' !== url)
      throw Error('Invalid homepage for ' + name)
    homepages.set(name, url)
  }
  function company(name: string) {
    const key = norm(name.replace(/ \((United States|United Kingdom)\)$/, ''))
    if (!['luma', 'scale', 'figure', 'modal', 'fair', 'cfs'].includes(key)) return orgs.get(key)
  }
  const people: PublicPerson[] = []
  for (const p of byId.values()) {
    if (!shouldList(p)) continue
    const visible = visibleClaims(p)
    const credits = visible.map(({ link }) => link)
    for (const c of p.claims) {
      if (
        c.kind === 'Reports to' &&
        c.source === 'OpenAI' &&
        c.role === 'Reports to' &&
        external(c.url)
      ) {
        credits.push({ kind: 'Organization', title: c.org || c.source, role: p.role, url: c.url })
      }
    }
    if (!credits.length) continue
    const links = credits.filter(uniqueCredit())
    // Reviewed subject labels belong to one citation, never the entire team.
    for (const { link, claim } of visible) {
      if (claim.kind === 'Organization' && p.org.endsWith(' · check role'))
        link.specialty = 'Dated role'
      const specialty = reviewedSpecialty(p.name, claim)
      if (specialty) link.specialty = specialty
      if (
        claim.kind === 'Project' &&
        claim.evidence === 'Reviewed' &&
        claim.connection === 'Credit'
      ) {
        if (claim.specialty) link.specialty = claim.specialty
        link.topics = claim.skills
        link.published = published(claim)
      }
    }
    const indexed = visible.flatMap(({ claim, link }) => {
      const index = links.indexOf(link)
      return index < 0 ? [] : [{ claim, index }]
    })
    const readiness = readinessFor(indexed)
    const teams = new Set<string>()
    for (const c of links) {
      const org = c.kind === 'Organization' ? c.title : c.org
      const match = org && company(org)
      if (match) teams.add(match)
      if (c.kind === 'Organization') c.website = homepages.get(match || c.title)
    }
    const [label, qualifier] = p.org.split(' · ')
    const primary = links.find((c) => c.kind === 'Organization' && norm(c.title) === norm(label))
    const source = primary || links.find((c) => c.org && norm(c.org) === norm(label))
    const org = source ? primary?.title || source.org : undefined
    // A historical founding credit alone does not establish an active role.
    const active =
      !qualifier &&
      org &&
      indexed.find(
        ({ claim: c }) =>
          c.kind === 'Organization' &&
          norm(c.title) === norm(org) &&
          isFoundingTitle(c.role) &&
          !/^former /i.test(c.role) &&
          ['Reviewed', 'Biography', 'Directory'].includes(c.evidence || '')
      )
    if (active) readiness.founding = active.index
    const documented =
      org &&
      links.find((c) => c.roleProof && (c.kind === 'Organization' ? c.title : c.org) === org)
        ?.roleProof
    const founder = founderReview(p, links)
    const role = !source
      ? undefined
      : qualifier === 'past'
        ? 'Past affiliation'
        : founder && qualifier === 'publication'
          ? 'Publication affiliation'
          : founder &&
              qualifier &&
              ['directory', 'check role', 'profile excerpt'].includes(qualifier)
            ? 'Listed affiliation'
            : primary
              ? primary.role
              : source.kind === 'Paper'
                ? 'Publication affiliation'
                : 'Project credit'
    const tags = [...new Set(visible.flatMap(({ claim }) => claim.skills))]
    if (founder) {
      const citations = Object.values(founder.evidence)
      for (const { claim, link } of visible) {
        // Indexing, revisions and duplicate DOI records must not resurface old work.
        const citation = citations.find((c) => c.url === link.url)
        if (link.kind === 'Project') link.published = published(claim)
        else if (citation) link.published = citation.published || published(claim)
        // These Figure grants claim the same five priority filings. Preserve
        // each credit and date, but count the family once in Rising.
        if (/^https:\/\/patents\.justia\.com\/patent\/(12822377|12707556)$/.test(link.url))
          link.family = 'figure-torso-battery'
      }
    }
    const id = publicId(p.id)
    const basis = founderBasis(p, indexed, readiness, founder)
    if (basis?.identity) links.push(...applyPublicationDates(p.id, links))
    const field = basis?.alumni?.field
    if (field && Object.hasOwn(careerFields, field) && !sectors.some((s) => s.id === field))
      sectors.push({ id: field, name: careerFields[field] })
    const photo = profilePhoto(id, p.name, links)
    const socialLinks = profileLinks(id, p, links, photo)
    people.push({
      id,
      name: p.name,
      ...(p.kind === 'Leader' && { leadership: true }),
      photo,
      socialLinks,
      socialChecks: checkedAccounts(id, socialLinks),
      org,
      ...(active && { activeFounder: true }),
      role: active
        ? [active.claim.role, role && !isFoundingTitle(role) && role !== 'Project credit' && role]
            .filter(Boolean)
            .join(' · ')
        : documented && qualifier !== 'past' && !founder
          ? documented.title +
            ' · ' +
            (documented.year ? 'source ' + documented.year : 'undated source')
          : role,
      fields: [...new Set([...p.sectors, ...(field ? [field] : [])])].filter((id) =>
        sectors.some((s) => s.id === id)
      ),
      teams: [...teams],
      tags,
      credits: links,
      readiness,
      foundingSource: basis ? undefined : priorFounding(p, indexed)?.url,
      founder,
      basis,
    })
  }
  // Do not publish the private ordering of the research database.
  people.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  return {
    sectors,
    companies,
    people,
    sources:
      catalog.program?.related
        .filter((s) => external(s.url))
        .map(({ name, url }) => ({ name, url })) || [],
  }
}

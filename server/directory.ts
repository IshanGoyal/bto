import { chemistryURL } from './olympiads'
import { profilePhoto, publicId } from './pictures'
import { appendCredits, norm } from './companies'
import { reconcileProfiles } from './identities'
import type { Catalog } from './store'
import type { Claim, Person } from '../src/types'
import type { Directory, PublicPerson, PublicCredit } from '../src/directory'

function external(value: string) {
  try {
    const u = new URL(value)
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.search &&
      !/arfurgrok/i.test(value) &&
      /\./.test(u.hostname) &&
      !/^(localhost|127\.|0\.)/.test(u.hostname)
    )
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
    ...(kind === 'Achievement' && c.result
      ? { result: { event: c.result.event, team: c.result.team, medal: c.result.medal } }
      : {}),
    org: kind === 'Organization' ? undefined : c.org?.split(' · ')[0] || undefined,
  }
}

// Build from the checked-in sources and the bundled OpenAlex discoveries only.
// No runtime workspace, posts, user edits, notes, rankings or conversation prompts.
export function directory(
  catalog: Catalog,
  discoveries: Person[] = [],
  sites: Record<string, string> = {}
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
  const sectors = catalog.sectors.map(({ id, name }) => ({ id, name }))
  const companies = (catalog.companies || []).map(({ name, sector, aliases, focus }) => ({
    name,
    sector,
    aliases,
    focus,
  }))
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
    const credits = p.claims.map(credit).filter((c): c is PublicCredit => !!c)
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
    const seen = new Set<string>()
    const links = credits.filter((c) => {
      const key = [c.kind, c.title, c.url, c.result && c.year].join('|')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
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
    const role = !source
      ? undefined
      : qualifier === 'past'
        ? 'Past affiliation'
        : primary
          ? primary.role
          : source.kind === 'Paper'
            ? 'Publication affiliation'
            : 'Project credit'
    const tags = [...new Set(p.claims.filter((c) => credit(c)).flatMap((c) => c.skills))]
    const id = publicId(p.id)
    people.push({
      id,
      name: p.name,
      photo: profilePhoto(id, p.name, links),
      org,
      role,
      fields: p.sectors.filter((id) => sectors.some((s) => s.id === id)),
      teams: [...teams],
      tags,
      credits: links,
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

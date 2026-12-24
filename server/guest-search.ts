import { networkPage } from '../src/networkPage'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import {
  fold,
  displayRole,
  indexDirectory,
  networkSearchName,
  matches,
  searchDirectory,
  terms,
  type Directory,
  type PublicPerson,
  type PublicCredit,
} from '../src/directory'
import { searchChoices } from '../src/guidance'
import { companyTopic } from '../src/investor'

// This fingerprint identifies the previously released public edition only.
// Never fall back to the live research catalog or workspace for guest searches.
const edition = '934dc3925ceb4679c7b1d80bcdffaeb721a330ff23892af6dc145ae7f6b41926'
const size = 35
const web = (s?: string) => (s?.startsWith('https://') ? s : undefined)
function displayCredit(c: PublicCredit): PublicCredit {
  const { kind, title, role, org, year, published, specialty } = c
  const result = c.result && { event: c.result.event, team: c.result.team, medal: c.result.medal }
  return {
    kind,
    title,
    role,
    org,
    year,
    published,
    specialty,
    result,
    url: web(c.url) || '',
    website: web(c.website),
  }
}
function displayPerson(p: PublicPerson): PublicPerson {
  const { id, name, org, role, fields, teams, tags } = p
  const credits = p.credits.filter((c) => web(c.url)).map(displayCredit)
  const pic = p.photo
  const photo =
    pic && /^\/pfp\/[a-f0-9]{16}\.webp$/.test(pic.path) && web(pic.src)
      ? {
          path: '/api/v1/portrait?file=' + pic.path.slice(5),
          src: pic.src,
          creator: pic.creator,
          license: pic.license,
        }
      : undefined
  const ycBatches = p.ycBatches?.filter((b) => typeof b === 'string' && /^[WSPF]\d{2}$/.test(b))
  return { id, name, org, role, fields, teams, tags, credits, photo, ycBatches }
}
export function guestIndex(data: Directory) {
  const companies = data.companies.map(({ name, sector, focus, aliases }) => ({
    name,
    sector,
    focus,
    aliases,
  }))
  const sectors = data.sectors.map(({ id, name }) => ({ id, name }))
  const people = data.people.map(displayPerson).filter((p) => p.credits.length)
  const photos = new Set(people.map((p) => p.photo?.path).filter(Boolean))
  const ix = indexDirectory({ people, companies, sectors, sources: [], ycOrder: data.ycOrder })
  function query(input: URLSearchParams): GuestResults {
    const q = (input.get('q') || '').trim().slice(0, 140)
    const field = input.get('field') || ''
    const team = input.get('team') || ''
    const group = input.get('group') || ''
    const view = input.get('view')
    const offset = Math.max(
      0,
      Math.min(people.length, Number.parseInt(input.get('offset') || '0', 10) || 0)
    )
    const words = terms(q)
    const section = ix.groups.get(group)
    const scope = { field, team, group }
    const summary = { sectors, counts: Object.fromEntries(ix.fieldCounts), total: people.length }
    if (view === 'Suggest') return { choices: q ? searchChoices(ix, q, scope).slice(0, 8) : [] }
    if (view === 'Companies') {
      const items = companies.filter(
        (c) =>
          (!field || c.sector === field) &&
          (companyTopic(q, c) ??
            matches(
              fold([c.name, c.focus, ...c.aliases, ix.sectors.get(c.sector)].join(' ')),
              words,
              true
            ))
      )
      return {
        ...summary,
        total: items.length,
        companies: items.map((c) => ({
          name: c.name,
          focus: c.focus,
          count: ix.roster.get(c.name)?.length || 0,
        })),
      }
    }
    if (view === 'Networks' && (input.has('page') || input.has('type'))) {
      const params = new URLSearchParams(input)
      params.set('q', q)
      const result = networkPage(ix, params)
      return { total: result.total, networkPage: result }
    }
    if (view === 'Networks') {
      const items = ix.networks.filter((g) => matches(fold(networkSearchName(g) + ' ' + g.kind), words, true))
      return {
        ...summary,
        total: items.length,
        networks: items
          .slice(offset, offset + size)
          .map((g) => ({ name: g.name, id: g.id, kind: g.kind, count: g.ids.length })),
      }
    }
    if (view === 'Profile') {
      const profile = ix.byId.get(input.get('id') || '')
      return { profile: profile || null }
    }
    const { rows } = searchDirectory(ix, q, field, team, group, undefined, undefined, false)
    const page = rows.slice(offset, offset + (view === 'Home' ? 6 : size))
    return {
      ...summary,
      total: rows.length,
      group: section?.name,
      people: page.map(({ p, work }) => ({
        id: p.id,
        name: p.name,
        org: (group || team || q) && work.org ? work.org : p.org,
        role:
          (group || team) && work.kind === 'Project' && work.role.startsWith('Contributor ·')
            ? work.role
            : displayRole(p, work),
        fields: p.fields,
        photo: p.photo,
        ycBatches: p.ycBatches,
        work: displayCredit(work),
      })),
    }
  }
  return { query, photos }
}
export type GuestResults = {
  sectors?: Directory['sectors']
  counts?: Record<string, number>
  total?: number
  group?: string
  choices?: ReturnType<typeof searchChoices>
  profile?: PublicPerson | null
  companies?: { name: string; count: number; focus: string }[]
  networkPage?: ReturnType<typeof networkPage>
  networks?: { name: string; count: number; id: string; kind: string }[]
  people?: (Pick<
    PublicPerson,
    'name' | 'id' | 'org' | 'role' | 'photo' | 'fields' | 'ycBatches'
  > & {
    work: PublicCredit
  })[]
}
const supplement = '9ff817780069370c9f2021180649f83e799bd397a56c51fae32869dd47791d2f'
async function checked(path: string, expected: string): Promise<Directory> {
  const bytes = gunzipSync(await readFile(path))
  if (createHash('sha256').update(bytes).digest('hex') !== expected)
    throw Error('Guest edition unavailable')
  return JSON.parse(bytes.toString())
}

async function loadGuestIndex() {
  const [base, extra] = await Promise.all([
    checked('.cloud/owner/directory.json.gz', edition),
    checked('.cloud/owner/guest-supplement.gz', supplement),
  ])
  base.people.push(...extra.people)
  base.companies.push(...extra.companies)
  const yc = await checked(
    '.cloud/owner/guest-yc.gz',
    '52ef9c8c5d8e91b5e99d497ab4646df8838ec34a28c1abee41df03fa08e8a421'
  )
  base.ycOrder = yc.ycOrder
  const profiles = new Map(base.people.map((p) => [p.id, p]))
  for (const row of yc.people) {
    const prior = profiles.get(row.id)
    if (prior) {
      if (prior.name !== row.name || prior.ycBatches) throw Error('YC identity mismatch')
      prior.ycBatches = row.ycBatches
      prior.teams = [...new Set([...prior.teams, ...row.teams])]
      prior.credits.push(...row.credits)
    } else profiles.set(row.id, row)
  }
  // Only the pinned, public GitHub supplement belongs in the guest index.
  const oss = await checked(
    '.cloud/owner/guest-oss.gz',
    'bd7ecb97f67c2472514a705fc618eb34e171db0f4f4dea917ad5dcf15d1c7ff5'
  )
  base.companies.push(...oss.companies)
  for (const row of oss.people) {
    const prior = profiles.get(row.id)
    if (!prior) {
      profiles.set(row.id, row)
      continue
    }
    if (prior.name !== row.name) throw Error('Open-source identity mismatch')
    for (const field of ['fields', 'tags', 'teams'] as const)
      prior[field] = [...new Set([...prior[field], ...row[field]])]
    for (const c of row.credits)
      if (!prior.credits.some((old) => old.url === c.url && old.title === c.title))
        prior.credits.push(c)
  }
  // Only signed-off team credits, independently pinned from the owner catalog.
  const sora = await checked('.cloud/owner/guest-sora.gz', '5c04021299637a3fd13b89bbc85de6776ae00278a826549e2f3b6752f25c574f')
  for (const row of sora.people) {
    const prior = profiles.get(row.id)
    if (!prior) {
      profiles.set(row.id, row)
      continue
    }
    if (prior.name !== row.name) throw Error('Project credit identity mismatch')
    for (const field of ['fields', 'teams'] as const)
      prior[field] = [...new Set([...prior[field], ...row[field]])]
    for (const c of row.credits)
      if (!prior.credits.some(old => old.url === c.url && old.title === c.title)) prior.credits.push(c)
  }
  const programs = await checked('.cloud/owner/guest-programs.gz', '65c699812a8c08853ede4bf50de1fc63efb4327fb5c1000c0a580bd9daae40c1')
  for (const row of programs.people) {
    const prior = profiles.get(row.id)
    if (!prior) {
      profiles.set(row.id, row)
      continue
    }
    if (prior.name !== row.name) throw Error('Program identity mismatch')
    for (const field of ['fields', 'tags', 'teams'] as const)
      prior[field] = [...new Set([...prior[field], ...row[field]])]
    prior.credits.push(...row.credits)
  }
  base.people = [...profiles.values()]
  return guestIndex(base)
}

let cache: Promise<ReturnType<typeof guestIndex>> | undefined
export function guestSearch() {
  return (cache ??= loadGuestIndex().catch((error) => {
    cache = undefined
    throw error
  }))
}
export async function guestPortrait(name: string) {
  if (!/^[a-f0-9]{16}\.webp$/.test(name)) return
  if (!(await guestSearch()).photos.has('/api/v1/portrait?file=' + name)) return
  return readFile('.cloud/owner/pfp/' + name).catch(() => undefined)
}

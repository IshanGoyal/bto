import fs from 'node:fs'
import { get, put } from '@vercel/blob'
import { dateInLA } from '../src/daily'
import { fold } from '../src/investor'
import { publicUpdate, type PublicUpdate, type PublicWork } from '../src/public-work'
import { mergeChecks, refreshChecks } from './social-check'
import { publicId } from './pictures'
import { ingestWork, request } from './refresh'

type Author = { name: string; org: string }
const manifest = '.cloud/public-authors.json'
function roster() {
  const entries: Record<string, Author> = JSON.parse(fs.readFileSync(manifest, 'utf8'))
  return new Map(Object.entries(entries))
}
const path = 'public/recent-papers-v1.json'

export async function collectPublicWork(
  today: string,
  fetchPage = request,
  authors: ReadonlyMap<string, Author> = roster()
) {
  // Include the extra month used by the 30-day comparison in Rising.
  const since = new Date(Date.parse(today) - 209 * 86400000).toISOString().slice(0, 10)
  const deadline = AbortSignal.timeout(90000)
  const ids = [...authors.keys()]
  const works: PublicWork[] = []
  const seen = new Set<string>()
  for (let offset = 0; offset < ids.length; offset += 40) {
    const batch = ids.slice(offset, offset + 40)
    const url = new URL('https://api.openalex.org/works')
    url.searchParams.set(
      'filter',
      [
        'author.id:' + batch.map((id) => id.slice(3)).join('|'),
        'has_doi:true',
        'is_retracted:false',
        'authors_count:<19',
        'type:article|preprint',
        'from_publication_date:' + since,
        'to_publication_date:' + today,
      ].join(',')
    )
    url.searchParams.set('sort', 'publication_date:desc')
    url.searchParams.set('select', 'doi,title,authorships,publication_date,is_retracted,type')
    url.searchParams.set('per_page', '100')
    if (process.env.OPENALEX_API_KEY) url.searchParams.set('api_key', process.env.OPENALEX_API_KEY)
    for (let page = 1; ; page++) {
      if (page > 10) throw Error('Public update exceeds page limit')
      url.searchParams.set('page', String(page))
      const res = await fetchPage(url.href, deadline)
      if (!res.ok) throw Error('Public source unavailable')
      const { results, meta } = await res.json()
      if (
        !Array.isArray(results) ||
        !Number.isSafeInteger(meta?.count) ||
        results.length < Math.min(100, meta.count - (page - 1) * 100)
      )
        throw Error('Incomplete public work response')
      for (const item of results) {
        if (
          item?.is_retracted !== false ||
          !['article', 'preprint'].includes(item.type) ||
          item.publication_date < since
        )
          continue
        for (const p of ingestWork(item, '', '', today)) {
          const expected = authors.get(p.id)
          if (
            !expected ||
            !batch.includes(p.id) ||
            fold(p.name) !== fold(expected.name) ||
            !p.claims[0].org ||
            fold(p.claims[0].org) !== fold(expected.org)
          )
            continue
          const { title, url, role, date } = p.claims[0]
          const key = p.id + '|' + url.toLowerCase()
          if (seen.has(key) || !date || role !== 'First author') continue
          seen.add(key)
          works.push({ id: publicId(p.id), title, url, role, published: date })
        }
      }
      if (page * 100 >= meta.count) break
    }
  }
  return publicUpdate({ asOf: today, works }, today)
}

async function read() {
  const res = await get(path, { access: 'private', useCache: false })
  if (!res?.stream) return
  const update = publicUpdate(await new Response(res.stream).json(), dateInLA())
  const allowed = new Set([...roster().keys()].map(publicId))
  update.works = update.works.filter((w) => allowed.has(w.id))
  update.checks = mergeChecks(update.checks)
  return { update, etag: res.blob.etag }
}

export const publicFeed = {
  async load(): Promise<PublicUpdate> {
    return (await read())?.update ?? { asOf: dateInLA(), works: [] }
  },
  async refresh() {
    const existing = await read()
    const date = dateInLA()
    const [update, checks] = await Promise.all([
      collectPublicWork(date),
      refreshChecks(existing?.update.checks, date),
    ])
    update.checks = checks
    const body = JSON.stringify(update)
    if (!update.works.length || Buffer.byteLength(body) > 4000000)
      throw Error('Unexpected public snapshot size')
    await put(path, body, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: !!existing,
      ifMatch: existing?.etag,
      contentType: 'application/json',
      cacheControlMaxAge: 60,
    })
    return { asOf: update.asOf, works: update.works.length }
  },
}

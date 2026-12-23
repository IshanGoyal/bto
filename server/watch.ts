import { load } from 'cheerio'
import type { Store } from './store'
import { norm } from './companies'
import type { RoleCheck } from './brief'
import { dateInLA } from '../src/daily'
import { createHash } from 'node:crypto'
import type { Lead } from '../src/types'

export function checkText(html: string, name: string, company: string, aliases: string[]) {
  const $ = load(html)
  $('script,nav,style,footer,noscript').remove()
  const words = ' ' + norm($('body').text()) + ' '
  const includes = (s: string) => words.includes(' ' + norm(s) + ' ')
  return includes(name) && [company, ...aliases].some(includes) ? 'Both names found' : 'Review page'
}
export async function monitor(
  s: Store,
  now: Date,
  deadline: AbortSignal,
  read = async (url: string) =>
    fetch(url, {
      signal: AbortSignal.any([deadline, AbortSignal.timeout(6000)]),
      redirect: 'error',
    })
) {
  // Only check curated evidence URLs. Never fetch edits, user-entered URLs or redirects.
  const checks: RoleCheck[] = []
  const day = Math.floor(+now / 86400000)
  const seen = new Map<string, Promise<string>>()
  const pull = async (url: string) => {
    const res = await read(url)
    if (!res.ok || !res.body || Number(res.headers.get('content-length')) > 3500000) throw Error()
    const reader = res.body.getReader()
    let size = 0
    const chunks: Uint8Array[] = []
    try {
      for (;;) {
        const part = await reader.read()
        if (part.done) break
        size += part.value.length
        if (size > 3500000) throw Error()
        chunks.push(part.value)
      }
    } finally {
      await reader.cancel()
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  const date = dateInLA(now)
  const companies = [...s.companies.companies]
  const original = new Map(s.catalog.people.map((p) => [p.id, p]))
  const run = async () => {
    for (let c = companies.shift(); c; c = companies.shift()) {
      const group = s.companies.roster(c.name).filter((p) => {
        const m = original.get(p.id)?.meetings?.[c!.name]
        if (!m?.rank || m.proof !== p.meeting?.proof || !URL.canParse(m.proof)) return false
        const u = new URL(m.proof)
        return (
          u.protocol === 'https:' &&
          !u.port &&
          !u.username &&
          !u.password &&
          /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
          !/(linkedin|theorg|alphaxiv|openalex|arxiv)\./i.test(u.hostname)
        )
      })
      if (!group.length) continue
      const p = group[day % group.length],
        url = p.meeting!.proof
      let status: RoleCheck['status'] = 'Unavailable'
      try {
        if (!seen.has(url)) seen.set(url, pull(url))
        status = checkText(await seen.get(url)!, p.name, c.name, c.aliases)
      } catch {}
      checks.push({ id: p.id, name: p.name, company: c.name, url, date, status })
    }
  }
  await Promise.all(Array.from({ length: 5 }, run))
  checks.sort((a, b) => a.company.localeCompare(b.company))
  // Capture new public company directory entries only after establishing the baseline.
  const pages = [
    'https://yc-oss.github.io/api/companies/all.json',
    'https://news.ycombinator.com/showrss',
  ]
  const unavailable: string[] = []
  const successful: string[] = []
  const tips: Lead[] = []
  let ycIds: number[] | undefined
  let ycCompanies: unknown[] | undefined
  const record = (text: string, url: string, published?: string) => {
    tips.push({
      id: 'launch-' + createHash('sha256').update(url).digest('hex').slice(0, 24),
      published,
      text: text.slice(0, 300),
      url,
      notice: true,
      observed: now.toISOString(),
      status: 'open',
    })
  }
  try {
    const result = await read(pages[0])
    if (!result.ok) throw Error()
    const list = (await result.json()) as {
      id: number
      name: string
      slug: string
      one_liner?: string
    }[]
    if (!Array.isArray(list)) throw Error()
    const entries = list.filter(
      (row) =>
        Number.isInteger(row?.id) &&
        typeof row.name === 'string' &&
        row.name &&
        typeof row.slug === 'string' &&
        /^[a-z0-9-]+$/.test(row.slug)
    )
    if (entries.length < 1000) throw Error()
    ycCompanies = entries
    const known = s.get<number[]>('yc-ids', [])
    const ids = new Set(known)
    for (const row of entries) {
      if (known.length && !ids.has(row.id))
        record(
          'New YC startup listing · ' + row.name + ' · ' + (row.one_liner || row.slug),
          'https://www.ycombinator.com/companies/' + row.slug
        )
      ids.add(row.id)
    }
    ycIds = [...ids]
    successful.push('YC directory')
  } catch {
    unavailable.push('YC directory')
  }
  try {
    const result = await read(pages[1])
    if (!result.ok) throw Error()
    const $ = load(await result.text(), { xml: true })
    if (!$('item').length) throw Error()
    $('item').each((_, el) => {
      const title = $(el).find('title').text()
      const link = $(el).find('comments').text()
      const published = Date.parse($(el).find('pubDate').text())
      const age = +now - published
      if (
        age >= 0 &&
        age < 3 * 86400000 &&
        /^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/.test(link) &&
        /\b(stealth|launch|co-founder|startup|founded|former|ex-(google|meta|anthropic|openai))\b/i.test(
          title
        )
      )
        record('Launch lead · ' + title, link, new Date(published).toISOString())
    })
    successful.push('Show HN')
  } catch {
    unavailable.push('Show HN')
  }
  return { checks, unavailable, successful, tips, ycIds, ycCompanies }
}

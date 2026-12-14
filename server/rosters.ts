import { load } from 'cheerio'
import type { Person } from '../src/types'
import { normalizeName } from './signals'

const pages = [
  { key: 'macro', title: 'Macrogrants', url: 'https://macrogrants.com/#people' },
  { key: 'jmail', title: 'Jmail', url: 'https://jmail.world/about#built-by' },
  {
    key: 'recommended',
    title: 'Luke Igel’s recommendations',
    url: 'https://lucasigel.com/amazing-people',
  },
] as const

export function rosterNames(key: (typeof pages)[number]['key'], html: string) {
  const $ = load(html)
  let names: string[]
  if (key === 'macro')
    names = $('#people .name a')
      .toArray()
      .map((el) => $(el).text().replace(' “Hudzah”', ''))
  else if (key === 'recommended')
    names = $('a[href^=http]')
      .toArray()
      .map((el) => $(el).siblings('p').text().replace('Hudzah Nazoordeen', 'Hudhayfa Nazoordeen'))
  else {
    // Jmail currently serves its credits inside the serialized React document.
    const body =
      html.replaceAll('\\"', '"').split('"id":"built-by"')[1]?.split('"id":"technology"')[0] || ''
    names = Array.from(body.matchAll(/"href":"(https:\/\/[^"]+)"[^}]*\},"children":"([^"]+)"/g))
      .filter((m) => new URL(m[1]).hostname !== 'kino.ai')
      .map((m) => m[2].replace(' (Coffeezilla)', ''))
  }
  const records = new Map<string, string>()
  for (const name of names) {
    const n = name.trim().replace(/\s+/g, ' ')
    if (n && n.length < 90) records.set(normalizeName(n), n)
  }
  if (!records.size) throw Error('No public names found')
  return records
}

export function checkRosters(people: Person[], read: (url: string) => Promise<Response>) {
  return Promise.all(
    pages.map(async (page) => {
      const local = new Map(
        people
          .filter((p) => p.builder?.links.some((l) => l.key === page.key))
          .map((p) => [normalizeName(p.name), p.name])
      )
      try {
        const remote = rosterNames(page.key, await (await read(page.url)).text())
        const added = Array.from(remote)
          .filter(([key]) => !local.has(key))
          .map(([, name]) => name)
        const missing = Array.from(local)
          .filter(([key]) => !remote.has(key))
          .map(([, name]) => name)
        if (missing.length > local.size / 2) throw Error('Possible source layout change')
        return { ...page, error: undefined, count: remote.size, added, missing }
      } catch (err) {
        return {
          ...page,
          count: undefined,
          error: String(err),
          added: [] as string[],
          missing: [] as string[],
        }
      }
    })
  )
}

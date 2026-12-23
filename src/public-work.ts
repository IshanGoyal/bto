import { citationUrl } from './daily'
import { fold, type Directory, type PublicCredit } from './directory'
import { platformOf, type SocialCheck } from './social'
import { day } from './priority'

export type PublicWork = {
  id: string
  title: string
  url: string
  published: string
  role: 'First author'
}
export type PublicUpdate = { asOf: string; works: PublicWork[]; checks?: SocialCheck[] }

// Reconstruct the public response, even for previously saved snapshots. No
// raw provider objects, private state or extra fields cross this boundary.
export function publicUpdate(input: unknown, today: string): PublicUpdate {
  const data = input as Partial<PublicUpdate> | null
  if (
    !data ||
    typeof data.asOf !== 'string' ||
    day(data.asOf) === undefined ||
    data.asOf > today ||
    !Array.isArray(data.works) ||
    data.works.length > 5000
  )
    throw Error('Invalid public update')
  const works: PublicWork[] = []
  for (const w of data.works) {
    if (
      !w ||
      typeof w.id !== 'string' ||
      !/^[a-f0-9]{14}$/.test(w.id) ||
      typeof w.published !== 'string' ||
      day(w.published) === undefined ||
      w.published > data.asOf ||
      typeof w.url !== 'string' ||
      w.url.length > 250 ||
      !/^https:\/\/doi\.org\/10\.\d+\/[^\s?#]+$/.test(w.url) ||
      typeof w.title !== 'string' ||
      w.title.length > 360 ||
      !w.title.trim() ||
      w.role !== 'First author'
    )
      continue
    works.push({
      id: w.id,
      url: w.url,
      title: w.title.trim(),
      published: w.published,
      role: w.role,
    })
  }
  const checks: SocialCheck[] = []
  if (Array.isArray(data.checks) && data.checks.length <= 5000) {
    for (const c of data.checks) {
      if (
        !c ||
        typeof c.id !== 'string' ||
        !/^[a-f0-9]{14}$/.test(c.id) ||
        typeof c.url !== 'string' ||
        c.url.length > 250 ||
        !platformOf(c.url) ||
        typeof c.live !== 'boolean' ||
        typeof c.checked !== 'string' ||
        day(c.checked) === undefined ||
        c.checked > data.asOf
      )
        continue
      checks.push({ id: c.id, url: c.url, checked: c.checked, live: c.live })
    }
  }
  return { asOf: data.asOf, works, ...(checks.length ? { checks } : {}) }
}

export const workUrl = (url: string) =>
  citationUrl(url.split(/[?#]/)[0])
    .replace(/(arxiv\.org\/abs\/\d{4}\.\d{4,5})v\d+$/i, '$1')
    .replace(/^https:\/\/doi\.org\/.+$/i, (doi) => doi.toLowerCase())

export function withPublicWork(directory: Directory, update: PublicUpdate): Directory {
  const byPerson = new Map<string, PublicWork[]>()
  for (const work of update.works) {
    const items = byPerson.get(work.id) || []
    items.push(work)
    byPerson.set(work.id, items)
  }
  const checks = new Map(update.checks?.map((c) => [c.url, c]))
  if (!byPerson.size && !checks.size) return directory
  let changed = false
  const people = directory.people.map((p) => {
    if (checks.size && p.socialChecks) {
      const socialChecks = p.socialChecks.map((c) => {
        const next = checks.get(c.url)
        return next && next.id === p.id && next.id === c.id && next.checked >= c.checked ? next : c
      })
      if (socialChecks.some((c, i) => c !== p.socialChecks?.[i])) {
        changed = true
        p = { ...p, socialChecks }
      }
    }
    const items = byPerson.get(p.id)
    if (!items || !p.basis?.identity) return p
    const urls = new Set([...p.credits, ...p.basis.sources].map((c) => workUrl(c.url)))
    const titles = new Set(p.credits.map((c) => fold(c.title)))
    const extra: PublicCredit[] = []
    // Keep the first publication date when two versions share a title.
    items.sort((a, b) => a.published.localeCompare(b.published))
    for (const { title, url, role, published } of items) {
      const key = workUrl(url)
      const name = fold(title)
      if (!name || urls.has(key) || titles.has(name)) continue
      urls.add(key)
      titles.add(name)
      extra.push({ kind: 'Paper', title, url, role, published, year: published.slice(0, 4) })
    }
    if (!extra.length) return p
    changed = true
    // The readiness references are indices into the original credits.
    return { ...p, credits: p.credits.concat(extra.reverse()) }
  })
  return changed ? { ...directory, people } : directory
}

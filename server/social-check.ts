import fs from 'node:fs'
import { accountHandle, platformOf, type SocialCheck } from '../src/social'
import { day } from '../src/priority'
import type { SocialLinks } from '../src/types'

const file = 'data/rising-checks.json'
const reviewed: SocialCheck[] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
const byId = new Map<string, SocialCheck[]>()
for (const c of reviewed) byId.set(c.id, [...(byId.get(c.id) || []), c])

export function checkedAccounts(id: string, links?: SocialLinks) {
  if (!links) return
  const checks = byId.get(id)?.filter((c) => {
    const platform = platformOf(c.url)
    return platform && links[platform] === c.url
  })
  if (checks?.length) return checks
}

// Only issue a public GET for an individual account. Never follow redirects.
export type LinkStatus = 'live' | 'missing' | 'unconfirmed'
export async function checkSocial(
  platform: keyof SocialLinks,
  url: string,
  request = fetch
): Promise<LinkStatus> {
  const handle = accountHandle(platform, url)
  if (!handle) return 'unconfirmed'
  try {
    const response = await request(url, {
      redirect: 'manual',
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
      headers: { Accept: 'text/html' },
    })
    if (response.status === 404 || response.status === 410) return 'missing'
    if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html'))
      return 'unconfirmed'
    const html = (await response.text()).toLowerCase()
    const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1].trim() || ''
    if (
      platform === 'github' &&
      title.endsWith(' · github') &&
      html.includes('property="og:url" content="' + url.toLowerCase() + '"') &&
      html.includes('vcard-username')
    )
      return 'live'
    if (platform === 'x' && title.endsWith('(@' + handle + ') / x')) return 'live'
    if (
      platform === 'linkedin' &&
      title.endsWith(' | linkedin') &&
      html.includes('rel="canonical" href="' + url.toLowerCase() + '"') &&
      html.includes('schema.org') &&
      /"@type"\s*:\s*"person"/.test(html)
    )
      return 'live'
    return 'unconfirmed'
  } catch {
    return 'unconfirmed'
  }
}

// Only a reviewed person/account pair can be renewed. An external snapshot
// cannot introduce accounts, change owners or supply arbitrary fetch targets.
export function mergeChecks(previous: SocialCheck[] = [], baseline = reviewed) {
  const latest = new Map(previous.map((c) => [c.url, c]))
  return baseline.map((c) => {
    const last = latest.get(c.url)
    return last && last.id === c.id && last.checked >= c.checked ? last : c
  })
}

export async function refreshChecks(
  previous: SocialCheck[] | undefined,
  date: string,
  check = checkSocial,
  baseline = reviewed
) {
  const checks = mergeChecks(previous, baseline)
  const today = day(date)
  if (today === undefined) throw Error('Invalid check date')
  // Rotate through the reviewed accounts weekly. Limit each service to one
  // request at a time. A blocked response never renews the last success.
  await Promise.all(
    (['github', 'linkedin', 'x'] as const).map(async (platform) => {
      for (let i = today % 7; i < checks.length; i += 7) {
        const c = checks[i]
        if (c.checked >= date || platformOf(c.url) !== platform) continue
        const status = await check(platform, c.url)
        if (status !== 'unconfirmed') checks[i] = { ...c, checked: date, live: status === 'live' }
      }
    })
  )
  return checks
}

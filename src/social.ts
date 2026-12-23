import type { PublicPerson } from './directory'
import { day } from './priority'
import type { SocialLinks } from './types'

export type SocialCheck = { id: string; url: string; checked: string; live: boolean }

export function accountHandle(platform: keyof SocialLinks, url: string) {
  const pattern = {
    github: /^https:\/\/github\.com\/([a-zA-Z0-9][a-zA-Z0-9-]{0,38})$/,
    linkedin: /^https:\/\/www\.linkedin\.com\/in\/([\w-]+)$/,
    x: /^https:\/\/x\.com\/(\w{1,15})$/,
  }[platform]
  return pattern?.exec(url)?.[1].toLowerCase()
}

export const platformOf = (url: string) =>
  (['github', 'linkedin', 'x'] as const).find((platform) => accountHandle(platform, url))

// Editorial attribution and successful account checks are separate requirements.
// A check for another person or a previous handle cannot qualify this profile.
export function liveSocialLinks(p: PublicPerson, date: string): SocialLinks | undefined {
  if (!p.socialLinks || !p.socialChecks?.length) return
  const today = day(date)
  if (today === undefined) return
  const links: SocialLinks = {}
  for (const platform of ['github', 'linkedin', 'x'] as const) {
    const url = p.socialLinks[platform]
    if (!url || !accountHandle(platform, url)) continue
    const result = p.socialChecks.find((c) => c.id === p.id && c.url === url)
    if (!result?.live) continue
    const checked = day(result.checked)
    if (checked !== undefined && checked <= today && today - checked < 30) links[platform] = url
  }
  if (Object.keys(links).length) return links
}

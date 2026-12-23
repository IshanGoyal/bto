import fs from 'node:fs'
import type { Claim, Person, ProfilePhoto, SocialLinks } from '../src/types'

type Platform = keyof SocialLinks
type Source = Pick<Claim, 'kind' | 'title' | 'role' | 'url'> & { source?: string }
type Supplement = Record<string, { name: string; links: { credit: string; url: string }[] }>
const file = 'data/profile-links.json'
const records: Supplement = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}

// Only accept direct account paths. A project, post, or list can belong to
// someone other than the person credited on it.
function account(url: string): [Platform, string] | undefined {
  const linkedin = /^https:\/\/(?:www\.)?linkedin\.com\/in\/([\w-]+)(?:\/en)?\/?$/i.exec(url)
  if (linkedin) return ['linkedin', 'https://www.linkedin.com/in/' + linkedin[1]]
  const x = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/?$/i.exec(url)
  if (
    x &&
    !/^(home|explore|hashtag|i|intent|login|messages|notifications|search|settings|share|signup)$/i.test(
      x[1]
    )
  )
    return ['x', 'https://x.com/' + x[1]]
  const github = /^https:\/\/(?:www\.)?github\.com\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/?$/i.exec(
    url
  )
  if (
    github &&
    !/^(apps|collections|explore|features|issues|login|marketplace|orgs|organizations|pulls|search|settings|sponsors|topics|trending)$/i.test(
      github[1]
    )
  )
    return ['github', 'https://github.com/' + github[1]]
}

export function profileLinks(
  id: string,
  person: Pick<Person, 'name' | 'builder'>,
  sources: Source[],
  photo?: ProfilePhoto,
  index = records
): SocialLinks | undefined {
  const links: SocialLinks = {}
  const conflicts = new Set<Platform>()
  function add(url: string) {
    const match = account(url)
    if (!match) return
    const [platform, href] = match
    const current = links[platform]
    if (current && current.toLowerCase() !== href.toLowerCase()) conflicts.add(platform)
    else links[platform] = href
  }
  const credits = sources.filter(
    (c) =>
      ['Organization', 'Achievement', 'Paper', 'Project'].includes(c.kind) &&
      c.role !== 'Work history' &&
      !/private|arfurgrok|manual correction/i.test(c.source || '')
  )
  for (const c of credits) {
    if (c.kind === 'Organization' || (c.kind === 'Achievement' && c.title === 'Public profile'))
      add(c.url)
  }
  for (const link of person.builder?.links || []) {
    if (
      link.key === 'paradigm' &&
      link.handle &&
      credits.some((c) => c.url === link.url && c.title === link.work + ' · X list')
    )
      add('https://x.com/' + link.handle)
  }
  if (photo) add(photo.src)
  const record = index[id]
  if (record?.name === person.name) {
    for (const { credit, url } of record.links) {
      if (credits.some((c) => c.url === credit)) add(url)
    }
  }
  for (const platform of conflicts) delete links[platform]
  return Object.keys(links).length ? links : undefined
}

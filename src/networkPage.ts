import {
  repositoryTags,
  communityProject,
  fold,
  matches, networkSearchName,
  terms,
  type Group,
  type PublicIndex,
} from './directory'

export const networkTypes = {
  all: 'All',
  communities: 'Communities',
  research: 'Research',
  product: 'Product',
}
export type NetworkType = keyof typeof networkTypes
export type Category = Exclude<NetworkType, 'all'>
export const networkPageSize = 12

export function networkType(params: URLSearchParams): NetworkType {
  const type = params.get('type')
  if (type === 'groups') return 'communities'
  if (type === 'publications') return 'research'
  return type && Object.hasOwn(networkTypes, type) ? (type as NetworkType) : 'all'
}

// A byline is evidence for a person. Only shared work with a team credit
// reaches the product index. Classification never changes the source URL.
export function categoryFor(g: Pick<Group, 'kind' | 'name' | 'url' | 'role'>): Category {
  if (g.kind === 'Directory' || g.kind === 'X list' || communityProject(g.name))
    return 'communities'
  if (
    g.kind === 'Paper' ||
    g.role === 'Named inventor' ||
    /\b(research team|reasoning research|benchmarks?|bench|empirical analysis|evaluation suite)\b/.test(
      fold(g.name)
    )
  )
    return 'research'
  return 'product'
}

export function networkPage(
  index: Pick<PublicIndex, 'networks' | 'repeatIds'>,
  params: URLSearchParams
) {
  const type = networkType(params)
  const repeat = params.get('repeat') === '1'
  const words = terms((params.get('q') || '').trim())
  const counts = { all: 0, communities: 0, research: 0, product: 0 }
  const items = index.networks.flatMap((g) => {
    const category = categoryFor(g)
    if (
      !matches(
        fold([networkSearchName(g), g.kind, networkTypes[category], repositoryTags(g.url)].join(' ')),
        words,
        true
      )
    )
      return []
    const count = repeat ? g.ids.filter((id) => index.repeatIds.has(id)).length : g.ids.length
    if (!count) return []
    counts.all++
    counts[category]++
    if (type !== 'all' && type !== category) return []
    return [{ name: g.name, id: g.id, kind: g.kind, category, count }]
  })
  if (repeat)
    items.sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    )
  const pages = Math.ceil(items.length / networkPageSize)
  const page = Math.max(1, Math.min(pages, Math.floor(Number(params.get('page'))) || 1))
  const start = (page - 1) * networkPageSize
  const rows = items.slice(start, start + networkPageSize)
  return { counts, page, pages, start, rows, total: items.length }
}

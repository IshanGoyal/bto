import { fold, matches, terms, type Group } from './directory'

export const networkTypes = { groups: 'Groups', publications: 'Publications', all: 'All' }
export type NetworkType = keyof typeof networkTypes
export const networkPageSize = 12

export function networkType(params: URLSearchParams): NetworkType {
  const type = params.get('type')
  if (type === 'groups' || type === 'publications' || type === 'all') return type
  // A search from the landing view should still find a paper by title.
  return params.get('q')?.trim() ? 'all' : 'groups'
}

export function networkPage(networks: Group[], params: URLSearchParams) {
  const type = networkType(params)
  const words = terms((params.get('q') || '').trim())
  const hits = networks.filter((g) => matches(fold(g.name + ' ' + g.kind), words, true))
  const publications = hits.filter((g) => g.kind === 'Paper').length
  const counts = { groups: hits.length - publications, publications, all: hits.length }
  const items =
    type === 'all' ? hits : hits.filter((g) => (g.kind === 'Paper') === (type === 'publications'))
  const pages = Math.ceil(items.length / networkPageSize)
  const page = Math.max(1, Math.min(pages, Math.floor(Number(params.get('page'))) || 1))
  const start = (page - 1) * networkPageSize
  const rows = items.slice(start, start + networkPageSize).map((g) => ({
    name: g.name,
    id: g.id,
    kind: g.kind,
    count: g.ids.length,
  }))
  return { counts, page, pages, start, rows, total: items.length }
}

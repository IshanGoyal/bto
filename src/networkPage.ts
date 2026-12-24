import { communityProject, fold, matches, terms, type Group, type PublicIndex } from './directory'

export const networkTypes = {
  all: 'All',
  communities: 'Communities',
  research: 'Research',
  product: 'Product',
  content: 'Content',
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

// Project credits cover both released work and writing about that work.
// Keep the original kind and group key so existing deep links still resolve.
export function categoryFor(g: Pick<Group, 'kind' | 'name' | 'url' | 'role'>): Category {
  if (g.kind === 'Directory' || g.kind === 'X list') return 'communities'
  if (g.kind === 'Paper') return 'research'
  const title = fold(g.name)
  if (communityProject(title)) return 'communities'
  if (g.role === 'Presenter' || g.role === 'Filmmaker') return 'content'
  if (g.role === 'Co-founder' || g.role === 'Maintainer') return 'product'
  if (g.role === 'Named inventor') return 'research'
  if (/youtube\.com\/|youtu\.be\/|\/videos?\/|\/cookbook\//i.test(g.url)) return 'content'
  if (
    /\b(patent|patents)\b|arxiv\.org|doi\.org/.test(g.url) ||
    /\b(bench|research team|reasoning research|empirical analysis|benchmark|benchmarks|evaluation suite|game theory|spurious normativity|labor market impacts|measuring perception|red teaming language models|adversarial examples|multilingual bridges|evaluating|foundation models for science)\b/.test(
      title
    )
  )
    return 'research'
  if (/^(how agent harnesses|adaptive learning speculator|training composer)/.test(title))
    return 'research'
  if (
    /^(a free hands on course|state of open source|from prompt to|how we |demystifying|migrating |equipping agents|effective context|code execution|scaling managed|beyond permission|tips for |tutorial |webinar )/.test(
      title
    )
  )
    return 'content'
  if (
    /github\.com\/|gitlab\.com\/|\/releases?\//.test(g.url) ||
    /^(introducing|launching|welcome|an early preview|a research preview|a closer look at phonon|a local supabase|a payroll tax|applied llms|openai codex|shared account balances|cursor agents can|canary rollouts|direct agents|expanding availability|expanding together|build from anywhere|torchneuron|dharma field|granite docling|phonon tts|operate with confidence|fx margin|payment protocol|ryanhub|alex ios|kevin 32b|try glm|pay for hugging face|a b test models|development environments|improved token efficiency|an early look at|quail speeding|open sourcing|new tools|announcing the release|improved batch|function calling|we re releasing|a new tab model|a visual editor|connected logs|directory snapshots|role based access control|meet the new|cursor on|supabase compute|tokenizers v|postgrest|3d slicer|3dslicer|bugbot|granite switch|hooks for|endpoint candidates|sidecars|gpu memory snapshots|the model context protocol|model release|swe |sora$|universal [12]|genie 2|database build|live share|mercor evaluation infrastructure|demo\b)/.test(
      title
    ) ||
    /\b(now available|out of beta|open source|open sourcing|open weight|release notes|product launch|beta release|general availability|api updates|prototype)\b/.test(
      title
    )
  )
    return 'product'
  if (
    /\/research\/|\/publications?\//.test(g.url) ||
    /^(creating interactive agents|improving language models|from hard refusals|funsearch|gophercite|alpha ?genome|language modelling|decentralized training|multi token residual|understanding agent cooperation|the waymo world model|reinforcement learning from|accelerating the search for|enabling high accuracy protein|fine tuning language models over|quantization aware|cache aware|can coding agents|how agent harnesses)/.test(
      title
    )
  )
    return 'research'
  if (
    /\/(blog|news|index|post|articles?|guides?|tutorials?|talks?|podcasts?|events?)\/|engineering\./i.test(
      g.url
    ) ||
    /^(how |why |what |building |guide |tutorial |mit regressions)|\b(webinar|talk|podcast|interview|tutorial|demo|blog post|explained)\b/.test(
      title
    )
  )
    return 'content'
  return 'product'
}

export function networkPage(
  index: Pick<PublicIndex, 'networks' | 'repeatIds'>,
  params: URLSearchParams
) {
  const type = networkType(params)
  const repeat = params.get('repeat') === '1'
  const words = terms((params.get('q') || '').trim())
  const counts = { all: 0, communities: 0, research: 0, product: 0, content: 0 }
  const items = index.networks.flatMap((g) => {
    const category = categoryFor(g)
    if (!matches(fold([g.name, g.kind, networkTypes[category]].join(' ')), words, true)) return []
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

import { load } from 'cheerio'
import type { Lead, Person } from '../src/types'

export const xFeed = 'https://x.com/ArfurGrok'
export const archive = 'https://wallstreet.natey.sh/'
export const mirror = 'https://offmedian.com/kol/arfurgrok'
export type Move = { name: string; handle?: string; from?: string; to?: string }
export type Post = { id: string; via: string; moves: Move[]; notice?: string; observed?: string }
export type FeedState = {
  posts: Post[]
  reported?: number
  reportedAt?: string
  withdrawn?: { id: string; reply: string; correction: string }[]
  apiCursor?: string
  checked: string
  lastSuccess?: string
  errors?: string[]
  sources?: string[]
}
export const timeOf = (id: string) =>
  new Date(Number(BigInt(id) >> 22n) + 1288834974657).toISOString()
export const postUrl = (id: string) => xFeed + '/status/' + id
const possibleCorrection = 'Possible correction · Check the original post.'
// Keep facts as fields. Don't turn an anonymous post into a company affiliation.
export function parsePost(id: string, body: string, via: string): Post | undefined {
  // Numeric IDs from a malformed payload may already have lost precision.
  if (typeof id !== 'string' || !/^\d{19}$/.test(id) || !body.trim()) return
  const post: Post = { id, via, moves: [] }

  const text = body
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (/\b(?:wrong|retract(?:ion|ed|ing|s)?|correction)\b/i.test(text)) {
    post.notice = possibleCorrection
    return post
  }
  const match = /^(.+?) (?:has|have) (?:left (.+?)(?: and joined (.+?))?|joined (.+?))\.?$/i.exec(
    text
  )
  if (match) {
    const people = match[1]
      .replace(/\(@(\w+),[^)]*\)/g, '(@$1)')
      .replace(/\(@\w+\*\)/g, '')
      .replace(/ ?\((?!@)[^)]*\)/g, '')
      .split(/,\s+(?:and )?| and /)
    for (const part of people) {
      const m = /^([\p{L}\p{M}.’' \-]+?)(?:\s*\(@(\w{1,15})\))?$/u.exec(part.trim())
      if (
        !m ||
        m[1].length > 65 ||
        people.length > 8 ||
        match.slice(2).some((s) => s && (s.length > 78 || s.includes('://')))
      ) {
        post.moves = []
        break
      }
      post.moves.push({ name: m[1].trim(), handle: m[2], from: match[2], to: match[3] || match[4] })
    }
  }
  if (!post.moves.length) post.notice = 'New post · Review the original for names or context.'
  return post
}
function savePost(posts: Map<string, Post>, next: Post) {
  const old = posts.get(next.id)
  // A shortened copy of a correction may only contain the original claim.
  if (old?.notice === possibleCorrection) return
  if (
    !old ||
    next.notice === possibleCorrection ||
    (next.moves.length && (!old.moves.length || next.via === xFeed))
  )
    posts.set(next.id, old?.observed ? { ...next, observed: old.observed } : next)
}
export function parseFeed(html: string, via: string) {
  const posts = new Map<string, Post>()
  const save = (id: string, body: string) => {
    const p = parsePost(id, body, via)
    if (p) savePost(posts, p)
  }
  let reported: number | undefined
  if (via === archive) {
    const raw = /\bconst\s+SNAP\s*=\s*(\[[\s\S]*?\])\s*;/.exec(html)?.[1]
    if (raw)
      for (const item of JSON.parse(raw)) {
        if (
          typeof item?.id === 'string' &&
          item.url === postUrl(item.id) &&
          typeof item.text === 'string'
        )
          save(item.id, item.text)
      }
  } else if (via === mirror) {
    // OffMedian serializes original posts URL-first, and embedded quotes text-first.
    // Decode only the quoted string and never evaluate the surrounding script.
    const saveMirror = (id: string, literal: string) => {
      let body: string
      try {
        body = JSON.parse(literal)
      } catch {
        return
      }
      save(id, body)
    }
    for (const m of html.matchAll(
      /\burl:"https:\/\/x\.com\/ArfurGrok\/status\/(\d{19})"[^{}]{0,350}?\btext:("(?:[^"\\]|\\.)*")/g
    ))
      saveMirror(m[1], m[2])
    for (const m of html.matchAll(
      /\bauthorHandle:"ArfurGrok"[^{}]{0,100}?\btext:("(?:[^"\\]|\\.)*"),url:"https:\/\/x\.com\/ArfurGrok\/status\/(\d{19})"/g
    ))
      saveMirror(m[2], m[1])
  } else if (via === xFeed) {
    // Read only public post cards and their matching metadata. Quoted posts may repeat.
    const $ = load(html)
    reported = Number(html.match(/tweet_counts\\?":\{\\?"tweets\\?":(\d+)/)?.[1]) || undefined
    $('script,style').remove()
    $('article').each((_, el) => {
      const article = $(el).clone()
      article.find('article').remove()
      const url = article.find('a[href^="/ArfurGrok/status/"]').first().attr('href')
      const id = url?.match(/\/status\/(\d{19})(?:[/?#]|$)/)?.[1]
      if (!id) return
      const body =
        article.find('[data-testid=tweetText]').first().text() ||
        article
          .text()
          .match(/(?:👀|✅).+?\b(?:has|have) (?:joined|left) .+?\.(?=\d|Arfur|$)/u)?.[0] ||
        article.text()
      save(id, body)
    })
  }
  if (!posts.size) throw Error('No readable posts')
  return { posts: [...posts.values()], reported }
}
export const mergePosts = (...batches: Post[][]) => {
  const by = new Map<string, Post>()
  for (const p of batches.flat()) savePost(by, p)
  return [...by.values()].sort((a, b) => b.id.localeCompare(a.id))
}

// A mirror or an old cloud snapshot can retain the original after a retraction.
// Keep the correction and its audit trail without reintroducing the claim.
export function indexedPosts(posts: Post[], withdrawn: FeedState['withdrawn']) {
  if (!withdrawn?.length) return posts
  const excluded = new Set(withdrawn.map((p) => p.id))
  return posts.filter((p) => !excluded.has(p.id))
}

// Opt-in official timeline. Advance the cursor only after the entire pagination succeeds.
const author = '2053001548335124480'
export async function timeline(read: (url: string) => Promise<Response>, since?: string) {
  const url = new URL('https://api.x.com/2/users/' + author + '/tweets')
  url.searchParams.set('max_results', '100')
  url.searchParams.set('tweet.fields', 'author_id')
  if (since) url.searchParams.set('since_id', since)
  const posts: Post[] = []
  const tokens = new Set<string>()
  for (let page = 0; page < 32; page++) {
    const r = await read(url.href)
    if (!r.ok) throw Error('X timeline unavailable')
    const result = await r.json()
    if (!result?.meta || result.errors?.length) throw Error('Incomplete X timeline')
    const count = result.meta.result_count
    const data = result.data === undefined && count === 0 ? [] : result.data
    if (!Array.isArray(data) || (count !== undefined && data.length !== count))
      throw Error('Incomplete X timeline')
    for (const tweet of data) {
      if (tweet?.author_id !== author || typeof tweet.text !== 'string')
        throw Error('Unexpected timeline entry')
      const post = parsePost(tweet.id, tweet.text, xFeed)
      if (!post) throw Error('Incomplete X timeline')
      posts.push(post)
    }
    const token = result.meta.next_token
    if (token === undefined) return mergePosts(posts)
    if (typeof token !== 'string' || !token || tokens.has(token))
      throw Error('Incomplete X timeline')
    tokens.add(token)
    url.searchParams.set('pagination_token', token)
  }
  throw Error('Incomplete X timeline')
}
export async function refreshSignals(
  base: FeedState,
  read: (url: string) => Promise<Response>,
  now: string,
  token?: string,
  deadline?: AbortSignal
) {
  let posts = base.posts.map((p) => (p.observed ? p : { ...p, observed: base.checked })),
    apiCursor = base.apiCursor,
    reported = base.reported,
    reportedAt = base.reportedAt ?? (base.reported ? base.checked : undefined)
  const errors: string[] = [],
    sources: string[] = []
  for (const url of [xFeed, archive, mirror]) {
    try {
      const response = await read(url)
      if (!response.ok) throw Error('Public feed unavailable')
      const { posts: next, reported: count } = parseFeed(await response.text(), url)
      posts = mergePosts(
        posts,
        next.map((p) => ({ ...p, observed: now }))
      )
      if (count) {
        reported = count
        reportedAt = now
      }
      sources.push(url)
    } catch {
      errors.push(new URL(url).host)
    }
  }
  if (token) {
    try {
      const next = await timeline(
        (url) =>
          fetch(url, {
            headers: { Authorization: 'Bearer ' + token },
            redirect: 'error',
            signal: deadline
              ? AbortSignal.any([deadline, AbortSignal.timeout(15000)])
              : AbortSignal.timeout(15000),
          }),
        apiCursor
      )
      posts = mergePosts(
        posts,
        next.map((p) => ({ ...p, observed: now }))
      )
      apiCursor = next[0]?.id || apiCursor
      sources.push('https://api.x.com')
    } catch {
      errors.push('api.x.com')
    }
  }
  return {
    posts: indexedPosts(posts, base.withdrawn),
    withdrawn: base.withdrawn,
    reported,
    reportedAt,
    checked: now,
    lastSuccess: sources.length
      ? now
      : (base.lastSuccess ??
        (base.sources?.length || !base.errors?.length ? base.checked : undefined)),
    errors,
    sources,
    apiCursor,
  }
}
export const normalizeName = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
// Reviewed cross-references only. New public names always begin as leads.
// Identity matches do not confirm the reported move.
const known: Record<string,string> = {}
export function signalRecords(feed: FeedState, existing: Person[]) {
  const extra = new Map<string, Person>(),
    leads: Lead[] = []
  const profiles = new Map(existing.map((p) => [p.id, p]))
  for (const post of feed.posts) {
    const url = postUrl(post.id),
      published = timeOf(post.id)
    const common = {
      url,
      published,
      observed: post.observed || feed.checked,
      source: 'ArfurGrok',
      via: post.via,
      post: post.id,
      status: 'open' as const,
    }
    if (post.notice)
      leads.push({
        ...common,
        id: 'x-' + post.id,
        text: post.notice,

        notice: true,
      })
    for (const move of post.moves) {
      const { name, handle, from, to } = move,
        key = normalizeName(name)
      const match = profiles.get(known[name])
      const id = match && normalizeName(match.name) === key ? match.id : 'reported-' + key
      const text =
        name +
        (from ? ' left ' + from : '') +
        (from && to ? ' and' : '') +
        (to ? ' joined ' + to : '') +
        '.'
      leads.push({ ...common, id: 'x-' + post.id + '-' + key, text, person: id, move })
      if (profiles.has(id)) continue
      let p = extra.get(id)
      if (!p) {
        p = {
          id,
          name,
          org: 'ArfurGrok · unverified',
          role: 'Reported move',
          sectors: [],
          kind: 'Contributor',
          shaper: [],
          aliases: [],
          claims: [],
        }
        extra.set(id, p)
      }
      if (handle && !p.aliases.includes(handle)) p.aliases.push(handle)
      p.claims.push({
        kind: 'Report',
        title: 'Unverified report',
        detail: 'ArfurGrok reports that ' + text,
        role: 'Unconfirmed',
        skills: [],
        source: 'ArfurGrok on X',
        date: published.slice(0, 10),
        captured: common.observed.slice(0, 10),
        url,
      })
    }
  }
  return { profiles: [...extra.values()], leads }
}

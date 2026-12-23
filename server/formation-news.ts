import { createHash } from 'node:crypto'
import { load } from 'cheerio'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { dateInLA } from '../src/daily'
import type { Coverage, Observation } from '../src/formation'

export type NewsState = {
  items: Observation[]
  visited: Record<string, string>
  lastSuccess?: string
}
type Feed = { label: string; url: string; prefix: string; articles?: boolean }
type Story = { title: string; url: string; published: string; body: string }
type Read = (url: string) => Promise<Response>

// Only the two WordPress feeds omit article text. Never follow embedded
// links, redirects, alternate hosts, query strings or arbitrary feed paths.
const feeds: Feed[] = [
  {
    label: 'MIT News',
    url: 'https://news.mit.edu/rss/topic/startups',
    prefix: 'https://news.mit.edu/',
  },
  {
    label: 'Cambridge Enterprise',
    url: 'https://www.enterprise.cam.ac.uk/news/feed/',
    prefix: 'https://www.enterprise.cam.ac.uk/news/',
    articles: true,
  },
  {
    label: 'Y Combinator',
    url: 'https://www.ycombinator.com/blog/rss',
    prefix: 'https://www.ycombinator.com/blog/',
  },
  {
    label: 'Seedcamp',
    url: 'https://seedcamp.com/feed/',
    prefix: 'https://seedcamp.com/views/',
    articles: true,
  },
]
function allowed(feed: Feed, url: string) {
  if (!url.startsWith(feed.prefix)) return false
  const path = url.slice(feed.prefix.length)
  return (
    feed.prefix === 'https://news.mit.edu/'
      ? /^20\d{2}\/[a-z0-9][a-z0-9-]{1,190}\/?$/
      : /^[a-z0-9][a-z0-9-]{1,190}\/?$/
  ).test(path)
}
async function readText(read: Read, url: string) {
  const r = await read(url)
  if (!r.ok || r.redirected || (r.url && r.url !== url)) throw Error('Unavailable article')
  return r.text()
}
const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
function plain(html: string, headline?: string) {
  if (!html && !headline) return ''
  const $ = load(html)
  $('script,style,noscript,nav,footer,form,aside,svg').remove()
  if (headline) {
    const heading = clean($('h1').first().text())
    if (heading && heading !== headline) throw Error('Unmatched article')
    const paragraphs = $('p')
      .toArray()
      .map((p) => clean($(p).text()))
      .filter(Boolean)
    if (!paragraphs.length) throw Error('Missing article')
    return paragraphs.join('\n')
  }
  $('p,li,br').after('\n')
  return $('body').text().split('\n').map(clean).filter(Boolean).join('\n')
}

const restricted =
  /\b(?:military|defen[cs]e|warfare|combat|battlefield|drones?|weapons?|missiles?|munitions?|explosives?|nuclear|uranium|satellites?|surveillance|security|cyber\w*|malware|hacking|exploit\w*|bio\w*|pharma\w*|medic\w*|health\w*|disease\w*|therap\w*|pathogen\w*|virus\w*|viral|vaccine\w*|drug\w*|genes?|genetics?|genomic\w*|dna|rna|mrna|protein\w*|clinical|patients?|cancer|diagnos\w*|surg\w*|antibod\w*|bacteri\w*|nihr|ct detectors?)\b/i
const incidental =
  /\b(?:awards?|prizes?|grants?|wins?|winners?|competitions?|round[ -]?ups?|newsletters?|webinars?|events?|summits?|conferences?|fellowships?|finalists?|pitch|demo day|cohort|applications?|advice|anniversary|annual report|year in review|portfolio update|founding engineer|first employee|employee #?\d+)\b/i
const unsafeText = /[<>@\u202a-\u202e\u2066-\u2069]|https?:|www\.|\d{8}/i
const retracted = /\b(?:retract(?:ed|ion)|withdrawn|withdrawal|correction|removed)\b/i
const canonical = (url: string) => url.replace(/\/$/, '')
const financing =
  /\b(?:funding|investment|raises?|raised|series [a-z]|secures?|financing|backs?|backed)\b/i
function candidate(title: string) {
  if (
    title.length < 12 ||
    title.length > 165 ||
    unsafeText.test(title) ||
    retracted.test(title) ||
    restricted.test(title) ||
    incidental.test(title)
  )
    return false
  // Funding alone, including a round with a nostalgic founder anecdote,
  // is not a commercialization or product update.
  return (
    !financing.test(title) ||
    /\b(?:to (?:build|develop|deliver|bring|run|give|launch|put|find|commerciali[sz]e|make|turn)|launches|emerges|unveils)\b/i.test(
      title
    )
  )
}

const parser = new XMLParser({ processEntities: false, parseTagValue: false })
function stories(
  feed: Feed,
  xml: string,
  recent: (date: string, days: number) => boolean,
  previous: Map<string, Observation>
) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true)
    throw Error('Invalid RSS')
  const entries = parser.parse(xml)?.rss?.channel?.item
  if (!entries) throw Error('Missing RSS items')
  const result = new Map<string, Story>()
  const retired = new Set<string>()
  let dated = 0
  for (const row of [entries].flat().slice(0, 60)) {
    if (
      typeof row?.link !== 'string' ||
      !allowed(feed, row.link) ||
      typeof row.title !== 'string' ||
      typeof row.pubDate !== 'string'
    )
      continue
    const time = Date.parse(row.pubDate)
    if (
      !Number.isFinite(time) ||
      (!/\b20\d{2}\b/.test(row.pubDate) && !/^20\d\d-/.test(row.pubDate))
    )
      continue
    dated++
    const published = new Date(time).toISOString()
    const title = clean(plain(row.title))
    const id = canonical(row.link)
    if (!title || !recent(published, previous.has(id) ? 90 : 30)) continue
    // The publisher may withdraw or recategorize an article in place.
    // This is positive evidence of a change. An absent feed entry, broken
    // date, failed request or malformed document cannot retire prior work.
    if (!candidate(title) || restricted.test(row.link)) {
      if (previous.has(id)) retired.add(id)
      result.delete(id)
      continue
    }
    if (retired.has(id) || result.has(id)) continue
    const html = [row.description, row['content:encoded']]
      .filter((t) => typeof t === 'string')
      .join('\n')
    result.set(id, { title, url: row.link, published, body: plain(html) })
  }
  if (!dated) throw Error('No dated articles')
  return {
    rows: [...result.values()].sort((a, b) => b.published.localeCompare(a.published)),
    retired,
  }
}

const word = String.raw`\p{Lu}[\p{L}\p{M}\d-]{1,30}`
const company = `(?<firm>${word}(?: ${word}){0,2})`
const name = String.raw`\p{Lu}[\p{Ll}\p{M}’'-]{1,25}(?: \p{Lu}[\p{L}\p{M}’'-]{1,25}){1,2}`
const title = String.raw`(?: \(C[A-Z]O\))?`
const pair = `(?<one>${name})${title} and (?<two>${name})${title}`
const year = String.raw`(?: in (?<date>(?:[A-Z][a-z]+ )?20\d\d))?`
// Only direct assertions from one sentence. Do not combine unrelated
// names, match a profile by name, or infer roles from a joint affiliation.
const founders = [
  new RegExp(`^${pair} (?:co-?)?founded ${company}${year}(?=[ ,.!]|$)`, 'u'),
  new RegExp(`^${company} was (?:co-?)?founded by ${pair}${year}(?=[ ,.!]|$)`, 'u'),
  new RegExp(`^${company} was (?:co-?)?founded${year} by ${pair}(?=[ ,.!]|$)`, 'u'),
  new RegExp(
    `^${company}[’']s co-?founders are (?:C[A-Z]O )?(?<one>${name})(?:, (?:previously|formerly) [^,.;]{1,180},)? and (?:C[A-Z]O )?(?<two>${name})(?=[ ,.!]|$)`,
    'u'
  ),
]
const institution = String.raw`(?<university>MIT|Cambridge|Oxford|Stanford|(?:University of |Imperial College )${word}(?: ${word})?)`
const spinouts = [
  new RegExp(
    `^(?:New )?${institution} spin[ -]?(?:out|off) ${company} (?:has )?(?:launch(?:es|ed)|emerges from stealth|starts commercial|unveils)\\b`,
    'u'
  ),
  new RegExp(
    `^${company}, (?:a |the )?(?:new )?(?:${institution} spin[ -]?(?:out|off)), (?:has )?(?:launch(?:es|ed)|emerges|unveils|begins)\\b`,
    'u'
  ),
  new RegExp(`^${company} (?:has )?spun out (?:of|from) ${institution}(?=[ ,.!]|$)`, 'u'),
  new RegExp(
    `^${company}, (?:a |the )?new spin[ -]?(?:out|off) from ${institution}(?=[ ,.!]|$)`,
    'u'
  ),
]
const commercial = new RegExp(
  `^${company} (?:has )?launch(?:es|ed) to commerciali[sz]e (?:research|technology) (?:from|developed at) ${institution}(?=[ ,.!]|$)`,
  'u'
)
// For a round announcement require an actual commercial milestone, not
// a plan for how the company might spend the money.
function progress(lines: string[], firm: string) {
  for (const line of lines) {
    const text = line.replace(/^(?:[\w-]+ months? after (?:starting|launching)|Recently), /i, '')
    if (!text.startsWith(firm + ' ')) continue
    const action = text.slice(firm.length + 1)
    if (
      /^(?:went|moved) from (?:a )?(?:proof of concept|prototype) to (?:a )?(?:live|commercial) deployment\b/.test(
        action
      )
    )
      return firm + ' moved from prototype to deployment.'
    if (/^(?:has )?(?:signed|landed|won) (?:its |the )?first paying customer\b/.test(action))
      return firm + ' secured its first paying customer.'
    if (/^(?:has )?(?:begun|started|launched) its first commercial pilot\b/.test(action))
      return firm + ' began its first commercial pilot.'
  }
}
function attribution(story: Story) {
  if (restricted.test(story.body)) return
  // A new press release does not make an old founding a new signal.
  const lines = [story.title, ...story.body.split(/\n+|(?<=[.!?])\s+/)]
    .slice(0, 100)
    .filter(
      (line) =>
        !line.match(/\b(?:19|20)\d{2}\b/g)?.some((year) => year !== story.published.slice(0, 4))
    )
  const named = (firm: string) =>
    (' ' + story.title.replace(/[^\p{L}\d-]/gu, ' ') + ' ').includes(' ' + firm + ' ')
  let launch
  for (const line of lines) {
    const group = spinouts.map((r) => r.exec(line)?.groups).find(Boolean)
    if (group && named(group.firm)) {
      launch = {
        kind: 'spinout' as const,
        company: group.firm,
        detail: `${group.firm} spun out of ${group.university}.`,
      }
      break
    }
    const research = commercial.exec(line)?.groups
    if (research && named(research.firm))
      launch = {
        kind: 'company' as const,
        company: research.firm,
        detail: `${research.firm} launched to commercialize work from ${research.university}.`,
      }
  }
  for (const line of lines) {
    for (const pattern of founders) {
      const g = pattern.exec(line)?.groups
      if (!g || !named(g.firm) || g.one === g.two || [g.one, g.two].includes(g.firm)) continue
      if (launch && launch.company !== g.firm) continue
      if (
        !launch &&
        !/\b(?:launch(?:es|ed)?|debut(?:s|ed)?|introduc(?:es|ed)|announc(?:es|ed)|emerges|unveils|found(?:ed|ers?)|co-?found(?:ed|ers?)|commerciali[zs]\w+|spin[ -]?(?:out|off)|raises?|raised|secures?)\b/i.test(
          story.title
        )
      )
        continue
      if (
        /\b(?:University|College|Professor|Laboratory|Institute|Labs|Team|Enterprise|Ventures|Robotics|Capital|Company)\b/.test(
          g.one + ' ' + g.two
        )
      )
        continue
      const when = g.date ? ' in ' + g.date : ''
      const update = launch?.detail || progress(lines, g.firm)
      if (financing.test(story.title) && !update) continue
      return {
        kind: launch?.kind || (update ? ('adoption' as const) : ('team' as const)),
        company: g.firm,
        people: [{ name: g.one }, { name: g.two }],
        detail: `${update ? update + ' ' : ''}${g.one} and ${g.two} founded ${g.firm}${when}.`,
      }
    }
  }
  return launch
}

const articleId = (url: string) => createHash('sha256').update(url).digest('hex').slice(0, 24)

export async function pollNews(
  previous: NewsState | undefined,
  now: Date,
  read: Read
): Promise<{ state: NewsState; items: Observation[]; coverage: Coverage }> {
  const checked = now.toISOString(),
    today = dateInLA(now)
  const recent = (time: string, days: number) =>
    Date.parse(time) <= +now &&
    Date.parse(today) - Date.parse(dateInLA(new Date(time))) < days * 86400000
  const kept = (previous?.items || []).filter(
    (item) =>
      item.published &&
      recent(item.published, 90) &&
      candidate(item.title) &&
      feeds.some((feed) => allowed(feed, item.source.url))
  )
  const items = new Map(kept.map((item) => [item.key, item]))
  const previousByUrl = new Map(kept.map((item) => [canonical(item.source.url), item]))
  const retired = new Set<string>()
  const visited: Record<string, string> = {}
  const failures: string[] = []
  const updates = await Promise.all(
    feeds.map(async (feed) => {
      try {
        const response = stories(feed, await readText(read, feed.url), recent, previousByUrl)
        for (const id of response.retired) retired.add(id)
        const rows = response.rows
        const queue = rows.filter((row) => {
          const id = articleId(row.url)
          const old = previous?.visited?.[id]
          if (!feed.articles || !old) return true
          const prior = previousByUrl.get(canonical(row.url))
          if (prior && prior.title !== row.title) return true
          visited[id] = old
          return dateInLA(new Date(old)) !== today
        })
        if (!feed.articles) return queue
        queue.sort((a, b) =>
          (visited[articleId(a.url)] || '').localeCompare(visited[articleId(b.url)] || '')
        )
        return await Promise.all(
          queue.slice(0, 2).map(async (row) => {
            try {
              const body = plain(await readText(read, row.url), row.title)
              visited[articleId(row.url)] = checked
              return { ...row, body }
            } catch {
              if (!failures.includes(feed.label)) failures.push(feed.label)
            }
          })
        )
      } catch {
        failures.push(feed.label)
        return []
      }
    })
  )
  for (const id of retired) {
    const item = previousByUrl.get(id)
    if (item) items.delete(item.key)
  }
  updates.forEach((rows, i) => {
    for (const row of rows) {
      if (!row) continue
      const match = attribution(row)
      const prior = previousByUrl.get(canonical(row.url))
      if (prior && items.get(prior.key) === prior) items.delete(prior.key)
      if (!match) continue
      const key = 'news:' + match.company.toLowerCase().replace(/[^\p{L}\d]/gu, '')
      const existing = items.get(key)
      if (existing && (existing.kind === 'spinout' || match.kind !== 'spinout')) continue
      items.set(key, {
        ...match,
        key,
        title: row.title,
        source: { label: feeds[i].label, url: row.url },
        published: row.published,
        observed: prior?.observed || existing?.observed || checked,
      })
    }
  })
  const failed = failures.length > 0
  const lastSuccess = failed ? previous?.lastSuccess : checked
  const state: NewsState = {
    items: [...items.values()].sort((a, b) => b.published!.localeCompare(a.published!)),
    visited,
    lastSuccess,
  }
  const detail = failed
    ? 'Incomplete checks at ' + failures.sort().join(', ') + '. Earlier evidence retained.'
    : 'MIT News, Cambridge Enterprise, Y Combinator and Seedcamp.'
  return {
    state,
    items: state.items,
    coverage: { name: 'University and startup news', checked, lastSuccess, failed, detail },
  }
}

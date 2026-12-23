import { createHash } from 'node:crypto'
import { reportReceipt } from './developments'
import { dateInLA } from '../src/daily'
import type { EvidenceLink, Formation, Observation, Signal, Subject } from '../src/formation'
import type { Person, Saved } from '../src/types'
import { researchState } from './formation-poll'
import { ledgers } from './review-data'
import { publicId, profilePhoto } from './pictures'
import { profileLinks } from './profile-links'
import { postUrl } from './signals'
import type { Store } from './store'
const reviewed = ledgers.formationReviews

const digest = (v: unknown) =>
  createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 32)
const account = (v: string) => v.toLowerCase().replace(/\/$/, '')
const nameKey = (v: string) => v.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
const platforms = ['github', 'linkedin', 'x'] as const
function identityIndex(people: Person[]) {
  const ids = new Map<string, Person>(),
    accounts = new Map<string, Person | null>()
  for (const p of people) {
    if (p.id.startsWith('reported-')) continue
    const key = publicId(p.id)
    ids.set(key, p)
    const links = profileLinks(key, p, p.claims, profilePhoto(key, p.name, p.claims))
    for (const url of Object.values(links || {})) {
      const k = account(url)
      accounts.set(k, accounts.has(k) ? null : p)
    }
  }
  // Never join an external founder by name alone. A conflicting account,
  // including one shared by two directory entries, vetoes the join.
  return (s: Subject) => {
    let p = s.publicId ? ids.get(s.publicId) : undefined
    if (s.publicId && !p) return
    for (const platform of platforms) {
      const url = s[platform]
      if (!url) continue
      const match = accounts.get(account(url))
      if (match === null || (p && match && p !== match)) return
      if (match) p = match
    }
    if (!p || nameKey(p.name) !== nameKey(s.name)) return
    const links = profileLinks(
      publicId(p.id),
      p,
      p.claims,
      profilePhoto(publicId(p.id), p.name, p.claims)
    )
    for (const key of platforms) {
      const url = s[key],
        expected = links?.[key]
      if (url && expected && account(url) !== account(expected)) return
    }
    if (s.publicId && s.github && !links?.github) return
    return p
  }
}
const cache = new WeakMap<Person[], ReturnType<typeof identityIndex>>()
function safe({ url, label }: EvidenceLink) {
  if (!label?.trim() || !URL.canParse(url)) return false
  const u = new URL(url)
  return (
    u.protocol === 'https:' &&
    !u.username &&
    !u.password &&
    !u.port &&
    /\.[a-z]+$/i.test(u.hostname)
  )
}
function calendar(iso: string, now: Date) {
  const t = Date.parse(iso)
  if (!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(iso) || !Number.isFinite(t) || t > +now) return ''
  const date = iso.slice(0, 10)
  if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
    return ''
  return iso.length === 10 ? date : dateInLA(new Date(t))
}

export function formation(store: Store, saved: Saved, now: Date): Formation {
  const research = researchState(store)
  const coverage = [...research.coverage]
  const today = dateInLA(now)
  const recent = (stamp: string, days = 90) => {
    const when = calendar(stamp, now)
    return when && when <= today && Date.parse(today) - Date.parse(when) < days * 86400000
  }
  const who = (p: Person) => ({ id: p.id, name: p.name, watched: !!saved.marks[p.id]?.watch })
  const items: Signal[] = []
  const seen = new Set<string>()
  const manual: Observation[] = store.catalog.monitorFormation ? (reviewed as Observation[]) : []
  const observations = [
    ...manual,
    ...(research.news?.items || []),
    ...(research.yc?.items || []),
    ...(research.github?.items || []),
  ]
  let resolve = cache.get(store.people)
  for (const row of observations) {
    const { key, title, detail, source, kind, company, published, observed } = row
    if (
      !title ||
      !detail ||
      !safe(source) ||
      !recent(observed) ||
      (published !== undefined && !recent(published))
    )
      continue
    if (!resolve) {
      resolve = identityIndex(store.people)
      cache.set(store.people, resolve)
    }
    const people: Signal['people'] = []
    for (const s of row.people || []) {
      const person = resolve(s)
      if (person && !people.some((p) => p.id === person.id)) people.push(who(person))
      else if (!person) {
        const external =
          key.startsWith('yc:') &&
          s.linkedin &&
          /^https:\/\/www\.linkedin\.com\/in\/[a-z0-9_-]{2,100}$/i.test(s.linkedin)
            ? s.linkedin
            : undefined
        people.push({ name: s.name, ...(external ? { external } : {}) })
      }
    }
    if (key.startsWith('github:') && !people[0]?.id) continue
    const url = source.url.replace(/[?#].*/, '').replace(/\/$/, '')
    const ref = (kind === 'hiring' || kind === 'attention' ? kind : 'announcement') + ':' + url
    if (seen.has(key) || seen.has(ref)) continue
    seen.add(key)
    seen.add(ref)
    const related = row.related?.filter(safe)
    const id = digest([
      'formation',
      key,
      kind,
      title,
      detail,
      url,
      published,
      people.map((p) => p.name).sort(),
    ])
    const category = key.startsWith('yc:') && kind === 'company' ? 'listing' : kind
    items.push({
      id,
      title,
      detail,
      source,
      kind: category,
      company,
      published,
      observed,
      people,
      related,
      reviewed: key.startsWith('reviewed:'),
    })
  }

  // Only current public posts from the existing moderation pipeline. Never
  // rebuild dismissed or withdrawn posts from the raw snapshot.
  const feed = store.feed()
  if (feed)
    coverage.push({
      name: 'Departure reports',
      checked: feed.checked,
      lastSuccess: feed.lastSuccess,
      failed: !!feed.errors?.length,
      detail: '@ArfurGrok reports from the last 30 days with no later destination in the feed.',
    })
  const publicPosts = saved.leads
    .filter(
      (l) =>
        l.source === 'ArfurGrok' &&
        l.post &&
        l.url === postUrl(l.post) &&
        l.person &&
        store.ids.has(l.person) &&
        l.move &&
        !l.notice &&
        l.published &&
        recent(l.published, 30) &&
        recent(l.observed)
    )
    .sort(
      (a, b) =>
        Date.parse(b.published!) - Date.parse(a.published!) ||
        Number(!!b.move?.to) - Number(!!a.move?.to)
    )
  const latest = new Set<string>()
  for (const l of publicPosts) {
    const move = l.move!
    const keys = ['profile:' + l.person]
    if (move.handle) keys.push('handle:' + move.handle.toLowerCase())
    if (keys.some((k) => latest.has(k))) continue
    keys.forEach((k) => latest.add(k))
    if (l.status === 'dismissed' || !move.from || move.to) continue
    const person = store.people[store.ids.get(l.person!)!]
    if (nameKey(move.name) !== nameKey(person.name)) continue
    const verified =
      l.status === 'verified' &&
      l.proof &&
      l.date &&
      recent(l.date) &&
      safe({ url: l.proof, label: 'Confirmation' })
    if (l.status === 'verified' && !verified) continue
    // Share a single-post receipt across both Brief sections, even after
    // this report leaves the seven-day Updates window.
    const id = reportReceipt(verified ? 'verified' : 'report', l, [
      {
        leadId: l.id,
        text: l.text,
        url: l.url,
        published: l.published,
        observed: l.observed,
        ...(verified ? { proof: l.proof, date: l.date } : {}),
      },
    ])
    items.push({
      id,
      kind: 'departure',
      unconfirmed: !verified,
      people: [who(person)],
      title: person.name + (verified ? ' left ' : ' reportedly left ') + move.from,
      detail: verified
        ? 'Departure dated ' + l.date + ' in your review. The report names no destination.'
        : 'The report names no destination.',
      source: { label: '@ArfurGrok', url: l.url },
      related: verified ? [{ label: 'Your confirmation source', url: l.proof! }] : undefined,
      published: l.published,
      observed: l.observed,
    })
  }
  const following = (s: Signal) => Number(s.people.some((p) => p.watched))
  const date = (s: Signal) => calendar(s.published || s.observed, now)
  // A recent event with a profile can lead directly to a conversation.
  // Keep the rest chronological. No inferred founder intent or composite score.
  const recentProfile = (s: Signal) =>
    Number(recent(s.published || s.observed, 7) && s.people.some((p) => p.id) && !s.unconfirmed)
  const unnamedListing = (s: Signal) => Number(s.kind === 'listing' && !s.people.length)
  items.sort(
    (a, b) =>
      following(b) - following(a) ||
      recentProfile(b) - recentProfile(a) ||
      unnamedListing(a) - unnamedListing(b) ||
      date(b).localeCompare(date(a)) ||
      Number(!!b.people.length) - Number(!!a.people.length) ||
      a.title.localeCompare(b.title)
  )
  return { items, coverage }
}

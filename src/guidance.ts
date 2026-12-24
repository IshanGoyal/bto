import { searchDirectory, suggestDirectory, type PublicIndex } from './directory'
import type { Facet } from './founders'
import type { Order } from './priority'
import { fold, investorIntent } from './investor'
import { resolveQuery, searchPhrases } from './resolve'

export type Scope = {
  field?: string
  team?: string
  group?: string
  repeat?: boolean
  readiness?: Facet
  order?: Order
}
export type Choice = {
  name: string
  kind: string
  count: number
  params: Record<string, string>
  detail?: string
  photo?: string
  exact?: boolean
}

// Reuse counts while someone types and backspaces. A new snapshot gets
// its own cache. Never treat the roster size as proof of a particular role.
const counts = new WeakMap<PublicIndex, Map<string, number>>()
function count(index: PublicIndex, params: Choice['params'], scope?: Scope) {
  const { q = '', id } = params
  const repeat = scope?.repeat
  const { field, team, group, readiness, order } = { ...scope, ...params }
  if (!scope && params.field) return index.fieldCounts.get(params.field) || 0
  if (!scope && params.group) return index.groups.get(params.group)?.ids.length || 0
  if (id && !field && !team && !group && !readiness && !order && !repeat) return 1
  const key = JSON.stringify([fold(q), id, field, team, group, readiness, order, repeat])
  let cache = counts.get(index)
  if (!cache) counts.set(index, (cache = new Map()))
  const saved = cache.get(key)
  if (saved !== undefined) return saved
  const { rows } = searchDirectory(index, q, field, team, group, readiness, order, false, repeat)
  const n = id ? Number(rows.some(({ p }) => p.id === id)) : rows.length
  if (cache.size >= 256) cache.delete(cache.keys().next().value!)
  cache.set(key, n)
  return n
}

type Intent = NonNullable<ReturnType<typeof investorIntent>>

function related(intent: Intent, team?: string) {
  const org = intent.org || team
  // An unknown modifier may be part of a different company's name
  // (e.g. Square Enix). Never drop it to offer the shorter company's roster.
  if (intent.words.length) return []
  const subject = [org, intent.rest].filter(Boolean).join(' ')
  const options: string[] = []
  if (intent.role && intent.key) {
    if (org) options.push(org + ' ' + intent.role)
    options.push(subject)
  }
  if (org) {
    const roles = [
      'technical staff',
      'project contributors',
      'engineering managers',
      'researchers',
      'engineering leadership',
    ]
    if (intent.role !== 'engineer') roles.unshift('engineers')
    for (const role of roles) options.push(subject + ' ' + role)
    if (intent.role || intent.key) options.push(org)
  }
  return options
}

function choices(index: PublicIndex, raw: string, scope: Scope | undefined, empty: boolean) {
  const literal = fold(raw)
  if (!literal) return []
  const resolved = resolveQuery(index, raw.trim())
  const correction = fold(resolved) !== literal
  const intent = index.exactNames.has(fold(resolved))
    ? undefined
    : investorIntent(resolved, index.firms)
  const typingCompany = intent?.role && !intent.org && /\bat(?: |$)/.test(literal)
  if (typingCompany && /\bat(?: [^ ])?$/.test(literal)) return []
  const limit = empty ? 4 : 5
  const results: Choice[] = []
  const seen = new Set<string>()
  function offer(choice: Omit<Choice, 'count'>, parsed?: Intent) {
    if (results.length >= limit) return
    const { params, name } = choice
    const text = fold(name)
    if (empty && (text === literal || (params.q && fold(params.q) === literal))) return
    if (!params.id && results.some((r) => fold(r.name) === text)) return
    const org = params.team || parsed?.org
    if (org && scope?.team && scope.team !== org) return
    if (intent?.org && org !== intent.org && !params.id) return
    // Collapse aliases of the same role, but retain distinct people sharing a name.
    const key = params.id
      ? 'id:' + params.id
      : parsed?.role || parsed?.key
        ? JSON.stringify([org || scope?.team, parsed.role, parsed.key?.words.source || parsed.rest])
        : text
    if (seen.has(key)) return
    seen.add(key)
    const n = count(index, params, scope)
    if (n) results.push({ ...choice, count: n })
  }
  function query(name: string, kind: string, parsed = investorIntent(name, index.firms)) {
    if (parsed?.org && !parsed.role && !parsed.rest && kind !== 'Related') {
      const org = parsed.org
      return offer(
        { name: org, kind: 'Company', params: scope ? { q: org } : { team: org } },
        parsed
      )
    }
    if (parsed?.key && /^ach(?: payments)?$/i.test(name)) name = 'ACH payments'
    const detail =
      parsed?.role === 'engineer'
        ? 'Engineering credits'
        : parsed?.role === 'researcher'
          ? 'Research credits'
          : undefined
    offer({ name, kind, params: { q: name }, detail }, parsed)
  }

  // When someone specifies a time or location we can't establish, keep
  // that restriction on the results. Offer one explicit way to drop it.
  // Do not assume any unknown word is a location or a separate employer.
  if (empty && intent?.role && intent.words.length && (intent.org || scope?.team)) {
    const modifier = intent.words.join(' ').replace(/^near /, '')
    const time = /^(?:former|formerly|past|previous|current|currently|ex)$/.test(modifier)
    const place = [' in ', ' near '].some((prep) => intent.raw.endsWith(prep + modifier))
    const org = intent.org || scope?.team
    if (
      (time || place) &&
      !index.firms.some((c) => [c.name, ...c.aliases].some((a) => fold(a) === modifier))
    ) {
      const name = org + ' ' + intent.role
      const parsed = investorIntent(name, index.firms)
      if (parsed?.org === org && parsed?.role === intent.role) {
        offer(
          { name, kind: 'Broader', detail: 'Without “' + modifier + '”', params: { q: name } },
          parsed
        )
      }
    }
  }

  // Home can open a field, team or network. In People, a choice changes
  // only the search text (and, for a named profile, the displayed person).
  const specific = intent?.role || intent?.key
  const company = intent?.org && !specific && !intent.rest
  const named = (!empty || correction) && !intent?.role ? suggestDirectory(index, resolved) : []
  function destination(item: (typeof named)[number]) {
    if (scope && item.kind !== 'Person') {
      if (item.kind === 'Company') query(item.name, 'Company')
      else if (item.kind === 'Field' && investorIntent(item.name, index.firms)?.key)
        query(item.name, 'Search')
    } else offer({ ...item, exact: !correction && item.exact })
  }
  for (const item of named) if (item.exact) destination(item)
  if (
    (correction && !results.length && !intent?.words.length) ||
    (!empty && specific && !intent.words.length)
  )
    query(resolved, correction ? 'Correction' : 'Search', intent)
  if (results.some((r) => r.exact && r.kind === 'Person')) return results

  const inferred = new Map<string, Intent>()
  // Fully recognized queries already have a counted destination. Avoid
  // rerunning a broad catalog search for every longer synonym while typing.
  const complete = company || (specific && !intent.words.length)
  if (!complete && (!correction || intent?.words.length) && results.length < limit) {
    for (const phrase of searchPhrases(index, raw)) {
      if (results.length >= limit) break
      const text = fold(phrase)
      if (index.exactNames.has(text)) {
        if (intent?.role) continue
        const matches = named.filter((item) => item.kind === 'Person' && fold(item.name) === text)
        const people = matches.length
          ? matches
          : suggestDirectory(index, phrase).filter((p) => p.kind === 'Person' && p.exact)
        for (const person of people) destination({ ...person, exact: false })
        continue
      }
      const parsed = investorIntent(phrase, index.firms)
      if (!parsed || parsed.words.length || (intent?.role && parsed.role !== intent.role)) continue
      if (typingCompany && !parsed.org) continue
      if (parsed.org && parsed.role && (!scope?.team || parsed.org === scope.team)) {
        inferred.set(parsed.org, parsed)
      }
      query(phrase, 'Search', parsed)
    }
  }
  // If a prefix matches several firms, offer their actual role matches only.
  // Choosing an arbitrary firm's other roles would imply an unsupported match.
  const fallback = inferred.size === 1 ? inferred.values().next().value : intent
  if (fallback && (!results.length || company)) {
    for (const phrase of related(fallback, scope?.team)) {
      query(phrase, 'Related')
      if (results.length >= limit) break
    }
  }
  if (!correction && !company) for (const item of named) if (!item.exact) destination(item)
  return results
}

export function searchChoices(index: PublicIndex, q: string, scope?: Scope): Choice[] {
  return choices(index, q, scope, false)
}

export function alternatives(index: PublicIndex, q: string, scope?: Scope): Choice[] {
  return choices(index, q, scope, true)
}

// Separate from employer-specific alternatives. The search must only broaden
// if the visitor explicitly chooses to drop a typed company, never a filter.
export function acrossCompanies(index: PublicIndex, q: string, scope: Scope = {}): Choice[] {
  if (scope.team) return []
  const resolved = resolveQuery(index, q)
  if (index.exactNames.has(fold(resolved))) return []
  const intent = investorIntent(resolved, index.firms)
  if (!intent?.org || !intent.role || intent.words.length || intent.literal) return []
  const query = [intent.rest, intent.role].filter(Boolean).join(' ')
  const parsed = investorIntent(query, index.firms)
  if (parsed?.org || parsed?.role !== intent.role || parsed.key !== intent.key) return []
  const params = { q: query }
  const n = count(index, params, scope)
  return n ? [{ name: query, count: n, params, kind: 'Search', detail: 'Across companies' }] : []
}

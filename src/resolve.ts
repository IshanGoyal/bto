import type { PublicIndex } from './directory'
import { fold, roleTerms, topicTerms } from './investor'

type Term = { text: string; words: string[] }
type Row = PublicIndex['rows'][number]

function vocabulary(index: PublicIndex) {
  const terms: Term[] = []
  const known = new Set<string>()
  const phrases = new Set<string>()
  for (const text of [
    ...index.firms.flatMap((c) => [c.name, ...c.aliases]),
    ...roleTerms(),
    ...topicTerms(),
  ]) {
    const key = fold(text)
    if (!key || phrases.has(key)) continue
    phrases.add(key)
    const words = key.split(' ')
    for (const w of words) known.add(w)
    terms.push({ text, words })
  }
  // Prefer specific phrases over individual words, and plural searches for a list of people.
  terms.sort(
    (a, b) =>
      b.words.length - a.words.length || Number(b.text.endsWith('s')) - Number(a.text.endsWith('s'))
  )
  const names = new Map<string, Row[]>()
  for (const row of index.rows) {
    const initial = row.name[0]
    const group = names.get(initial)
    if (group) group.push(row)
    else names.set(initial, [row])
  }
  return { terms, known, phrases, names, literals: new Map<string, boolean>() }
}
type Lexicon = ReturnType<typeof vocabulary>
const dictionaries = new WeakMap<PublicIndex, Lexicon>()
function dictionary(index: PublicIndex) {
  let d = dictionaries.get(index)
  if (!d) {
    d = vocabulary(index)
    dictionaries.set(index, d)
  }
  return d
}

// These valid search terms sit one edit from a different role, market or firm.
// A new workspace may have no literal evidence for them yet.
const literalTerms = new Set([
  'fund',
  'funds',
  'funder',
  'funders',
  'cofunder',
  'cofunders',
  'developed',
  'designed',
  'maintained',
  'engines',
  'researches',
  'baking',
  'carts',
  'checks',
  'model',
  'modes',
  'strips',
  'striped',
  'strike',
  'strive',
  'strife',
])

// One edit, including a keyboard transposition. A change of initial alone
// is weak evidence (Visa / Lisa, dunning / Gunning), as are short acronyms.
function typo(a: string, b: string) {
  if (a === b || a.length < 3 || Math.abs(a.length - b.length) > 1 || literalTerms.has(a))
    return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (
    a.length === b.length &&
    a[i] === b[i + 1] &&
    a[i + 1] === b[i] &&
    a.slice(i + 2) === b.slice(i + 2)
  )
    return true
  if (!i || a.length < 4 || b.length < 5) return false
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
  return a.length < b.length ? a.slice(i) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i)
}

function nameMatches(d: Lexicon, words: string[], completing: boolean) {
  const hits: Row[] = []
  if (words.length < 2 || words.every((w) => d.known.has(w))) return hits
  for (const row of d.names.get(words[0][0]) || []) {
    if (words.length > row.names.length || (!completing && words.length !== row.names.length))
      continue
    let edits = 0,
      anchor = false
    const match = words.every((word, i) => {
      const part = row.names[i]
      if (part === word) {
        if (word.length >= 3) anchor = true
        return true
      }
      if (i === words.length - 1 && part.startsWith(word)) {
        if (word.length >= 3) anchor = true
        return completing
      }
      if (d.known.has(word) || ++edits > 1) return false
      return typo(word, part) || (completing && i === words.length - 1 && prefix(word, part))
    })
    if (match && (edits === 0 || anchor)) hits.push(row)
    if (!completing && hits.length > 1) break
  }
  return hits
}

// Consult the existing folded text only for likely corrections. Cache the
// answer on this snapshot, without building a second index of credit text.
function literalWord(index: PublicIndex, d: Lexicon, word: string) {
  const cached = d.literals.get(word)
  if (cached !== undefined) return cached
  const token = ' ' + word + ' '
  const found = index.rows.some(
    ({ body }) => body.includes(token) || body.startsWith(word + ' ') || body.endsWith(' ' + word)
  )
  if (d.literals.size >= 256) d.literals.clear()
  d.literals.set(word, found)
  return found
}

function corrected(index: PublicIndex, d: Lexicon, words: string[]) {
  const titles: string[] = []
  let edits = 0
  for (let i = 0; i < words.length;) {
    let choice: Term | undefined
    let best = Infinity,
      span = 0
    for (const term of d.terms) {
      if (term.words.length < span) break
      if (term.words.length > words.length - i) continue
      let changed = 0
      if (
        !term.words.every((part, k) => {
          const word = words[i + k]
          if (word === part) return true
          if (word.length < 4 || d.known.has(word) || part.startsWith(word) || !typo(word, part))
            return false
          changed++
          return true
        })
      )
        continue
      if (!changed) {
        choice = term
        best = 0
        break
      }
      if (changed < best) {
        choice = term
        best = changed
        span = term.words.length
      } else if (changed === best) choice = undefined
    }
    if (choice && best) {
      // Respect existing searchable terms even when a company spelling is close.
      const literal = choice.words.some((part, k) => {
        const word = words[i + k]
        return word !== part && literalWord(index, d, word)
      })
      if (literal) choice = undefined
    }
    if (choice) {
      titles.push(choice.text)
      i += choice.words.length
      edits += best
    } else titles.push(words[i++])
  }
  return { titles, edits }
}

export function resolveQuery(index: PublicIndex, raw: string): string {
  if (raw.length > 300) return raw
  const q = fold(raw)
  if (!q) return raw
  const words = q.split(' ')
  if (words.length > 12) return raw
  const d = dictionary(index)
  if (d.phrases.has(q)) return raw
  const people = nameMatches(d, words, false)
  if (people.length) {
    if (people.length !== 1 || people[0].name === q || literalWord(index, d, q)) return raw
    return people[0].p.name
  }
  const { titles, edits } = corrected(index, d, words)
  if (!edits || edits > 2) return raw
  const display = titles.join(' ').split(' ')
  if (display.length !== words.length) return titles.join(' ')
  // Keep the user's exact phrasing, punctuation, and casing for all other words.
  let position = 0
  return raw.replace(/[\p{L}\p{N}\p{M}+#]+/gu, (original) => {
    const i = position++
    if (display[i] === words[i] || !display[i]) return original
    return display[i]
  })
}

function prefix(word: string, full: string) {
  if (full.startsWith(word)) return true
  if (word.length < 4 || full.length <= word.length) return false
  return [word.length, word.length + 1, word.length - 1].some((n) => typo(word, full.slice(0, n)))
}

export function searchPhrases(index: PublicIndex, raw: string): string[] {
  if (raw.length > 300) return []
  const q = fold(raw)
  if (q.length < 2) return []
  const d = dictionary(index)
  const resolved = resolveQuery(index, raw)
  const words = fold(resolved).split(' ')
  if (words.length > 12) return []
  const options = new Map<string, string>()
  const add = (title: string) => {
    const key = fold(title)
    if (key !== q && !options.has(key)) options.set(key, title)
  }
  const last = words.at(-1)!
  if (d.phrases.has(last)) add(resolved)
  if (last.length >= 2) {
    for (let start = Math.max(0, words.length - 5); start < words.length; start++) {
      const head = words.slice(0, start)
      const tail = words.slice(start)
      const matches = d.terms.filter(
        (t) =>
          t.words.length >= tail.length &&
          tail.slice(0, -1).every((w, i) => w === t.words[i]) &&
          (d.phrases.has(last)
            ? t.words[tail.length - 1] === last
            : prefix(last, t.words[tail.length - 1]))
      )
      if (!matches.length) continue
      let title = corrected(index, d, head).titles
      // Both the firm and the role can be incomplete, e.g. “Anthr eng”.
      const fragment = head.join(' ')
      if (fragment.length >= 3 && !d.phrases.has(fragment) && !d.known.has(fragment)) {
        const firms = index.firms.filter((c) =>
          [c.name, ...c.aliases].some((name) => fold(name).startsWith(fragment))
        )
        if (firms.length === 1) title = [firms[0].name]
      }
      for (const item of matches.sort((a, b) => a.words.length - b.words.length))
        add([...title, item.text].join(' '))
    }
  }
  add(resolved)
  const names = nameMatches(d, words, true)
  for (const row of names) if (row.name.startsWith(q) || names.length === 1) add(row.p.name)
  return [...options.values()].slice(0, 8)
}

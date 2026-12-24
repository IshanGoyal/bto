import { fold, workKey, type PublicIndex, type PublicPerson } from './directory'

type Feature = { key: string; label: string; weight: number }
type Matches = Map<string, PublicPerson[]>
const cache = new WeakMap<PublicIndex, Matches>()
const stop = new Set(
  'all and are for the with you your how have more than need can from into through towards toward this that their under between across about over beyond without via its using based self aware leveraging new our what why when where which does will one two'.split(
    ' '
  )
)
const broad = new Set(
  'study learning model models system systems approach method methods framework analysis data design performance development paper project public research team release technical report review application applications case novel work training efficient robust scalable higher general language large small improving understanding enabling building multi deep evaluation testing impact effects enhanced optimization'.split(
    ' '
  )
)

// Only the public work, skills and affiliations on a profile contribute.
// Names, popularity and founder scores have no role in similarity.
function features(p: PublicPerson, index: PublicIndex) {
  const features = new Map<string, Feature>()
  function add(key: string, label: string, weight: number) {
    if (label && !features.has(key)) features.set(key, { key, label, weight })
  }
  function terms(text: string) {
    const words = fold(text).split(' ')
    for (let i = 0; i < words.length; i++) {
      const word = words[i]
      if (stop.has(word) || !/[a-z]/.test(word)) continue
      if (word.length >= 5 && !broad.has(word)) add('term:' + word, word, 1)
      const previous = words[i - 1]
      if (
        !previous ||
        previous.length < 3 ||
        word.length < 3 ||
        stop.has(previous) ||
        !/[a-z]/.test(previous) ||
        (broad.has(previous) && broad.has(word))
      )
        continue
      const phrase = previous + ' ' + word
      add('phrase:' + phrase, phrase, 6)
    }
  }
  for (const c of p.credits) {
    if (c.result) {
      const { event, team } = c.result
      if (c.year) add('edition:' + event + c.year, event + ' ' + c.year, 12)
      if (team) add('team:' + event + team, event + ' · ' + team, 9)
      add('event:' + event, c.title, 4)
    }
    if (c.kind !== 'Project' && c.kind !== 'Paper') continue
    if (c.url && c.title) add('work:' + workKey(c), c.title, 60)
    if (c.specialty) add('topic:' + fold(c.specialty), c.specialty, 10)
    for (const topic of c.topics || []) add('topic:' + fold(topic), topic, 10)
    terms(c.title.replace(/ · US \d+$/i, ''))
  }
  const events = new Set(['Olympiad', ...p.credits.map((c) => c.result?.event)])
  for (const t of p.tags) {
    if (events.has(t)) continue
    add('topic:' + fold(t), t, 10)
    terms(t)
  }
  for (const org of new Set([...p.teams, p.org])) {
    if (org) add('org:' + fold(org), org, 3)
  }
  for (const f of p.fields) add('field:' + f, index.sectors.get(f) || f, 2)
  return features.values()
}

function postings(index: PublicIndex) {
  const saved = cache.get(index)
  if (saved) return saved
  const matches: Matches = new Map()
  for (const p of index.byId.values()) {
    for (const { key } of features(p, index)) {
      const list = matches.get(key)
      if (list) list.push(p)
      else matches.set(key, [p])
    }
  }
  cache.set(index, matches)
  return matches
}

export function similarPeople(index: PublicIndex, person: PublicPerson) {
  const matches = postings(index)
  const candidates = new Map<
    PublicPerson,
    { score: number; reason: string; best: number; terms: string[] }
  >()
  for (const { key, label, weight } of features(person, index)) {
    const list = matches.get(key)
    if (!list || list.length < 2) continue
    const points = weight * (1 + Math.log(1 + 100 / list.length) / 3)
    for (const other of list) {
      if (other.id === person.id) continue
      const row = candidates.get(other) || { score: 0, reason: '', best: 0, terms: [] }
      if (key.startsWith('term:')) {
        row.terms.push(label)
      } else if (points > row.best) {
        row.reason = label
        row.best = points
      }
      row.score += points
      candidates.set(other, row)
    }
  }
  return Array.from(candidates, ([p, row]) => {
    const { terms, score } = row
    const reason = row.best < 6 && terms.length >= 2 ? terms.slice(0, 2).join(' · ') : row.reason
    return { p, reason, score }
  })
    .filter((r) => r.reason)
    .sort(
      (a, b) =>
        b.score - a.score || a.p.name.localeCompare(b.p.name) || a.p.id.localeCompare(b.p.id)
    )
    .slice(0, 5)
}

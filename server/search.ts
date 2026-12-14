import { olympiadIntent, qualifies } from '../src/olympiads'
import { norm, type Store } from './store'
import type { Filters, Hit, Row } from '../src/types'
const filler = new Set(
  'show me find search demonstrate demonstrated person people individual individuals professional professionals candidates top best highly strong who whose have has is good at from for in the of on by and to with a an work worked working that talent hired hire across how know knows using can i give list all my interested contributed experience programming program projects repositories code coding published specific important their really great relevant background some any former subsequently write built build conference companies firms programmers building skills skill'.split(
    ' '
  )
)
const concepts: Record<string, string[]> = {
  competitivecoding: ['competitive programming', 'competitive programmer', 'ioi'],
  rl: ['reinforcement learning', 'rlhf'],
  evals: ['evaluation', 'benchmark'],
  eval: ['evaluation', 'benchmark'],
  evaluations: ['evaluation', 'benchmark'],
  ai: ['artificial intelligence', 'machine learning', 'ai'],
  llm: ['language models', 'language model', 'llm'],
  llms: ['language models', 'llm'],
  ml: ['machine learning', 'deep learning'],
  robotics: ['robotics', 'robot manipulation', 'robot learning'],
  engineers: ['engineer', 'maintainer', 'developer', 'compiler'],
  researchers: ['researcher', 'author', 'research'],
  founders: ['founder', 'co founder'],
  opensource: ['open source', 'maintainer'],
  crypto: ['blockchain', 'crypto'],
  fintech: ['financial technology', 'fintech'],
  math: ['mathematics', 'math'],
  rust: ['rust', 'rustc'],
  olympiads: ['olympiad', 'ioi'],
}
const required = new Set([
  'competitivecoding',
  'rust',
  'python',
  'c++',
  'javascript',
  'olympiad',
  'olympiads',
  'ioi',
  'poker',
  'typescript',
  'rlhf',
  'rustc',
  'evals',
  'evaluation',
  'evaluations',
  'mercor',
  'anthropic',
  'openai',
  'tokio',
  'nvidia',
  'google',
  'stanford',
  'github',
  'reinforcement',
  'distributed',
  'competitive',
  'mit',
  'harvard',
  'berkeley',
])
function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 10
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 0; i < a.length; i++) {
    const row = [i + 1]
    for (let j = 0; j < b.length; j++)
      row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + Number(a[i] !== b[j])))
    prev = row
  }
  return prev[b.length]
}
export async function search(
  store: Store,
  params: Partial<Filters> & { offset?: number; limit?: number; ids?: string[] }
): Promise<Hit> {
  const now = performance.now(),
    sector = params.sector || '',
    q = norm((params.q || '').slice(0, 300)),
    start = Number(params.offset) || 0
  const limit = Math.max(1, Math.min(250, Number(params.limit) || 80))
  const fromArfur = /\barfur ?grok\b/.test(q)
  const feedPeople = new Map<string, string>()
  if (fromArfur) {
    const words = q
      .replace(
        /\barfur ?grok\b|\b(posts?|reported|mentioned|moves?|tweets?|about|tracking|signals?|by|who|has|on|everyone|people)\b/g,
        ' '
      )
      .split(/ +/)
      .filter(Boolean)
    for (const l of store.signals)
      if (
        l.person &&
        l.move &&
        !feedPeople.has(l.person) &&
        words.every((w) => norm(l.text + ' ' + (l.move?.handle || '')).includes(w))
      )
        feedPeople.set(l.person, 'Unverified · ' + l.text)
  }
  const program =
    /\bparadigm\b/.test(q) && /\b(fellows?|fellowship|participants?|list|cohort|2026)\b/.test(q)
  const fullList = /\blist\b/.test(q)
  const year = q.match(/\b20\d\d\b/)?.[0]
  const builderKey = program
    ? 'paradigm'
    : /\bjmail\b/.test(q)
      ? 'jmail'
      : /\bmacro ?grants\b/.test(q)
        ? 'macro'
        : undefined
  const intent = store.companies.intent(fromArfur ? '' : q)
  const groups = intent.names.map((name) => store.companies.groups.get(name)!)
  const org = params.org ? store.companies.matches(params.org) : undefined
  const orgFilter = params.org && norm(params.org)
  const scoped = groups.length
    ? intent.rest.replace(
        /\b(or|team|staff|employees|employee|alumni|company|members|member)\b/g,
        ' '
      )
    : q
  let rawQuery = (
    fromArfur
      ? ''
      : program
        ? scoped.replace(
            /\b(paradigm|fellows?|fellowship|participants?|cohort|list|members?|everyone|2026|x|twitter|self reported)\b/g,
            ' '
          )
        : builderKey
          ? scoped.replace(
              /\b(jmail|macro ?grants|contributors?|board|members?|team|everyone|behind|foundation|review)\b/g,
              ' '
            )
          : scoped
  )
    .replace(/open source/g, 'opensource')
    .replace(/competitive (?:programming|programmers?)\b/g, 'competitivecoding')
    .replace(/machine learning/g, 'ml')
    .replace(/reinforcement learning/g, 'rl')
    .replace(/artificial intelligence/g, 'ai')
  const relation =
    /(?:alongside|collaborated with|co authors? of|coauthors? of|collaborators of|team of|worked with) (.+)$/.exec(
      q
    )
  const linked = new Map<number, string>()
  if (relation) {
    const index = store.names.findIndex((n) => n === relation[1] || relation[1].startsWith(n + ' '))
    if (index >= 0) {
      const root = store.rows[index]
      for (const b of store.profile(root.id).branches)
        for (const other of b.people)
          linked.set(store.ids.get(other.id)!, b.title + ' · ' + root.name)
      rawQuery = rawQuery.split(relation[0])[0]
    }
  }
  const competition = olympiadIntent(rawQuery)
  const normalized = competition?.rest ?? rawQuery
  const award = (i: number) =>
    competition &&
    store.people[i].claims.find(
      (c) => c.kind === 'Achievement' && c.result && qualifies(c.result, c.date, competition.filter)
    )
  const terms = [...new Set(normalized.split(' ').filter((x) => x && !filler.has(x)))].slice(0, 14)
  const exact = terms.map((t) => concepts[t] || [t])
  const hard = terms.map((t, i) => (required.has(t) || t === 'rl' ? i : -1)).filter((i) => i >= 0)
  const ids = params.ids ? new Set(params.ids) : null
  const allowed = (i: number) => {
    const r = store.rows[i]
    return (
      (!competition || award(i)) &&
      (!fromArfur || feedPeople.has(r.id)) &&
      (!builderKey ||
        r.builder?.links.some(
          (l) =>
            l.key === builderKey &&
            (!program ||
              ((!year || l.work.includes(year)) &&
                (fullList || (!!l.confirmation && (!year || !l.yearUnspecified)))))
        )) &&
      (!relation || linked.has(i)) &&
      (!ids || ids.has(r.id)) &&
      (!sector || r.sectors.includes(sector)) &&
      (!params.only || (sector ? r.shaper.includes(sector) : r.shaper.length > 0)) &&
      (!params.outside || !(sector ? r.shaper.includes(sector) : r.shaper.length)) &&
      (!params.kind || r.kind === params.kind) &&
      (!orgFilter ||
        (org
          ? org.has(r.id)
          : norm(r.org) === orgFilter ||
            r.builder?.orgAliases?.some((alias) => norm(alias) === orgFilter))) &&
      (!groups.length ||
        (intent.all
          ? groups.every((group) => group.has(r.id))
          : groups.some((group) => group.has(r.id)))) &&
      (!params.skill || r.skills.includes(params.skill))
    )
  }
  const fts = new Map<number, number>()
  if (terms.length) {
    const expr = [...new Set(exact.flat())].map((t) => '"' + t + '"*').join(' OR ')
    const hits = store.db
      .prepare('SELECT rowid FROM lookup WHERE lookup MATCH ? ORDER BY rank')
      .all(expr) as { rowid: number }[]
    hits.forEach((h, i) => fts.set(h.rowid - 1, 1 / (1 + i / 100)))
  }
  const vectors = store.vectors
  const near = terms.length
    ? await vectors.query(terms.map((t, i) => (concepts[t] ? exact[i][0] : t)).join(' '))
    : new Map<number, number>()
  const candidates = terms.length ? new Set([...fts.keys(), ...near.keys()]) : null
  const results: { i: number; score: number; match?: string }[] = []
  const test = (i: number) => {
    if (!allowed(i)) return
    const r = store.rows[i]
    const leader = sector ? r.shaper.includes(sector) : r.shaper.length > 0
    if (!terms.length) {
      const member = groups.map((group) => group.get(r.id)).find(Boolean) || org?.get(r.id)
      const weight = member
        ? (member.connection === 'Team' ? 4 : member.connection === 'Directory' ? -2 : 0) +
          Math.min(member.sources, 6)
        : 0
      const link = r.builder?.links.find((l) => l.key === builderKey)
      results.push({
        i,
        score:
          (competition && !r.id.startsWith('olympiad-') ? 10 : 0) +
          +leader * 2 +
          weight +
          (link?.confirmation ? 1 : 0),
        match:
          feedPeople.get(r.id) ||
          (program ? link?.role : link?.detail) ||
          linked.get(i) ||
          award(i)?.detail ||
          member?.evidence.detail,
      })
      return
    }
    const text = store.docs[i],
      tokenText = ' ' + text + ' '
    const matched = exact.map((alts) =>
      alts.find(
        (t) => tokenText.includes(' ' + t + ' ') || (t.length >= 4 && tokenText.includes(' ' + t))
      )
    )
    if (
      hard.some((k) => !matched[k]) ||
      (q.includes('ai data') && !tokenText.includes(' ai data '))
    )
      return
    const n = matched.filter(Boolean).length,
      sim = near.get(i) || 0
    if ((!n && sim < 0.48) || (n < Math.ceil(terms.length * 0.6) && sim < 0.45)) return
    let score = (n / terms.length) * 7 + sim * 3 + (fts.get(i) || 0) + Number(leader) * 0.18
    // Distinguish a repeated IOI record with professional work from text-only mentions.
    if (terms.includes('competitivecoding') && !r.id.startsWith('olympiad-')) {
      const wins = store.people[i].claims.filter(
        (c) => c.result?.event === 'IOI' && c.result.medal === 'Gold'
      )
      if (wins.length) score += 3 + Math.min(wins.length, 3) * 2
    }
    if (store.names[i] === q) score += 22
    else if (store.names[i].includes(q)) score += 11
    if (norm(r.org) === q || r.builder?.orgAliases?.some((alias) => norm(alias) === q)) score += 30
    const found =
      store.people[i].claims.find(
        (c) =>
          hard.length > 0 &&
          hard.every((k) =>
            norm(c.title + ' ' + c.detail + ' ' + c.skills.join(' ')).includes(matched[k]!)
          )
      ) ||
      store.people[i].claims.find((c) =>
        matched.some(
          (m) => m && norm(c.title + ' ' + c.detail + ' ' + c.skills.join(' ')).includes(m)
        )
      )
    results.push({
      i,
      score,
      match:
        linked.get(i) ||
        award(i)?.detail ||
        found?.detail ||
        (n ? r.reason : 'Related work · ' + r.reason),
    })
  }
  if (candidates) for (const i of candidates) test(i)
  else for (let i = 0; i < store.rows.length; i++) test(i)
  let suggestion: string | undefined
  if (
    q.length >= 4 &&
    !relation &&
    terms.length <= 4 &&
    terms.length > 0 &&
    !hard.length &&
    !results.some((r) => r.score >= 18)
  ) {
    const wanted = terms.join(' '),
      threshold = wanted.length > 6 ? 2 : 1
    let best = threshold + 1
    const scored = new Map(results.map((r) => [r.i, r]))
    for (let i = 0; i < store.rows.length; i++) {
      const n = store.names[i]
      if ((terms.length > 1 && Math.abs(n.length - wanted.length) > threshold) || !allowed(i))
        continue
      const parts = terms.length === 1 ? n.split(' ') : [n]
      let d = threshold + 1
      for (const part of parts)
        if (Math.abs(part.length - wanted.length) <= threshold)
          d = Math.min(d, distance(part, wanted))
      if (d <= threshold) {
        const match = 'Similar name · ' + store.rows[i].name
        const score = 17 - d
        const item = scored.get(i)
        if (item) {
          if (score > item.score) {
            item.score = score
            if (d) item.match = match
          }
        } else results.push({ i, score, match: d ? match : store.rows[i].reason })
        if (d < best) {
          best = d
          suggestion = d ? store.rows[i].name : undefined
        }
      }
    }
  }
  const key = ({ i }: { i: number }) => store.rows[i]
  results.sort((a, b) =>
    params.sort === 'Name'
      ? key(a).name.localeCompare(key(b).name)
      : params.sort === 'Organization'
        ? key(a).org.localeCompare(key(b).org)
        : params.sort === 'Evidence'
          ? key(b).count - key(a).count
          : params.sort === 'Newest'
            ? key(b).latest.localeCompare(key(a).latest)
            : b.score - a.score
  )
  if (params.group && params.group !== 'None') {
    const field = (r: Row) =>
      params.group === 'Role' ? r.role : params.group === 'Organization' ? r.org : r.kind
    results.sort((a, b) => field(key(a)).localeCompare(field(key(b))))
  }
  const rows: Row[] = results
    .slice(start, start + limit)
    .map(({ i, match }) => ({ ...store.rows[i], match }))
  return {
    rows,
    total: results.length,
    terms: fromArfur
      ? ['ArfurGrok · reported']
      : builderKey
        ? [
            program
              ? fullList
                ? 'Paradigm · X list'
                : 'Paradigm · self-reported'
              : builderKey === 'jmail'
                ? 'Jmail'
                : 'Macrogrants',
            ...terms,
          ]
        : relation
          ? [...terms, 'With ' + relation[1]]
          : [...intent.names, ...terms],
    suggestion,
    ms: Math.round((performance.now() - now) * 10) / 10,
    semantic: vectors.enabled,
  }
}

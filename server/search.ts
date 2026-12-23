import { olympiadIntent, qualifies } from '../src/olympiads'
import {
  indexDirectory,
  searchDirectory,
  type PublicCredit,
  type PublicIndex,
} from '../src/directory'
import { investorIntent } from '../src/investor'
import { resolveQuery } from '../src/resolve'
import { alternatives, searchChoices, type Choice } from '../src/guidance'
import { directory } from './directory'
import { publicId } from './pictures'
import { norm, type Store } from './store'
import {
  roleLabel,
  sourcedTitle,
  type Filters,
  type Hit,
  type Row,
  type Person,
} from '../src/types'

// Store.rebuild replaces people after applying edits, merges and protected identities.
// Index that snapshot once and let it expire with the workspace that owns it.
const directories = new WeakMap<Person[], { index: PublicIndex; positions: Map<string, number> }>()
function searchIndex({ people, catalog }: Store, include?: (i: number) => boolean) {
  let cached = directories.get(people)
  if (!cached) {
    cached = {
      index: indexDirectory(directory({ ...catalog, people, identities: undefined })),
      positions: new Map(people.map((p, i) => [publicId(p.id), i])),
    }
    directories.set(people, cached)
  }
  if (!include) return cached
  // The public matcher can start with either rows or byCompany. Restrict
  // both before resolving names or counting options. Never mutate the cache.
  const { index, positions } = cached
  const visible = (row: PublicIndex['rows'][number]) => include(positions.get(row.p.id)!)
  const rows = index.rows.filter(visible)
  const exactNames = new Set(rows.map((row) => row.name))
  const byCompany = new Map([...index.byCompany].map(([k, list]) => [k, list.filter(visible)]))
  return { index: { ...index, rows, exactNames, byCompany }, positions }
}

// Guidance has already counted evidence on the scoped index. Only exact
// people and rosters can include additional private rows. Recount those
// directly, without recursively searching suggestions or querying vectors.
function optionsFor(
  choices: Choice[],
  store: Store,
  inScope: (i: number) => boolean,
  team?: string
) {
  const options = new Map<string, number>()
  for (const choice of choices) {
    const text = choice.params.q
    if (!text || options.has(text)) continue
    const q = norm(text)
    const roster = store.companies.matches(q)
    let count = choice.count
    if (q.includes(' ') && store.names.includes(q)) {
      count = store.names.filter((name, i) => name === q && inScope(i)).length
    } else if (roster) {
      count = [...roster.keys()].filter((id) => inScope(store.ids.get(id)!)).length
    } else if (!investorIntent(q, store.catalog.companies || [], team)) {
      // A free-text result may depend on the private semantic index.
      continue
    }
    if (count) options.set(text, count)
  }
  return [...options].map(([q, count]) => ({ q, count }))
}

function matchingCredit(p: Person, work: PublicCredit) {
  const proof = work.roleProof
  if (proof) {
    const org = work.kind === 'Organization' ? work.title : work.org
    const status = org && p.meetings?.[org]?.status
    const past =
      status === 'Past' ||
      (org && p.org === org + ' · past') ||
      (work.kind === 'Organization' && /^(?:past|earlier|former)\b/i.test(work.role))
    const qualifier = past
      ? 'Past affiliation'
      : status === 'Dated' || status === 'Legacy'
        ? roleLabel[status]
        : undefined
    const source = proof.year ? proof.year + ' source' : 'Undated source'
    const label = [qualifier, sourcedTitle(work), source, work.title].filter(Boolean).join(' · ')
    return work.kind === 'Organization' && !past ? label + '. Confirm current role.' : label
  }
  if (work.kind !== 'Organization') return work.title
  // Keep the role's own date and affiliation caveats. A different claim on
  // the same source can describe a different job or a private correction.
  const role = p.claims.find(
    (c) =>
      c.kind === work.kind &&
      c.title === work.title &&
      c.url === work.url &&
      c.role === work.role &&
      c.source !== 'Manual correction' &&
      !/private|arfurgrok/i.test(c.source)
  )
  return role?.detail || [work.role, work.title].filter(Boolean).join(' · ')
}

// Keep the matching credit first and put another distinct work beside it.
// Recency here is a publication or project date, never a profile edit.
const workDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
function workPreview(p: Person, match?: string, credit?: PublicCredit) {
  const selected = (c: Person['claims'][number]) =>
    credit ? c.title === credit.title && c.url === credit.url : c.detail === match
  const works = p.claims
    .filter(
      (c) =>
        (c.kind === 'Project' || c.kind === 'Paper') &&
        (c.evidence === 'Reviewed' || c.evidence === 'Publication') &&
        c.source !== 'Manual correction' &&
        !/private|arfurgrok/i.test(c.source) &&
        c.role !== 'Work history' &&
        c.url.startsWith('https://')
    )
    .sort(
      (a, b) =>
        Number(selected(b)) - Number(selected(a)) || (b.date || '').localeCompare(a.date || '')
    )
  if (!works.length) return
  const label = (title: string) => title.replace(/ · US \d+$/, '')
  const first = works[0]
  const other = works.find((c) => c.url !== first.url && label(c.title) !== label(first.title))
  const date =
    first.date && Number.isFinite(Date.parse(first.date))
      ? workDay.format(Date.parse(first.date))
      : ''
  return [date, label(first.title), other && label(other.title)].filter(Boolean).join(' · ')
}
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
    raw = (params.q || '').slice(0, 300).trim(),
    typed = norm(raw),
    start = Number(params.offset) || 0
  const limit = Math.max(1, Math.min(250, Number(params.limit) || 80))
  const fromArfur = /\barfur ?grok\b/.test(typed)
  const feedPeople = new Map<string, string>()
  if (fromArfur) {
    const words = typed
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
    /\bparadigm\b/.test(typed) &&
    /\b(fellows?|fellowship|participants?|list|cohort|2026)\b/.test(typed)
  const fullList = /\blist\b/.test(typed)
  const year = typed.match(/\b20\d\d\b/)?.[0]
  const builderKey = program
    ? 'paradigm'
    : /\bjmail\b/.test(typed)
      ? 'jmail'
      : /\bmacro ?grants\b/.test(typed)
        ? 'macro'
        : undefined
  // Resolve the person's name before looking for employer aliases in the rest.
  const relation = !fromArfur
    ? /\b(?:alongside|collaborated with|co ?authors? of|co ?authored with|collaborators of|team of|worked with) (.+?)(?: (?:at|from|in|for) (.+))?$/.exec(
        typed
      )
    : null
  const org = params.org ? store.companies.matches(params.org) : undefined
  const orgFilter = params.org && norm(params.org)
  const team = orgFilter ? store.companies.aliases.get(orgFilter) : undefined
  const ids = params.ids ? new Set(params.ids) : null
  const inScope = (i: number) => {
    const r = store.rows[i]
    return (
      (!ids || ids.has(r.id)) &&
      (!sector || r.sectors.includes(sector)) &&
      (!params.only || (sector ? r.shaper.includes(sector) : r.shaper.length > 0)) &&
      (!params.outside || !(sector ? r.shaper.includes(sector) : r.shaper.length)) &&
      (!params.kind || r.kind === params.kind) &&
      (!orgFilter ||
        (org
          ? org.has(r.id)
          : norm(r.org) === orgFilter ||
            !!r.builder?.orgAliases?.some((alias) => norm(alias) === orgFilter))) &&
      (!params.skill ||
        r.skills.some((skill) => skill.toLowerCase() === params.skill!.toLowerCase()))
    )
  }
  const filtered =
    ids || sector || params.only || params.outside || params.kind || orgFilter || params.skill
  const view =
    typed &&
    !fromArfur &&
    !builderKey &&
    !relation &&
    !olympiadIntent(typed) &&
    !raw.startsWith('@')
      ? searchIndex(store, filtered ? inScope : undefined)
      : undefined
  // Correct a company and a role together before parsing company aliases.
  // An exact workspace name still wins, even when it has no public profile.
  const display =
    view && !params.literal && !store.names.includes(typed) ? resolveQuery(view.index, raw) : raw
  const q = norm(display)
  const resolved = q !== typed ? display : undefined
  const fullName = !!view && q.includes(' ') && store.names.includes(q)
  const context = relation ? (q.slice(0, relation.index) + (relation[2] || '')).trim() : q
  const investor = investorIntent(q, store.catalog.companies || [], team)
  // The shared parser already scopes literal phrases such as “check deposits”
  // to any explicit employer. Their individual words are not company filters.
  const intent = store.companies.intent(
    fromArfur || fullName || (view && investor?.literal) ? '' : context
  )
  const groups = intent.names.map((name) => store.companies.groups.get(name)!)
  const scoped = groups.length
    ? intent.rest.replace(
        /\b(or|team|staff|employees|employee|alumni|company|members|member)\b/g,
        ' '
      )
    : context
  const rawQuery = (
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
    .replace(/\b(?:made |making )?(?:substantial |significant )?contributions to\b/g, ' ')
    .replace(/open source/g, 'opensource')
    .replace(/competitive (?:programming|programmers?)\b/g, 'competitivecoding')
    .replace(/machine learning/g, 'ml')
    .replace(/reinforcement learning/g, 'rl')
    .replace(/artificial intelligence/g, 'ai')
  const linked = new Map<number, string>()
  if (relation) {
    const index = store.names.indexOf(relation[1])
    if (index >= 0) {
      const root = store.rows[index]
      const coauthors = /^co ?author/.test(relation[0])
      const team = relation[0].startsWith('team of ')
      for (const b of store.profile(root.id).branches) {
        if (coauthors && b.kind !== 'Paper') continue
        if (!team && b.kind !== 'Paper' && b.kind !== 'Project') continue
        for (const other of b.people)
          linked.set(store.ids.get(other.id)!, b.title + ' · ' + root.name)
      }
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
      inScope(i) &&
      (!groups.length ||
        (intent.all
          ? groups.every((group) => group.has(r.id))
          : groups.some((group) => group.has(r.id))))
    )
  }
  const company = groups.length === 1 && !intent.rest ? groups[0] : undefined
  // A descriptive question can span several terms without identifying a
  // topic. A recognized company and skill must always share one citation.
  const contextual =
    investor &&
    !investor.literal &&
    !investor.org &&
    !investor.key &&
    investor.words.length &&
    /\b(?:who|whose)\b/.test(q)
  const useDirectory =
    view &&
    !competition &&
    (company ||
      (groups.length <= 1 &&
        investor &&
        !contextual &&
        !store.names.includes(q) &&
        !(investor.org && !investor.key && !investor.role && store.names.includes(investor.rest))))
  const shared =
    useDirectory && view
      ? searchDirectory(view.index, q, '', team, '', undefined, undefined, true)
      : undefined
  const textSearch = !shared && !fullName && terms.length > 0
  const fts = new Map<number, number>()
  if (textSearch) {
    const expr = [...new Set(exact.flat())].map((t) => '"' + t + '"*').join(' OR ')
    const hits = store.db
      .prepare('SELECT rowid FROM lookup WHERE lookup MATCH ? ORDER BY rank')
      .all(expr) as { rowid: number }[]
    hits.forEach((h, i) => fts.set(h.rowid - 1, 1 / (1 + i / 100)))
  }
  const vectors = store.vectors
  const snapshot = store.rows
  const near = textSearch
    ? await vectors.query(terms.map((t, i) => (concepts[t] ? exact[i][0] : t)).join(' '))
    : new Map<number, number>()
  // A rebuild can reassign every FTS and vector position while the query is in flight.
  if (snapshot !== store.rows) return store.search(params)
  const results: {
    i: number
    score: number
    match?: string
    missing?: string[]
    credit?: PublicCredit
  }[] = []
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
    // A surname cannot satisfy a programming-language constraint. Preserve
    // full-name lookups and test language terms against the work itself.
    const matched = exact.map((alts, position) => {
      const body =
        !fullName && /^(?:rustc?|python|javascript|typescript|c\+\+)$/.test(terms[position])
          ? ' ' + text.slice(store.names[i].length).trimStart() + ' '
          : tokenText
      return alts.find(
        (t) => body.includes(' ' + t + ' ') || (t.length >= 4 && body.includes(' ' + t))
      )
    })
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
      missing:
        terms.length > 1 && n < terms.length && !store.names[i].includes(q) && norm(r.org) !== q
          ? terms.filter((_, k) => !matched[k])
          : undefined,
      match:
        linked.get(i) ||
        award(i)?.detail ||
        found?.detail ||
        (n ? r.reason : 'Related work · ' + r.reason),
    })
  }
  if (fullName) {
    store.names.forEach((name, i) => {
      if (name === q && allowed(i)) results.push({ i, score: 0, match: store.rows[i].reason })
    })
  } else if (shared && view) {
    const roster = company && new Set(company.keys())
    for (const { p, work } of shared.rows) {
      const i = view.positions.get(p.id)
      if (i === undefined || !allowed(i)) continue
      roster?.delete(store.rows[i].id)
      results.push({ i, score: 0, credit: work })
    }
    // Keep members whose only affiliation was edited or lacks a public citation.
    if (roster)
      for (const id of roster) {
        const i = store.ids.get(id)
        if (i !== undefined && allowed(i)) results.push({ i, score: -1, match: intent.names[0] })
      }
  } else if (textSearch) {
    for (const i of new Set([...fts.keys(), ...near.keys()])) test(i)
  } else for (let i = 0; i < store.rows.length; i++) test(i)
  let suggestion = resolved
  if (
    textSearch &&
    !params.literal &&
    !resolved &&
    q.length >= 4 &&
    !relation &&
    terms.length <= 4 &&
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
            item.missing = undefined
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
            : Number(!!a.missing) - Number(!!b.missing) || b.score - a.score
  )
  if (params.group && params.group !== 'None') {
    const field = (r: Row) =>
      params.group === 'Role' ? r.role : params.group === 'Organization' ? r.org : r.kind
    results.sort((a, b) => field(key(a)).localeCompare(field(key(b))))
  }
  const rows: Row[] = results
    .slice(start, start + limit)
    .map(({ i, match: textMatch, missing, credit }) => {
      const p = store.people[i]
      const match = credit ? matchingCredit(p, credit) : textMatch
      const work = workPreview(p, match, credit)
      // The role and organization already appear in their own columns.
      const inventor =
        !credit &&
        p.claims.some(
          (c) =>
            c.role === 'Named inventor' && c.detail === match && c.source !== 'Manual correction'
        )
      return {
        ...store.rows[i],
        match: inventor && work ? work : match,
        missing,
        workPreview: work,
      }
    })
  const guide =
    view &&
    !start &&
    !contextual &&
    !params.literal &&
    groups.length <= 1 &&
    typed.length >= 2 &&
    !fullName
      ? view.index
      : undefined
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
    resolved,
    completions: guide
      ? optionsFor(searchChoices(guide, raw, { team }), store, inScope, team)
      : undefined,
    alternatives:
      guide && !results.length
        ? optionsFor(alternatives(guide, display, { team }), store, inScope, team)
        : undefined,
    ms: Math.round((performance.now() - now) * 10) / 10,
    semantic: vectors.enabled,
  }
}

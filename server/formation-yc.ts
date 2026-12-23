import { load } from 'cheerio'
import { dateInLA } from '../src/daily'
import type { Coverage, EvidenceLink, Observation, Subject } from '../src/formation'

type Team = {
  firstSeen?: string
  listed: string
  hiring?: boolean
  pending?: string
  checked?: string
  failed?: boolean
  jobs?: string[]
  transitionJob?: string
}
export type YCState = { teams: Record<string, Team>; items: Observation[]; lastSuccess?: string }
type Entry = {
  id: number
  name: string
  slug: string
  url: string
  listed: string
  hiring?: boolean
}
type Job = EvidenceLink & { id: string }
type Profile = {
  size: number
  people: Subject[]
  jobs: Job[]
  together?: string
  description?: string
  background?: string
}
type Json = Record<string, unknown>
const object = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {}
const day = 86400000
const origin = 'https://www.ycombinator.com'
const unsafe =
  /\b(?:military|defen[cs]e|warfighting|battlefield|munition\w*|weapons?|missiles?|firearms?|warheads?|explosives?|combat|bioweapons?|pathogens?|virus engineering|gain of function|synthetic biology|gene editing|drug discovery|malware|offensive security|exploit development|penetration testing|surveillance)\b/i
function restricted(row: Json) {
  return unsafe.test(
    [
      row.name,
      row.one_liner,
      row.long_description,
      row.industry,
      row.subindustry,
      ...(Array.isArray(row.tags) ? row.tags : []),
    ].join(' ')
  )
}
function label(value: unknown, max = 90) {
  if (typeof value !== 'string') return
  const text = value.replace(/\s+/g, ' ').trim()
  if (text && text.length <= max && !/[<>@]|https?:|www\.|(?:\d[\s().+-]*){7}/i.test(text))
    return text
}
function entry(row: Json, now: Date): Entry | undefined {
  const { id, slug, team_size: size, launched_at: seconds } = row
  const name = label(row.name, 65)
  if (
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id < 1 ||
    !name ||
    typeof slug !== 'string' ||
    !/^[a-z0-9](?:[a-z0-9-]{0,87}[a-z0-9])?$/.test(slug) ||
    row.status !== 'Active' ||
    typeof size !== 'number' ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 10 ||
    typeof seconds !== 'number' ||
    !Number.isInteger(seconds) ||
    seconds * 1000 > +now ||
    +now - seconds * 1000 > 91 * day ||
    restricted(row)
  )
    return
  const url = origin + '/companies/' + slug
  if (row.url && row.url !== url) return
  return {
    id,
    slug,
    name,
    url,
    listed: new Date(seconds * 1000).toISOString(),
    hiring: typeof row.isHiring === 'boolean' ? row.isHiring : undefined,
  }
}

// Accept only direct founder profile fields. Do not infer handles from bios,
// a company account, job contacts, or two founders sharing a link.
function social(value: unknown, site: 'github' | 'linkedin' | 'x') {
  if (typeof value !== 'string' || value.length > 180) return
  const pattern = {
    github: /^https:\/\/(?:www\.)?github\.com\/([a-z0-9][a-z0-9-]{0,38})\/?$/i,
    linkedin: /^https:\/\/(?:www\.)?linkedin\.com\/in\/([a-z0-9_-]{2,100})\/?$/i,
    x: /^https:\/\/(?:www\.)?(?:twitter|x)\.com\/([a-z0-9_]{1,15})\/?$/i,
  }[site]
  const handle = pattern.exec(value)?.[1]
  if (!handle || /^(?:home|explore|intent|share|jobs|orgs|settings|login|search|i)$/i.test(handle))
    return
  return 'https://' + (site === 'linkedin' ? 'www.linkedin.com/in/' : site + '.com/') + handle
}

// Attribute one explicit former role to its author. Never infer that two
// people overlapped at an organization or that this is their current title.
function formerRole(bio: unknown, name: string, company: unknown) {
  if (typeof bio !== 'string' || unsafe.test(bio)) return
  const match =
    /(?:^|[.!?]\s+|\n)(?:Prev\.?|Previously|Formerly) (?:a |an )?((?:(?:[Ff]ounding|[Ss]taff|[Ss]enior|[Ss]oftware|[Ll]ead|ML|AI) )?(?:[Ee]ngineer|[Rr]esearcher|[Dd]esigner|[Pp]roduct [Mm]anager)) at ([A-Z][\w&-]*(?: [A-Z][\w&-]*){0,3})(?=[.,](?:\s|$)|$)/.exec(
      bio
    )
  if (!match || match[2] === company || !label(match[2], 48)) return
  const role = match[1].toLowerCase().replace(/^(ml|ai) /, (s) => s.toUpperCase())
  return 'On YC, ' + name + ' lists a prior ' + role + ' role at ' + match[2] + '.'
}

function founders(company: Json, url: string) {
  const rows = (Array.isArray(company.founders) ? company.founders : [])
    .slice(0, 12)
    .map(object)
    .filter((f) => {
      const latest = object(f.latest_yc_company)
      return f.is_active === true && (!latest.href || latest.href === url) && label(f.full_name, 72)
    })
  const people: Subject[] = []
  let background: string | undefined
  for (const row of rows) {
    const name = label(row.full_name, 72)!
    if (!/^[\p{L}][\p{L}\p{M} '’.-]+$/u.test(name) || people.some((p) => p.name === name)) continue
    const p: Subject = { name }
    for (const [site, key] of [
      ['linkedin', 'linkedin_url'],
      ['github', 'github_url'],
      ['x', 'twitter_url'],
    ] as const) {
      const link = social(row[key], site)
      if (
        link &&
        ![company, ...rows.filter((f) => f !== row)].some(
          (f) => social(f[key], site)?.toLowerCase() === link.toLowerCase()
        )
      )
        p[site] = link
    }
    people.push(p)
    background ??= formerRole(row.founder_bio, name, company.name)
  }
  // Require a direct joint-work statement, never matching employers or a meeting.
  if (people.length >= 2)
    for (const text of [company.long_description, ...rows.map((f) => f.founder_bio)]) {
      if (typeof text !== 'string') continue
      const m =
        /(?:^|[.!?\n]\s*)(?:We|Our (?:co-?)?founders|The (?:co-?)?founders|My co-?founder and I|Our team) (?:previously |had )?worked together at ([A-Z][\w&-]*(?: [A-Z][\w&-]*){0,3})(?: for (?:\d+|several) years?)?(?:[.!?]|$)/.exec(
          text
        )
      if (m && m[1] !== company.name && !unsafe.test(m[1])) return { people, together: m[1] }
    }
  return { people, background }
}

function foundingJob(value: unknown, row: Entry): Job | undefined {
  const job = object(value)
  const title = label(job.title, 85)
  if (
    !title ||
    !/^founding\s+\S/i.test(title) ||
    unsafe.test(title) ||
    job.isIncomplete === true ||
    job.isActive === false ||
    job.isClosed === true ||
    job.status === 'Closed' ||
    (job.companyName && job.companyName !== row.name) ||
    typeof job.url !== 'string'
  )
    return
  const url = job.url.startsWith('/') ? origin + job.url : job.url
  const prefix = row.url + '/jobs/'
  const path = url.slice(prefix.length)
  if (!url.startsWith(prefix) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,180}$/.test(path)) return
  return { id: Number.isSafeInteger(job.id) ? String(job.id) : path, label: title, url }
}

async function profile(
  row: Entry,
  read: (url: string) => Promise<Response>
): Promise<Profile | null> {
  const response = await read(row.url)
  if (response.status === 404 || response.status === 410) return null
  if (!response.ok || !response.body || (response.url && response.url !== row.url))
    throw Error('Unavailable YC page')
  const reader = response.body.getReader()
  let size = 0
  const chunks: Uint8Array[] = []
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > 1500000) throw Error('Oversized YC page')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  const data = load(Buffer.concat(chunks))('[data-page]').attr('data-page')
  if (!data) throw Error('Missing YC data')
  const props = object(object(JSON.parse(data)).props)
  const c = object(props.company)
  if (
    c.id !== row.id ||
    c.slug !== row.slug ||
    label(c.name, 65) !== row.name ||
    props.signedIn === true ||
    (c.ycdc_url && c.ycdc_url !== row.url)
  )
    throw Error('Unmatched YC page')
  if (
    props.disabledPublicVisibility ||
    restricted(c) ||
    (c.ycdc_status && c.ycdc_status !== 'Active')
  )
    return null
  if (
    !Array.isArray(props.jobPostings) ||
    c.ycdc_status !== 'Active' ||
    typeof c.team_size !== 'number' ||
    !Number.isInteger(c.team_size)
  )
    throw Error('Incomplete YC page')
  if (c.team_size < 1 || c.team_size > 10) return null
  const jobs = props.jobPostings.flatMap((job) => foundingJob(job, row) ?? [])
  const team = props.publicFounderProfilesEnabled === false ? { people: [] } : founders(c, row.url)
  const caption = label(c.one_liner, 120)
  // Keep health listings at the public company and job level.
  const description =
    caption &&
    !/\b(?:health|medical|clinical|treat\w+|disease|therapy|diagnos\w+|cure\w*|patients?|biotech)\b/i.test(
      caption
    )
      ? caption
      : undefined
  return { ...team, jobs, description, size: c.team_size }
}

export async function pollYC(
  previous: YCState | undefined,
  companies: unknown[] | undefined,
  now: Date,
  read: (url: string) => Promise<Response>
): Promise<{ state: YCState; items: Observation[]; coverage: Coverage }> {
  const checked = now.toISOString(),
    today = dateInLA(now)
  const recent = (iso: string, days: number) =>
    Date.parse(today) - Date.parse(dateInLA(new Date(iso))) < days * day
  const items = new Map(
    (previous?.items || [])
      .filter((item) => recent(item.published || item.observed, 90))
      .map((item) => [item.key, item])
  )
  const teams: YCState['teams'] = {}
  for (const [id, old] of Object.entries(previous?.teams || {}))
    if (recent(old.listed, 90)) teams[id] = { ...old }
  function finish(detail: string, failed = false) {
    const lastSuccess = failed ? previous?.lastSuccess : checked
    const state: YCState = { teams, items: [...items.values()], lastSuccess }
    return {
      state,
      items: state.items,
      coverage: { name: 'YC company pages', checked, lastSuccess, failed, detail },
    }
  }
  if (!companies?.length)
    return finish('The directory was unavailable. Earlier evidence is retained.', true)
  const tracked = new Set([...items.keys()].map((key) => Number(key.split(':')[1])))
  function retire(id: number) {
    tracked.delete(id)
    delete teams[id]
    for (const key of items.keys()) if (key.startsWith('yc:' + id + ':')) items.delete(key)
  }
  const rows = new Map<number, Entry>()
  for (const value of companies) {
    const raw = object(value)
    if (
      typeof raw.id === 'number' &&
      (tracked.has(raw.id) || teams[raw.id]) &&
      (['Inactive', 'Acquired', 'Public'].includes(String(raw.status)) || restricted(raw))
    ) {
      retire(raw.id)
      continue
    }
    const row = entry(raw, now)
    if (row && recent(row.listed, 90) && !rows.has(row.id)) rows.set(row.id, row)
  }
  const queue = []
  for (const row of rows.values()) {
    const prior = teams[row.id]
    const team = (teams[row.id] = {
      ...prior,
      listed: row.listed,
      hiring: row.hiring ?? prior?.hiring,
      pending:
        row.hiring === false
          ? undefined
          : row.hiring && prior?.hiring === false
            ? checked
            : prior?.pending,
    })
    const listing = recent(row.listed, 21)
    if (
      (!listing && !row.hiring && !tracked.has(row.id)) ||
      (!team.pending &&
        !prior?.failed &&
        prior?.listed === row.listed &&
        prior?.hiring === team.hiring &&
        team.checked &&
        dateInLA(new Date(team.checked)) === today)
    )
      continue
    const rank = team.pending ? 0 : listing && !team.jobs ? 1 : !team.jobs ? 2 : 3
    queue.push({ row, team, listing, rank })
  }
  const batch = queue
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.team.checked || '').localeCompare(b.team.checked || '') ||
        b.row.listed.localeCompare(a.row.listed) ||
        a.row.id - b.row.id
    )
    .slice(0, 12)
  let failed = 0
  for (let i = 0; i < batch.length; i += 3) {
    const pages = await Promise.all(
      batch.slice(i, i + 3).map(({ row }) =>
        profile(row, read).catch((err: unknown) => {
          // The shared request wrapper reports non-2xx status codes as errors.
          if (err instanceof Error && /^HTTP (404|410)$/.test(err.message)) return null
          failed++
          return undefined
        })
      )
    )
    pages.forEach((page, k) => {
      const { row, team, listing } = batch[i + k]
      team.checked = checked
      team.failed = page === undefined
      if (page === undefined) return
      const key = 'yc:' + row.id + ':'
      if (!page) {
        retire(row.id)
        return
      }
      team.firstSeen ??= checked
      const source = { label: 'YC directory', url: row.url }
      const base = { company: row.name, people: page.people }
      const job = page.jobs.find((j) => team.jobs && !team.jobs.includes(j.id))
      const posting = job || page.jobs[0]
      const transition = !!team.pending && row.hiring === true
      const priorListing = items.get(key + 'listing')
      if (listing || priorListing) {
        const baseline = page.jobs.find(
          (j) => !items.has(key + 'job:' + j.id) && !(j === posting && (transition || job))
        )
        const detail = [
          'YC lists a team of ' + page.size + '.',
          page.together
            ? 'The founders report working together at ' + page.together + '.'
            : page.background,
          page.description ? 'The company writes, “' + page.description + '”' : undefined,
        ]
          .filter(Boolean)
          .join(' ')
        items.set(key + 'listing', {
          ...base,
          key: key + 'listing',
          kind: page.together ? 'team' : 'company',
          title: row.name + ' listed on YC',
          detail,
          source,
          related: baseline ? [{ label: baseline.label, url: baseline.url }] : undefined,
          observed: priorListing?.observed ?? checked,
          published: row.listed,
        })
      }
      // A first snapshot is not a hiring transition. The relative age text
      // displayed by YC is never a publication timestamp for an opening.
      function hiring(post: Job | undefined, flagged: boolean, observed: string) {
        const id = key + (post ? 'job:' + post.id : 'hiring')
        items.set(id, {
          ...base,
          key: id,
          kind: 'hiring',
          title: row.name + (flagged ? ' marked as hiring on YC' : ' lists a founding role'),
          detail: flagged
            ? 'YC began marking ' +
              row.name +
              ' as hiring.' +
              (post ? ' Listed role · ' + post.label : '')
            : 'YC listed ' + post!.label + ' at ' + row.name + '.',
          source: post ? { label: post.label, url: post.url } : source,
          related: post ? [source] : undefined,
          observed,
        })
      }
      // Revalidate the exact earlier posting. A closed job is never silently
      // replaced with a different position under the old observation date.
      for (const [id, old] of items) {
        if (!id.startsWith(key) || old.kind !== 'hiring') continue
        const open = page.jobs.find((j) => id === key + 'job:' + j.id)
        if (open) hiring(open, open.id === team.transitionJob && team.hiring === true, old.observed)
        else if (id === key + 'hiring' && team.hiring === true)
          hiring(undefined, true, old.observed)
        else items.delete(id)
      }
      if (transition || job) {
        if (transition) team.transitionJob = posting?.id
        const old = items.get(key + (posting ? 'job:' + posting.id : 'hiring'))
        hiring(posting, transition, old?.observed ?? (transition ? team.pending! : checked))
        team.pending = undefined
      }
      team.jobs = [...new Set([...(team.jobs || []), ...page.jobs.map((j) => j.id)])]
    })
  }
  return finish(
    'Checked ' +
      (batch.length - failed) +
      ' of ' +
      batch.length +
      ' YC pages for small teams.' +
      (failed ? ' Earlier evidence retained.' : ''),
    failed > 0
  )
}

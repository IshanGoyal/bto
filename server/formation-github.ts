import { dateInLA } from '../src/daily'
import type { Coverage, Observation } from '../src/formation'

type Account = { publicId: string; name: string; github: string }
type Target = Account & { login: string }
type Project = {
  id: number
  name: string
  description: string
  created: string
  stars: number
  discovered?: string
  attention?: { from: string; observed: string; before: number; after: number }
}
type Profile = Target & { checked: string; owner?: number; projects: Project[] }
export type GitHubState = { cursor: number; profiles: Profile[]; coverage: Coverage }

const dailyLimit = 33
const pageSize = 30
const minGain = 25
const day = (when: string) => dateInLA(new Date(when))
const directProfile = /^https:\/\/github\.com\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/?$/i

// Require a one-to-one mapping in the public directory, including after case folding.
function targets(accounts: Account[]) {
  const unique = new Map<string, Target>()
  const logins = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const { github, name, publicId } of accounts) {
    const login = directProfile.exec(github)?.[1].toLowerCase()
    if (!login || !name.trim() || !publicId.trim()) continue
    const old = unique.get(login)
    if (old && (old.publicId !== publicId || old.name !== name)) ambiguous.add(login)
    const other = logins.get(publicId)
    if (other && other !== login) {
      ambiguous.add(other)
      ambiguous.add(login)
    }
    logins.set(publicId, login)
    unique.set(login, { login, github, name, publicId })
  }
  return [...unique.values()].filter((a) => !ambiguous.has(a.login))
}

type Repo = {
  owner: { login: string; type: string; id: number }
  id: number
  name: string
  html_url: string
  created_at: string
  stargazers_count: number
  private: boolean
  visibility?: string
  fork: boolean
  archived: boolean
  disabled: boolean
  mirror_url?: string
  is_template?: boolean
  size: number
  description: string | null
  topics?: string[]
}

// New project evidence needs a substantive public description and actual content.
// Never publish the raw response or link to unrelated material in a description.
const incidental =
  /\b(?:toy|tutorials?|examples?|demos?|tests?|experiments?|sandbox|practice|homework|course(?:work)?|assignment[s]?|school|classroom|class project|final project|student project|cs\d{2,4}|thesis|bootcamp|leetcode|kaggle|hackathon|workshop|problem set|hello world|todo|to do|template|starter|dotfiles|portfolio|personal (?:site|website|blog)|awesome|mirror|fork(?:ed)?|clone|playground|scratch|exercises?|learning to|sample|wip)\b/i
const unsafe =
  /weapon|military|defen[cs]e|drone|missile|firearm|explosive|surveillance|facial recognition|face recognition|tracking people|doxx?|malware|ransomware|exploit|hacking|brute force|red team|intrusion|spying|pentest|phishing|backdoor|offensive|attack|bypass|keylog|payload|credential|password|spyware|stealer|jailbreak|vulnerabilit|reverse shell|cyber|pathogen|biosecurity|virolog|virus|viral|genome|genetic|crispr|toxin|synthesis|nsfw|porn|\b(?:guns?|cve|osint|ddos|dna|rna|adult|leak)\b/i

function candidate(repo: Repo, login: string, first: string, now: Date): Project | undefined {
  const { id, name, created_at: created, stargazers_count: stars } = repo
  if (
    repo.private !== false ||
    (repo.visibility && repo.visibility !== 'public') ||
    repo.fork !== false ||
    repo.archived ||
    repo.disabled ||
    repo.mirror_url ||
    repo.is_template ||
    !Number.isSafeInteger(repo.size) ||
    repo.size <= 0 ||
    !Number.isSafeInteger(stars) ||
    stars < 0 ||
    typeof name !== 'string' ||
    !/^[a-z0-9][a-z0-9._-]{1,99}$/i.test(name) ||
    name.toLowerCase() === login ||
    name.toLowerCase().endsWith('.github.io') ||
    repo.html_url?.toLowerCase() !== 'https://github.com/' + login + '/' + name.toLowerCase() ||
    typeof created !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(created) ||
    !Number.isFinite(Date.parse(created)) ||
    Date.parse(created) > now.getTime() ||
    new Date(created).toISOString().slice(0, 19) !== created.slice(0, 19) ||
    day(created) < first ||
    typeof repo.description !== 'string' ||
    /[\p{Cf}<>@]|https?:|www\./iu.test(repo.description)
  )
    return
  const description = repo.description.trim().replace(/\s+/g, ' ')
  if (description.length < 20 || description.length > 240 || description.split(' ').length < 4)
    return
  const text = [name, description, ...(repo.topics || [])]
    .join(' ')
    .normalize('NFKC')
    .replace(/[._-]+/g, ' ')
  if (incidental.test(text) || unsafe.test(text)) return
  return { id, name, description, created, stars }
}

class AccountChanged extends Error {}
const retiredHandle = (status: number) => (status >= 300 && status < 400) || status === 404

function scan(account: Target, old: Profile | undefined, rows: Repo[], now: Date, first: string) {
  if (!Array.isArray(rows) || rows.length > pageSize) throw Error('Invalid repository page')
  // An empty page can confirm no current public work, but cannot establish owner identity.
  const owner = rows[0]?.owner?.id ?? old?.owner
  if (old?.owner && owner !== old.owner && Number.isSafeInteger(owner) && owner && owner > 0)
    throw new AccountChanged()
  const checked = now.toISOString()
  const projects = new Map<number, Project>()
  for (const row of rows) {
    if (
      !Number.isSafeInteger(row?.id) ||
      row.id <= 0 ||
      !owner ||
      owner < 1 ||
      !Number.isSafeInteger(owner) ||
      row.owner?.id !== owner ||
      row.owner.type !== 'User' ||
      row.owner.login?.toLowerCase() !== account.login
    )
      throw Error('Unverified repository owner')
    const repo = candidate(row, account.login, first, now)
    if (!repo) continue
    const prior = old?.projects.find((p) => p.id === repo.id)
    if (prior && Date.parse(prior.created) !== Date.parse(repo.created))
      throw Error('Conflicting creation date')
    if (prior && old) {
      repo.discovered = prior.discovered
      repo.attention = prior.attention
      if (!repo.attention && repo.stars - prior.stars >= minGain) {
        repo.attention = {
          from: old.checked,
          observed: checked,
          before: prior.stars,
          after: repo.stars,
        }
      }
    } else if (old?.owner && Date.parse(repo.created) > Date.parse(old.checked)) {
      // Recently made public, renamed, and newly described older repos aren't new projects.
      repo.discovered = checked
    }
    projects.set(repo.id, repo)
  }
  return { ...account, checked, owner, projects: [...projects.values()] }
}

function observations(profiles: Profile[]) {
  const items: Observation[] = []
  // A transferred repo can appear under two accounts checked on different days.
  const counts = new Map<number, number>()
  for (const profile of profiles)
    for (const repo of profile.projects) counts.set(repo.id, (counts.get(repo.id) || 0) + 1)
  for (const { name, github, publicId, login, projects } of profiles) {
    for (const repo of projects) {
      if (counts.get(repo.id) !== 1) continue
      const source = { label: 'GitHub', url: 'https://github.com/' + login + '/' + repo.name }
      const people = [{ name, publicId, github }]
      if (repo.discovered)
        items.push({
          key: 'github:project:' + repo.id,
          kind: 'project',
          title: repo.name + ' appeared on ' + name + '’s GitHub',
          detail: 'The repository describes the project as “' + repo.description + '”',
          published: repo.created,
          observed: repo.discovered,
          source,
          people,
        })
      if (repo.attention) {
        const { from, observed, before, after } = repo.attention
        items.push({
          key: 'github:attention:' + repo.id,
          kind: 'attention',
          title: repo.name + ' gained ' + (after - before) + ' GitHub stars',
          detail: `From ${before} stars on ${day(from)} to ${after} on ${day(observed)}. Stars measure attention only.`,
          observed,
          source,
          people,
        })
      }
    }
  }
  return items
}

export async function pollGitHub(
  previous: GitHubState | undefined,
  accounts: Account[],
  now: Date,
  read: (url: string) => Promise<Response>
): Promise<{ state: GitHubState; items: Observation[]; coverage: Coverage }> {
  const today = dateInLA(now)
  const first = new Date(Date.parse(today) - 89 * 86400000).toISOString().slice(0, 10)
  const eligible = targets(accounts)
  const old = new Map(previous?.profiles.map((p) => [p.login, p]))
  const profiles = new Map<string, Profile>()
  for (const a of eligible) {
    const p = old.get(a.login)
    if (p && p.publicId === a.publicId && p.name === a.name)
      profiles.set(a.login, { ...p, projects: p.projects.filter((r) => day(r.created) >= first) })
  }
  let cursor = previous?.cursor ?? 0
  let coverage = previous?.coverage
  if (!coverage || day(coverage.checked) < today) {
    const scheduled = Math.min(dailyLimit, eligible.length)
    let attempts = 0,
      successes = 0,
      baselines = 0
    while (attempts < scheduled) {
      const account = eligible[cursor % eligible.length]
      cursor = (cursor + 1) % eligible.length
      attempts++
      const prior = profiles.get(account.login)
      try {
        const url =
          'https://api.github.com/users/' +
          account.login +
          '/repos?type=owner&sort=created&direction=desc&per_page=' +
          pageSize
        const response = await read(url)
        if (response.status === 403 || response.status === 429) break
        if (response.redirected || retiredHandle(response.status)) throw new AccountChanged()
        if (!response.ok) continue
        const next = scan(account, prior, await response.json(), now, first)
        if (!prior?.owner && next.owner) baselines++
        profiles.set(account.login, next)
        successes++
        if (response.headers.get('x-ratelimit-remaining') === '0') break
      } catch (error) {
        // formationRequest rejects non-OK responses before returning a Response.
        const status =
          error instanceof Error ? Number(/^(?:HTTP )?(\d{3})\b/.exec(error.message)?.[1]) : NaN
        if (status === 403 || status === 429) break
        // A reassigned or retired handle can make every old source link unsafe.
        // Keep the owner pin so tomorrow's check cannot silently adopt its replacement.
        if (prior && (error instanceof AccountChanged || retiredHandle(status)))
          profiles.set(account.login, { ...prior, projects: [] })
        // Preserve the last successful comparison point on partial checks and outages.
      }
    }
    const checked = now.toISOString()
    const monitored = [...profiles.values()].reduce((n, p) => n + p.projects.length, 0)
    coverage = {
      name: 'GitHub',
      checked,
      lastSuccess: successes ? checked : previous?.coverage.lastSuccess,
      failed: successes < scheduled,
      detail: eligible.length
        ? `${successes} of ${eligible.length} accounts checked` +
          (successes < attempts ? ` · ${attempts} attempted` : '') +
          (baselines ? ` · ${baselines} initial checks` : '') +
          ` · ${monitored} recent projects monitored · attention at +${minGain} stars between checks`
        : 'No linked GitHub accounts to check.',
    }
  }
  const state = { cursor, profiles: [...profiles.values()], coverage }
  return { state, items: observations(state.profiles), coverage }
}

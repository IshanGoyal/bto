export type Kind = 'Founder' | 'Leader' | 'Researcher' | 'Engineer' | 'Contributor'
export interface Claim {
  specialty?: string
  roleProof?: { title: string; url: string; year?: string }
  byline?: { position: number; authors: number }
  result?: import('./olympiads').Result
  connection?: Connection
  record?: string
  kind:
    'Organization' | 'Paper' | 'Project' | 'Achievement' | 'Role change' | 'Report' | 'Reports to'
  title: string
  detail: string
  url: string
  date?: string
  org?: string
  skills: string[]
  pmid?: string
  source: string
  captured: string
  role: string
  evidence?: 'Directory' | 'Publication' | 'Biography' | 'Reviewed'
}
export type ProfilePhoto = { path: string; creator?: string; license?: string; src: string }
export type SocialLinks = Partial<Record<'linkedin' | 'x' | 'github', string>>
export interface Person {
  builder?: Builder
  meetings?: Record<string, Meeting>
  id: string
  name: string
  aliases: string[]
  sectors: string[]
  kind: Kind
  org: string
  role: string
  claims: Claim[]
  shaper: string[]
  photo?: ProfilePhoto
}
export type Row = Omit<Person, 'claims' | 'aliases'> & {
  reason: string
  skills: string[]
  count: number
  match?: string
  missing?: string[]
  workPreview?: string
  latest: string
}
export type Sector = { id: string; name: string; labels: string[]; topic: string }
export type Branch = {
  id: string
  title: string
  kind: string
  detail: string
  role: string
  url: string
  people: Row[]
  date?: string
}
export type WorkCredit = { id: string; name: string; work: string; url: string }
export type WorkPath = WorkCredit & { via?: WorkCredit }
export type Profile = {
  socialLinks?: SocialLinks
  foundingSource?: string
  readiness?: import('./founders').Readiness
  basis?: import('./priority').FounderBasis
  founder?: import('./founders').FounderReview
  person: Person
  branches: Branch[]
  paths?: WorkPath[]
  idea?: { why: string; works: { title: string; url: string }[] }
}
export type Hit = {
  rows: Row[]
  total: number
  terms: string[]
  suggestion?: string
  resolved?: string
  alternatives?: { q: string; count: number }[]
  completions?: { q: string; count: number }[]
  semantic: boolean
  ms: number
}
export type ViewMode = 'Depth' | 'Atlas' | 'Index'
export type Filters = {
  literal?: boolean
  sector: string
  kind: string
  q: string
  outside?: boolean
  only: boolean
  sort: string
  mode: ViewMode
  cols: string[]
  group: string
  skill: string
  org: string
  focus: string
  branch: string
}
export type Lead = {
  source?: string
  via?: string
  post?: string
  notice?: boolean
  move?: { name: string; handle?: string; from?: string; to?: string }
  id: string
  text: string
  url: string
  observed: string
  published?: string
  person?: string
  status: 'open' | 'dismissed' | 'verified'
  proof?: string
  date?: string
}
export type Mark = {
  interestSince?: string
  passed?: boolean
  followUp?: string
  pinned?: boolean
  watch?: boolean
  note?: string
  list?: string
}
export type Saved = {
  readUpdates?: string[]
  marks: Record<string, Mark>
  views: Record<string, Filters>
  leads: Lead[]
}
export type Stats = {
  program?: ProgramDirectory
  backup?: string
  signals?: SourcesInfo
  people: number
  works: number
  orgs: number
  sectors: (Sector & { n: number; shapers: number; deep: number; examples: string[] })[]
  sources: { name: string; url: string; note: string }[]
  updated: string
  refresh: any
  semantic: boolean
  voice: boolean
  version: string
}

export type Connection = 'Team' | 'Affiliation' | 'Credit' | 'Directory'
export type Company = {
  name: string
  aliases: string[]
  sector: string
  focus: string
}
export type CompanyInfo = Company & {
  current: number
  meetings: number
  shortlist: number
  total: number
  multiple: number
  counts: Record<Connection, number>
}
export type CompanyPerson = Pick<Person, 'id' | 'name' | 'photo' | 'kind'> & {
  meeting?: Meeting
  connection: Connection
  evidence: Claim
  sources: number
  related: string[]
}
export type CompanyList = {
  companies: CompanyInfo[]
  total: number
  captured: string
}

export type RoleEvidence =
  'Company' | 'Self' | 'Indexed' | 'Dated' | 'Directory' | 'Work' | 'Legacy' | 'Successor' | 'Past'
export interface Meeting {
  status: RoleEvidence
  proof: string
  role: string
  built?: string
  workUrl?: string
  otherUrl?: string
  byline?: { position: number; authors: number }
  why?: string
  topic?: string
  date?: string
  rank?: number
  custom?: boolean
}
export const roleLabel: Record<RoleEvidence, string> = {
  Company: 'Company profile',
  Self: 'Self-reported',
  Indexed: 'Profile excerpt',
  Dated: 'Dated role',
  Directory: 'Directory lead',
  Work: 'Work only',
  Legacy: 'Before acquisition',
  Successor: 'Now at AMD',
  Past: 'Past role',
}
export const directRole = (m?: Meeting) => m?.status === 'Company' || m?.status === 'Self'
export type ProgramSource = {
  name: string
  url: string
  owner?: string
  count?: number
}
export type ProgramDirectory = Required<ProgramSource> & {
  captured: string
  excluded: number
  staffSource: string
  related: ProgramSource[]
}
export type BuilderLink = {
  components?: string[]
  key: 'macro' | 'jmail' | 'shared' | 'recommended' | 'paradigm'
  handle?: string
  confirmation?: string
  yearUnspecified?: boolean
  work: string
  role: string
  detail: string
  url: string
}
export type Builder = {
  orgAliases?: string[]
  site?: string
  portrait?: string
  why?: string
  bio?: string
  links: BuilderLink[]
}
export interface SourcesInfo {
  lastSuccess?: string
  count: number
  reports: number
  notices: number
  reported?: number
  reportedAt?: string
  checked: string
  errors?: string[]
  people: number
  latest?: string
}

// Keep an existing team suffix on the same citation when it extends
// the reviewed title, never when the two titles disagree.
export function sourcedTitle(credit: Pick<Claim, 'roleProof' | 'role' | 'url'>) {
  const proof = credit.roleProof
  if (!proof) return credit.role
  if (
    credit.url.replace(/\/$/, '') === proof.url.replace(/\/$/, '') &&
    credit.role.toLowerCase().startsWith(proof.title.toLowerCase() + ', ')
  ) {
    return proof.title + credit.role.slice(proof.title.length)
  }
  return proof.title
}

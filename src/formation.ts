// Source observations, independent of personal watch and read decisions.
export type SignalKind =
  | 'company'
  | 'team'
  | 'spinout'
  | 'hiring'
  | 'listing'
  | 'adoption'
  | 'product'
  | 'project'
  | 'attention'
  | 'departure'
export type EvidenceLink = { label: string; url: string }
export type Subject = {
  name: string
  publicId?: string
  github?: string
  linkedin?: string
  x?: string
}
export type Observation = {
  key: string
  kind: SignalKind
  title: string
  detail: string
  source: EvidenceLink
  related?: EvidenceLink[]
  people?: Subject[]
  observed: string
  published?: string
  company?: string
  unconfirmed?: boolean
}
export type Coverage = {
  name: string
  checked: string
  lastSuccess?: string
  failed?: boolean
  detail: string
}
export type Signal = Omit<Observation, 'key' | 'people'> & {
  id: string
  reviewed?: boolean
  people: { name: string; id?: string; watched?: boolean; external?: string }[]
}
export type Formation = { items: Signal[]; coverage: Coverage[] }

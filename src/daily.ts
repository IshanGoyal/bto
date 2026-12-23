import type { Meeting, WorkPath, Mark } from './types'

export type Suggestion = {
  founder?: import('./founders').FounderReview
  id: string
  name: string
  reason: string
  company: string
  role: string
  status?: Meeting['status']
  built: string
  why: string
  proof: string
  url: string
  otherUrl?: string
  byline?: Meeting['byline']
  shared: string[]
  paths: WorkPath[]
  works?: { title: string; role: string; url: string; date?: string; detail?: string }[]
}
export type Development = {
  id: string
  kind: 'work' | 'report' | 'notice' | 'verified' | 'news' | 'launch' | 'roster'
  source: string
  watched: boolean
  reason?: string
  people: { id: string; name: string; role?: string }[]
  items: {
    text: string
    url: string
    observed: string
    published?: string
    proof?: string
    date?: string
    leadId?: string
  }[]
}
// For arXiv preprints, go straight to the versioned abstract even before a DOI resolves.
export const citationUrl = (url: string) =>
  url.replace(
    /^https:\/\/doi\.org\/10\.48550\/arxiv\.(\d{4}\.\d{4,5}(?:v\d+)?)$/i,
    'https://arxiv.org/abs/$1'
  )
export const dateInLA = (now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(now)

export const inLibrary = (m: Mark) => !!(m.pinned || m.watch || m.list || m.note || m.followUp)

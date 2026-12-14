export const olympiads = {
  IMO: [
    'Mathematics',
    'International Mathematical Olympiad',
    'math maths mathematical mathematics',
  ],
  IOI: [
    'Informatics',
    'International Olympiad in Informatics',
    'informatics computing programming coding',
  ],
  IPhO: ['Physics', 'International Physics Olympiad', 'physics'],
  IChO: ['Chemistry', 'International Chemistry Olympiad', 'chemistry chem'],
  IBO: ['Biology', 'International Biology Olympiad', 'biology bio'],
  IOL: ['Linguistics', 'International Linguistics Olympiad', 'linguistics linguistic'],
} as const
export type EventCode = keyof typeof olympiads
export const events = Object.keys(olympiads) as EventCode[]
export const medals = ['Gold', 'Silver', 'Bronze'] as const
export type Medal = (typeof medals)[number]
export type Result = { event: EventCode; medal: Medal; team: string }
export type OlympiadFilter = { event?: EventCode; medal?: Medal; year?: string }
const codes = new Map(events.map((code) => [code.toLowerCase(), code]))
const subjects = new Map(
  events.flatMap((code) => olympiads[code][2].split(' ').map((alias) => [alias, code] as const))
)
const stop = new Set(
  'international olympiad olympiads olympians olympian medal medals medalist medalists medallist medallists winners winner won winning participants participant competitors competitor competed competing'.split(
    ' '
  )
)

// Only a direct request for competition results should constrain matches to medal records.
// Keep the original text search available for papers about Olympiad problems.
export function olympiadIntent(normalized: string) {
  const tokens = normalized
    .toLowerCase()
    .replace(/\bcomputer science\b/g, 'informatics')
    .split(/\s+/)
  if (
    !tokens.some((t) => codes.has(t) || /^olympiads?$/.test(t)) ||
    tokens.some((t) =>
      /^(papers?|research|problems?|geometry|benchmark|solving|published|datasets?)$/.test(t)
    )
  )
    return
  const filter: OlympiadFilter = {}
  const rest: string[] = []
  for (const token of tokens) {
    const event = codes.get(token) || subjects.get(token)
    const medal = medals.find((m) => m.toLowerCase() === token)
    if (event) filter.event = event
    else if (medal) filter.medal = medal
    else if (/^(19|20)\d{2}$/.test(token)) filter.year = token
    else if (!stop.has(token) && token) rest.push(token)
  }
  return { filter, rest: rest.join(' ') }
}
export function qualifies(r: Result, year: string | undefined, f: OlympiadFilter) {
  return (
    (!f.event || r.event === f.event) &&
    (!f.medal || r.medal === f.medal) &&
    (!f.year || f.year === year)
  )
}

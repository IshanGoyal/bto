import { liveSocialLinks } from './social'
import { workUrl } from './public-work'
import { fold, type PublicCredit, type PublicPerson } from './directory'
import { day as calendarDay } from './priority'
import { hasFoundingRole } from './founders'

const day = 86400000
const windowDays = 180
const halfLife = 45
export const comparisonDays = 30
type DatedWork = PublicCredit & { published: string }

// A revision, a second link to the same preprint, or another filing for the
// same design should not refresh an earlier contribution.
function distinctWork(credits: PublicCredit[]) {
  const urls = new Set<string>()
  const titles = new Set<string>()
  return credits
    .filter(
      (c): c is DatedWork =>
        (c.kind === 'Project' || c.kind === 'Paper') &&
        !!c.published &&
        calendarDay(c.published) !== undefined
    )
    .sort((a, b) => a.published.localeCompare(b.published))
    .filter((c) => {
      const url = workUrl(c.url)
      const title = c.family || fold(c.title.replace(/\s*· US \d+$/i, ''))
      const duplicate = urls.has(url) || titles.has(title)
      urls.add(url)
      titles.add(title)
      return !duplicate
    })
}

export function risingCandidates(people: PublicPerson[], date: string) {
  const builders = people
    .filter(
      (p) => (p.basis ? p.basis.emerging : !!p.founder) && !p.leadership && !hasFoundingRole(p)
    )
    .map((p) => ({ p, work: distinctWork(p.credits) }))
  function standings(asOf: number) {
    const active = builders.flatMap(({ p, work }) => {
      let weight = 0
      let latest: DatedWork | undefined
      for (const credit of work) {
        const age = (asOf - Date.parse(credit.published)) / day
        if (!(age >= 0 && age < windowDays)) continue
        weight += 2 ** (-age / halfLife)
        latest = credit
      }
      return latest ? [{ p, weight, latest }] : []
    })
    active.sort(
      (a, b) =>
        b.weight - a.weight || a.p.name.localeCompare(b.p.name) || a.p.id.localeCompare(b.p.id)
    )
    let rank = 0
    return active.map(({ p, weight, latest }, i) => {
      if (!i || weight !== active[i - 1].weight) rank = i + 1
      const tied = rank !== i + 1 || weight === active[i + 1]?.weight
      return { p, rank, tied, latest }
    })
  }
  const now = Date.parse(date)
  // Compare the same public catalog at two cutoffs, independent of the rotating daily picks.
  const before = new Map(standings(now - comparisonDays * day).map(({ p, rank }) => [p.id, rank]))
  return standings(now).map((row) => {
    const previous = before.get(row.p.id)
    return { ...row, change: previous === undefined ? null : previous - row.rank }
  })
}

// Rank the same verified cohort at both cutoffs. Filtering after ranking would
// leave gaps and could turn a failed link check into a change in momentum.
export function risingBuilders(people: PublicPerson[], date: string) {
  const seen = new Set<string>()
  const visible = people.flatMap((p) => {
    const links = liveSocialLinks(p, date)
    if (!links || seen.has(p.id)) return []
    seen.add(p.id)
    return [{ ...p, socialLinks: links }]
  })
  return risingCandidates(visible, date)
}

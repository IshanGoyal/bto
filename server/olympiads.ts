import { events, medals, olympiads, type EventCode, type Medal } from '../src/olympiads'
import type { Person, Claim } from '../src/types'

type Entry = [EventCode, number, Medal, string, string]
export type Archive = {
  captured: string
  biology: Record<string, string>
  people: [string, string, Entry[]][]
}

export function chemistryURL(year: number) {
  return 'https://www.icho-official.org/results/results.php?id=' + (year - 1968) + '&year=' + year
}
function source([event, year, , , pid]: Entry, archive: Archive) {
  switch (event) {
    case 'IMO':
      return 'https://www.imo-official.org/results/contestant/' + pid + '/'
    case 'IOI':
      return 'https://stats.ioinformatics.org/people/' + pid
    case 'IChO':
      return chemistryURL(year)
    case 'IPhO':
      return 'https://ipho-unofficial.org/timeline/' + year + '/individual'
    case 'IOL':
      return 'https://ioling.org/results/' + year
    case 'IBO': {
      const url = archive.biology[year]
      if (
        !url?.startsWith(
          'https://www.ibo-info.org/files/downloads/results-reports/results/IBO' + year
        ) ||
        !url.endsWith('.pdf')
      )
        throw Error('Bad IBO source')
      return url
    }
  }
}
// The reviewed crosswalk supplies stable IDs. Never infer a job, industry or identity from a medal.
export function addOlympiads(people: Person[], archive: Archive) {
  const base = new Map(people.map((p) => [p.id, p]))
  const seen = new Set<string>()
  for (const [id, name, entries] of archive.people) {
    if (seen.has(id) || !name || !entries.length) throw Error('Invalid Olympiad profile')
    seen.add(id)
    let person = base.get(id)
    if (!person) {
      if (!/^olympiad-[a-f0-9]{20}$/.test(id)) throw Error('Unknown Olympiad identity ' + id)
      person = {
        id,
        name,
        sectors: [],
        aliases: [],
        org: 'Affiliation unlisted',
        role: 'Olympiad medalist',
        kind: 'Contributor',
        claims: [],
        shaper: [],
      }
      people.push(person)
    }
    if (person.name !== name) throw Error('Recheck Olympiad identity ' + id)
    const years = new Set<string>()
    const claims = entries
      .map((entry): Claim => {
        const [event, year, medal, team, pid] = entry
        if (
          !events.includes(event) ||
          !medals.includes(medal) ||
          !team ||
          !Number.isInteger(year) ||
          year < 1959 ||
          year > Number(archive.captured.slice(0, 4)) ||
          years.has(event + year) ||
          ((event === 'IMO' || event === 'IOI') && !/^\d+$/.test(pid))
        )
          throw Error('Invalid Olympiad result ' + id)
        years.add(event + year)
        const [subject, title] = olympiads[event]
        return {
          kind: 'Achievement',
          title,
          role: medal + ' medalist',
          date: String(year),
          url: source(entry, archive),
          detail: [subject + ' (' + event + ')', medal + ' medal', year, team].join(' · '),
          skills: [
            'Olympiad',
            event,
            subject,
            ...(event === 'IOI' ? ['Competitive programming'] : []),
          ],
          source: event + ' results',
          captured: archive.captured,
          evidence: 'Reviewed',
          result: { event, medal, team },
        }
      })
      .sort(
        (a, b) =>
          medals.indexOf(a.result!.medal) - medals.indexOf(b.result!.medal) ||
          Number(b.date) - Number(a.date)
      )
    // Replace an earlier aggregate credit when the same source now lists individual years.
    person.claims = person.claims.filter(
      (c) => c.kind !== 'Achievement' || !claims.some((a) => a.url === c.url && a.title === c.title)
    )
    person.claims.push(...claims)
  }
}

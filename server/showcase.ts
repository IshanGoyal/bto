import type { Directory, PublicCredit, PublicPerson } from '../src/directory'

const fields = {
  ai: 'Artificial intelligence',
  robotics: 'Robotics',
  space: 'Space & aviation',
  bio: 'Biotechnology',
  dev: 'Developer tools',
}

type Example = {
  kind: 'Paper' | 'Project' | 'Organization'
  title: string
  url: string
  year?: string
  field: keyof typeof fields
  team?: string
  focus?: string
  members: { id: string; name: string; role: string }[]
}

// Only standalone examples enter this projection. Never select from the live
// catalog, spread input records or include rankings, accounts or portraits.
function label(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0
}

export function showcase(examples: Example[]): Directory {
  if (!Array.isArray(examples) || examples.length > 12) throw Error('Invalid showcase')
  const people = new Map<string, PublicPerson>()
  const companies = new Map<string, Directory['companies'][number]>()
  const sectors = new Map<string, string>()
  for (const { kind, title, url, year, field, team, focus, members } of examples) {
    if (
      !label(field) ||
      !Object.hasOwn(fields, field) ||
      !['Paper', 'Project', 'Organization'].includes(kind) ||
      !Array.isArray(members) ||
      !label(title) ||
      !label(url) ||
      new URL(url).protocol !== 'https:' ||
      [year, team, focus].some((v) => v !== undefined && !label(v))
    )
      throw Error('Invalid showcase work')
    sectors.set(field, fields[field])
    if (team) companies.set(team, { name: team, sector: field, focus: focus || '', aliases: [] })
    for (const { id, name, role } of members) {
      if (![id, name, role].every(label) || (people.has(id) && people.get(id)?.name !== name))
        throw Error('Invalid showcase author')
      const person: PublicPerson = people.get(id) || {
        id,
        name,
        fields: [],
        teams: [],
        tags: [],
        credits: [],
      }
      if (!person.fields.includes(field)) person.fields.push(field)
      if (team && !person.teams.includes(team)) person.teams.push(team)
      if (focus) person.tags.push(focus)
      const credit: PublicCredit = { kind, title, url, year, role, org: team || undefined }
      person.credits.push(credit)
      people.set(id, person)
      if (people.size > 24) throw Error('Showcase is limited to 24 people')
    }
  }
  return {
    people: [...people.values()],
    companies: [...companies.values()],
    sectors: Array.from(sectors, ([id, name]) => ({ id, name })),
    sources: [],
  }
}

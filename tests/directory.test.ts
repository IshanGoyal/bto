import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directory } from '../server/directory'
import { findPeople, indexDirectory } from '../src/directory'
import type { Catalog } from '../server/store'
import type { Person, Claim } from '../src/types'
const work: Claim = {
  kind: 'Project',
  title: 'Walking robot',
  detail: 'PRIVATE_DETAIL',
  skills: ['Robotics'],
  captured: '2026-01-01',
  role: 'Contributor',
  source: 'Project',
  url: 'https://example.org/work',
  org: 'Example',
}
const person = (id: string, name: string): Person => ({
  id,
  name,
  org: 'Example',
  role: 'PRIVATE_ROLE',
  aliases: ['PRIVATE_ALIAS'],
  sectors: ['robotics'],
  kind: 'Engineer',
  shaper: [],
  claims: [work],
  builder: { links: [], why: 'PRIVATE_THESIS' },
  meetings: {
    Example: {
      status: 'Self',
      proof: 'https://example.org',
      rank: 1,
      role: 'Engineer',
      why: 'PRIVATE_RANK',
    },
  },
})
const project = (people: Person[]): Catalog => ({
  people,
  updated: '2026-01-01',
  companies: [{ name: 'Example', aliases: [], sector: 'robotics', focus: 'Robots' }],
  sectors: [{ id: 'robotics', name: 'Robotics', topic: 'Robots', labels: [] }],
  sources: [],
})
test('The static directory projects only public evidence and never carries workspace records', () => {
  const p = person('PRIVATE_ID', 'Cedar Example')
  p.claims = [
    work,
    { ...work, kind: 'Role change', title: 'PRIVATE_TIP' },
    { ...work, kind: 'Report', title: 'PRIVATE_POST' },
    { ...work, role: 'Work history', title: 'PRIVATE_NOTES' },
    { ...work, title: 'PRIVATE_CORRECTION', source: 'Manual correction' },
    { ...work, url: 'https://example.org/?token=PRIVATE_TOKEN' },
  ]
  const data = directory(project([p, person('reported-person', 'PRIVATE_PERSON')]), [
    person('new', 'PRIVATE_ADDITION'),
  ])
  assert.doesNotMatch(
    JSON.stringify(data),
    /PRIVATE|meetings|workUrl|builder|shaper|pinned|note|why|proof|rank/
  )
  assert.equal(data.people.length, 1)
  assert.equal(data.people[0].credits.length, 1)
  assert.equal(data.people[0].credits[0].url, work.url)
})
test('Visitors can search a source, field, company, misspelled name or shared project', () => {
  const data = directory(project([person('a', 'Cedar Example'), person('b', 'Rye Example')]))
  const index = indexDirectory(data)
  assert.equal(index.networks.length, 1)
  assert.equal(findPeople(index, 'Cedr Example').length, 1)
  assert.equal(findPeople(index, 'robot', 'robotics', 'Example').length, 2)
  assert.equal(findPeople(index, 'walking', '', '', index.networks[0].id).length, 2)
  assert.equal(findPeople(index, 'PRIVATE_THESIS').length, 0)
})

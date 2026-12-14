import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBuilders } from '../server/builders'
import type { Person } from '../src/types'

const credit = {
  name: 'Example Person',
  sectors: ['dev'],
  links: [
    {
      key: 'shared' as const,
      work: 'Side project',
      role: 'Author',
      url: 'https://example.org/work',
      detail: 'Wrote code.',
    },
  ],
}
const past = {
  org: 'Prior Lab',
  role: 'Engineer',
  status: 'Past' as const,
  url: 'https://example.org/prior',
  detail: 'Worked on compilers.',
  captured: '2026-12-13',
}
const current = {
  ...past,
  status: 'Company' as const,
  org: 'Current Lab',
  url: 'https://example.org/team',
}
const listed = { ...past, status: 'Directory' as const, org: 'Listed Lab' }

test('Employer strength outranks input order, with a marked past role or no employer as fallback', () => {
  for (const [employers, org] of [
    [[past, listed, current], 'Current Lab'],
    [[current, past], 'Current Lab'],
    [[past, listed], 'Listed Lab'],
    [[past, { ...past, org: 'Other old job' }], 'Prior Lab · past'],
    [[], 'Affiliation unlisted'],
  ] as const) {
    const people: Person[] = []
    addBuilders(people, [{ ...credit, employers: [...employers] }])
    assert.equal(people[0].org, org)
    assert.notEqual(people[0].role, 'Author')
    assert.equal(people[0].claims.at(-1)?.kind, 'Project')
  }
})

test('Joining a network retains an existing verified job and stable profile ID', () => {
  const people: Person[] = []
  addBuilders(people, [{ ...credit, employers: [current] }])
  const id = people[0].id
  addBuilders(people, [{ ...credit, id, employers: [past] }])
  assert.equal(people.length, 1)
  assert.equal(people[0].org, 'Current Lab')
  assert.equal(people[0].id, id)
  assert.equal(people[0].claims[0].title, 'Current Lab')
})

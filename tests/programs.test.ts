import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addProgram } from '../server/programs'
import type { Person } from '../src/types'

const roster = {
  name: 'Example fellowship',
  owner: 'example',
  url: 'https://example.org/members',
  captured: '2026-12-13',
  count: 3,
  staffSource: 'https://example.org/team',
  excludedStaff: ['staff'],
  related: [],
  members: [
    {
      name: 'Example One',
      handle: 'sample1',
      sectors: ['dev'],
      confirmation: 'https://example.org/one',
    },
    { name: 'Example Two', handle: 'sample2', sectors: [] },
  ],
}

test('A roster needs a unique account for every entry, including excluded staff', () => {
  assert.throws(() => addProgram([], { ...roster, count: 4 }))
  assert.throws(() => addProgram([], { ...roster, excludedStaff: ['SAMPLE1'] }))
  assert.throws(() =>
    addProgram([], { ...roster, members: [roster.members[1], roster.members[1]] })
  )
  assert.throws(() =>
    addProgram([], {
      ...roster,
      members: roster.members.map((m) => ({ ...m, existingId: 'unreviewed' })),
    })
  )
})

test('List evidence alone creates no employer or work link', () => {
  const people: Person[] = []
  const directory = addProgram(people, roster)
  assert.equal(people.length, 2)
  assert.equal(directory.excluded, 1)
  assert.ok(!('excludedStaff' in directory))
  assert.equal(people[0].builder?.links[0].confirmation, 'https://example.org/one')
  assert.equal(people[1].builder?.links[0].role, 'List only')
  assert.ok(
    people.every(
      (p) => p.org === 'Affiliation unlisted' && p.claims.every((c) => c.kind === 'Achievement')
    )
  )
})

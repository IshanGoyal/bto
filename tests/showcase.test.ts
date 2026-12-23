import test from 'node:test'
import assert from 'node:assert/strict'
import { showcase } from '../server/showcase'

const example = {
  field: 'ai',
  kind: 'Paper',
  title: 'Example paper',
  url: 'https://example.org/paper',
  team: 'Example lab',
  notes: 'private notes',
  members: [
    {
      id: 'one',
      name: 'A. Example',
      role: 'Author',
      photo: { path: 'private photo' },
      accounts: ['private account'],
      credits: [{ title: 'private work' }],
      priority: 'private ranking',
    },
  ],
} as const
const work = { ...example, members: [...example.members] }

test('The preview includes only explicitly published fields and deduplicates authors', () => {
  const preview = showcase([work, { ...work, title: 'Another paper' }])
  assert.equal(preview.people.length, 1)
  assert.equal(preview.people[0].credits.length, 2)
  assert.equal(preview.companies.length, 1)
  assert.deepEqual(preview.sources, [])
  assert.doesNotMatch(JSON.stringify(preview), /private/)
})

test('The preview rejects a catalog, excessive samples and invalid records', () => {
  assert.throws(() => showcase({ people: [] } as never))
  assert.throws(() => showcase(Array(13).fill(work)))
  const members = Array.from({ length: 25 }, (_, i) => ({ ...work.members[0], id: String(i) }))
  assert.throws(() => showcase([{ ...work, members }]))
  assert.throws(() => showcase([{ ...work, url: 'file:///private' }]))
  assert.throws(() => showcase([{ ...work, title: { private: true } as never }]))
  assert.throws(() =>
    showcase([work, { ...work, members: [{ ...work.members[0], name: 'Changed' }] }])
  )
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcileAccounts } from '../src/accounts'
import { reconcileProfiles } from '../server/identities'
import type { Person } from '../src/types'

test('One account per handle, one membership per list, namesakes kept separate', () => {
  const allowed = new Set(['1', '2'])
  const r = { handle: ' @Example ', name: 'Alex', sources: ['1', '1'] }
  const result = reconcileAccounts(
    [r, { ...r, handle: 'example', sources: ['2'] }, { ...r, handle: 'example2' }],
    allowed
  )
  assert.deepEqual(result, [
    { name: 'Alex', handle: 'example', sources: ['1', '2'] },
    { name: 'Alex', handle: 'example2', sources: ['1'] },
  ])
  for (const raw of [
    undefined,
    [],
    [null],
    [{ ...r, handle: '@bad/link' }],
    [{ ...r, sources: ['unexpected'] }],
  ])
    assert.throws(() => reconcileAccounts(raw, allowed))
})

function person(id: string, name = 'Alex Example'): Person {
  return {
    id,
    name,
    aliases: [],
    sectors: [],
    kind: 'Engineer',
    org: 'Example',
    role: 'Engineer',
    shaper: [],
    claims: [
      {
        kind: 'Project',
        title: id,
        source: 'Project',
        url: 'https://example.org/' + id,
        detail: 'Project credit',
        captured: '2026-01-01',
        role: 'Contributor',
        skills: [],
      },
    ],
  }
}
test('Reviewed identities keep the chosen profile, credits and old links without joining namesakes', () => {
  const review = {
    pairs: [
      {
        source: 'a',
        target: 'b',
        name: 'Alex Example',
        reason: 'Identical public project profile',
      },
    ],
    handles: { example: 'a' },
  }
  const people = new Map(['a', 'b', 'c'].map((id) => [id, person(id)]))
  const redirects = reconcileProfiles(people, review, new Set(['b']))
  assert.equal(redirects.get('a'), 'b')
  assert.deepEqual([...people.keys()], ['b', 'c'])
  assert.deepEqual(
    people.get('b')!.claims.map((c) => c.title),
    ['b', 'a']
  )
  assert.deepEqual(people.get('b')!.aliases, ['example'])
  for (const stale of [true, false]) {
    const records = new Map([
      ['a', person('a', stale ? 'Someone Else' : 'Alex Example')],
      ['b', person('b')],
    ])
    assert.equal(reconcileProfiles(records, review, new Set(stale ? [] : ['a'])).size, 0)
    assert.equal(records.size, 2)
  }
})

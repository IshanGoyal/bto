import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexDirectory, searchDirectory, workKey, type PublicCredit } from '../src/directory'
import { guestIndex } from '../server/guest-search'

function directory(...credits: PublicCredit[]) {
  return {
    sectors: [],
    sources: [],
    companies: [],
    people: ['a', 'b'].map((id) => ({ id, name: id, teams: [], fields: [], tags: [], credits })),
  }
}
test('Merged networks retain source links and accept legacy project IDs without duplicate rows', () => {
  const credits: PublicCredit[] = [
    {
      kind: 'Project',
      title: 'Rust compiler',
      role: 'Maintainer',
      url: 'https://rust-lang.org/governance/teams/compiler/',
    },
    {
      kind: 'Project',
      title: 'Rust repository',
      role: 'Contributor · 9 commits',
      url: 'https://github.com/rust-lang/rust/commits?author=a',
    },
    {
      kind: 'Project',
      title: 'Porto',
      role: 'Contributor · 5 commits',
      url: 'https://github.com/ithacaxyz/porto/commits?author=a',
    },
    {
      kind: 'Project',
      title: 'Porto Relay',
      role: 'Contributor · 4 commits',
      url: 'https://github.com/ithacaxyz/relay/commits?author=a',
    },
  ]
  const d = directory(...credits)
  const ix = indexDirectory(d)
  assert.deepEqual(
    ix.networks.map((g) => g.name),
    ['Porto', 'Rust']
  )
  for (const c of credits) {
    assert.equal(searchDirectory(ix, '', '', '', workKey(c)).rows.length, 2)
    assert.equal(ix.groups.get(workKey(c))?.ids.length, 2)
  }
  const { query } = guestIndex(d)
  assert.deepEqual(
    query(new URLSearchParams('view=Profile&id=a')).profile?.credits.map((c) => c.url),
    credits.map((c) => c.url)
  )
})
test('Separate classes share a community while list-only and company evidence stay on profiles', () => {
  const d = directory(
    {
      kind: 'Achievement',
      title: 'Thiel Fellows',
      role: 'Thiel Fellow',
      url: 'https://example.org/2025',
    },
    {
      kind: 'Project',
      title: 'Blueberry',
      org: 'Instacart',
      role: 'Contributor',
      url: 'https://example.org/b',
    },
    {
      kind: 'Project',
      title: 'Universal-1 multilingual speech recognition',
      org: 'AssemblyAI',
      role: 'Contributor',
      url: 'https://example.org/u1',
    },
    {
      kind: 'Project',
      title: 'Universal-2 speech recognition and transcript formatting',
      org: 'AssemblyAI',
      role: 'Contributor',
      url: 'https://example.org/u2',
    },
    { kind: 'Achievement', title: 'Z Fellows', role: 'List only', url: 'https://example.org/list' }
  )
  d.people[1].credits = [
    { ...d.people[0].credits[0], url: 'https://example.org/2026' },
    ...d.people[0].credits.slice(1),
  ]
  const ix = indexDirectory(d)
  assert.deepEqual(
    ix.networks.map((g) => g.name),
    ['Thiel Fellows']
  )
  assert.equal(searchDirectory(ix, 'Blueberry').rows.length, 2)
  assert.equal(searchDirectory(ix, 'Universal').rows.length, 2)
  assert.equal(searchDirectory(ix, '', '', '', 'thiel').rows.length, 2)
})

import { directoryParams } from '../src/routes'
test('Prior product URLs open company evidence and retain the selected person', () => {
  const params = directoryParams(
    new URL(
      'https://p99.fyi/people?group=https://www.assemblyai.com/research/universal-1%7Cuniversal+1&id=a'
    )
  )
  assert.equal(params.get('team'), 'AssemblyAI')
  assert.equal(params.get('q'), 'Universal-1 multilingual speech recognition')
  assert.equal(params.get('id'), 'a')
  assert(!params.has('group'))
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guestIndex } from '../server/guest-search'
import type { Directory } from '../src/directory'

function fixture() {
  const people = Array.from({ length: 44 }, (_, i) => ({
    id: 'p' + i,
    name: 'Guest ' + i,
    org: 'Example',
    role: 'Designer',
    fields: ['art'],
    teams: ['Example'],
    tags: [],
    credits: [
      {
        kind: 'Project' as const,
        title: 'Illustration',
        role: 'Artist',
        url: 'https://example.org/art',
        org: 'Example',
        roleProof: { title: 'confidential', url: 'https://example.org/private' },
      },
    ],
    founder: { summary: 'confidential', evidence: {}, reviewed: '2026-12-23' },
    activeFounder: true,
    readiness: { project: 0 },
    notes: 'confidential',
    photo: {
      path: '/pfp/aaaaaaaaaaaaaaaa.webp',
      src: 'https://example.org/art',
      extra: 'confidential',
    },
  }))
  return {
    people,
    companies: [{ name: 'Example', sector: 'art', focus: 'Art', aliases: [] }],
    sectors: [{ id: 'art', name: 'Art' }],
    sources: [],
  } satisfies Directory
}
test('Guest pages cap public rows and never serialize review, proof or workspace fields', () => {
  const { query, photos } = guestIndex(fixture())
  const first = query(new URLSearchParams('view=People&team=Example&limit=5000'))
  assert.equal(first.people?.length, 35)
  assert.equal(first.total, 44)
  const rest = query(new URLSearchParams('view=People&offset=35'))
  assert.equal(rest.people?.length, 9)
  assert.equal(new Set([...first.people!, ...rest.people!].map((p) => p.id)).size, 44)
  assert(photos.has('/api/v1/portrait?file=aaaaaaaaaaaaaaaa.webp'))
  for (const args of [
    'view=People',
    'view=Suggest&q=Guest',
    'view=Profile&id=p2',
    'view=Networks',
    'view=Companies',
  ]) {
    const data = query(new URLSearchParams(args))
    assert.doesNotMatch(
      JSON.stringify(data),
      /confidential|roleProof|readiness|founder|activeFounder|notes|basis/
    )
  }
  assert.equal(query(new URLSearchParams('view=Profile&id=owner-only')).profile, null)
})

test('Network pages separate publications and sort all kinds by distinct people before paging', () => {
  const data: Directory = fixture()
  for (const [i, person] of data.people.entries()) {
    person.credits = i < 3 ? person.credits : []
    for (let n = 0; n < 14; n++) {
      if (i < 16 - n) {
        const paper = {
          kind: 'Paper' as const,
          title: 'Test paper ' + n,
          url: 'https://example.org/' + n,
          role: 'Author',
        }
        person.credits.push(paper, paper)
      }
    }
  }
  const { query } = guestIndex(data)
  const page = (q = '') => query(new URLSearchParams('view=Networks&page=1' + q)).networkPage!
  assert.deepEqual(page().counts, { groups: 1, publications: 14, all: 15 })
  assert.equal(page().rows[0].name, 'Illustration')
  const first = page('&type=all')
  assert.equal(first.rows.length, 12)
  assert.equal(first.rows[0].count, 16)
  assert.equal(first.pages, 2)
  const second = query(new URLSearchParams('view=Networks&type=all&page=2')).networkPage!
  const rows = [...first.rows, ...second.rows]
  assert.equal(new Set(rows.map((x) => x.id)).size, 15)
  assert.ok(rows.every((x, i) => !i || x.count <= rows[i - 1].count))
  assert.equal(page('&q=paper').total, 14)
  assert.equal(page('&type=groups&q=paper').total, 0)
  assert.equal(page('&type=publications').total, 14)
  assert.ok(!JSON.stringify(first).includes('"ids"'))
})

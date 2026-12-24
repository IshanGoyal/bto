import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../server/cloud'
import { normalizeDirectory, reviewedDirectory } from '../src/reviewed-directory'
import type { Directory } from '../src/directory'

test('Private profile routes reject signed-out requests, including direct handler URLs', async () => {
  const serve = handler()
  for (const route of ['directory', 'owner-reviews', 'photo', 'public-work']) {
    for (const url of ['/api/v1/' + route, '/api/bto?route=' + route]) {
      const headers = new Map()
      const response = {
        statusCode: 200,
        setHeader: (key: string, v: string) => headers.set(key, v),
        end: () => {},
      }
      await serve({ url, method: 'GET', headers: { host: 'example.test' } } as any, response as any)
      assert.equal(response.statusCode, 401, url)
      assert.equal(headers.get('Cache-Control'), 'private, no-store')
    }
  }
})

test('Review updates retain prior records, reject conflicting identities, and normalize old evidence', () => {
  const previous = {
    id: 'one',
    name: 'One',
    credits: [{ title: 'Work' }],
    basis: { execution: 3, repeat: 1 },
  }
  const base = { people: [previous] } as unknown as Directory
  const normalized = normalizeDirectory(base)
  assert.equal(normalized.people[0].basis?.execution, 'release')
  assert.equal(normalized.people[0].basis?.repeat, 'supporting')
  const extra = { ...normalized.people[0], id: 'two', name: 'Two' }
  assert.equal(reviewedDirectory(normalized, [extra]).people.length, 2)
  assert.throws(() => reviewedDirectory(normalized, [extra, extra]))
  assert.throws(() => reviewedDirectory(normalized, [{ ...extra, id: 'one' }]))
  assert.equal(previous.basis.execution, 3)
})

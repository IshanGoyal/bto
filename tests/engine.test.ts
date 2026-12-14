import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { authorized, login, sessionCookie } from '../server/auth'
import { Store } from '../server/store'
import { hydrate, snapshot } from '../server/snapshot'
import { brief } from '../server/brief'
import { checkText } from '../server/watch'

test('Access keys are verified and sessions are host scoped', async () => {
  const key = randomBytes(24).toString('hex')
  process.env.BTO_KEY_SHA256 = createHash('sha256').update(key).digest('hex')
  process.env.BTO_SESSION_SECRET = randomBytes(36).toString('hex')
  assert.equal(await login({ key: 'invalid' }, 'example.invalid'), undefined)
  const cookie = sessionCookie(await login({ key }, 'example.invalid'))
  assert.ok(await authorized(cookie, 'example.invalid'))
  assert.ok(!(await authorized(cookie, 'other.invalid')))
  assert.ok(!(await authorized(sessionCookie(), 'example.invalid')))
  assert.match(cookie, /HttpOnly/)
})
test('Private snapshots can restore an isolated index and personalized brief', async () => {
  const s = new Store(undefined, ':memory:')
  const id = s.people[0].id
  s.change({ action: 'mark', id, note: 'Demo private note', watch: true })
  const copy = new Store(undefined, ':memory:', true)
  hydrate(copy, JSON.parse(JSON.stringify(snapshot(s))))
  assert.equal(copy.saved().marks[id].note, 'Demo private note')
  assert.ok(brief(copy).personalized)
  assert.ok(brief(copy).picks.every((p) => p.id !== id))
  assert.equal((await copy.search({ q: 'Demo private note' })).total, 0)
  assert.equal(copy.people.length, s.people.length)
  s.db.close()
  copy.db.close()
})
test('A mention on a page stays separate from verification', () => {
  assert.equal(
    checkText(
      '<section>Alex Example of Demo Company</section>',
      'Alex Example',
      'Demo Company',
      []
    ),
    'Both names found'
  )
  assert.equal(
    checkText(
      '<section>Alex Example</section><footer>Demo Company</footer>',
      'Alex Example',
      'Demo Company',
      []
    ),
    'Review page'
  )
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { SignJWT, generateKeyPair, exportJWK } from 'jose'
import { authorized, login, sessionCookie } from '../server/auth'
import { Store } from '../server/store'
import { hydrate, snapshot } from '../server/snapshot'
import { brief } from '../server/brief'
import { checkText } from '../server/watch'

test('Only verified Google owner credentials mint host-scoped sessions', async (t) => {
  const host = 'example.invalid'
  const key = randomBytes(24).toString('hex')
  process.env.BTO_KEY_SHA256 = createHash('sha256').update(key).digest('hex')
  process.env.BTO_SESSION_SECRET = randomBytes(36).toString('hex')
  process.env.BTO_GOOGLE_CLIENT_ID = 'demo-client'
  process.env.BTO_OWNER = 'owner@example.invalid'
  assert.equal(await login({ key } as object, host), undefined)
  const legacy = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setSubject('owner')
    .setIssuer('bto-private')
    .setAudience(host)
    .setExpirationTime('1h')
    .sign(Buffer.from(process.env.BTO_SESSION_SECRET))
  assert.equal(await authorized(sessionCookie(legacy), host), false)
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [jwk] }))
  async function token(email = 'owner@example.invalid', verified = true, aud = 'demo-client') {
    return new SignJWT({ email, email_verified: verified })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setSubject('test-owner')
      .setAudience(aud)
      .setIssuedAt()
      .setIssuer('https://accounts.google.com')
      .setExpirationTime('5m')
      .sign(privateKey)
  }
  for (const credential of [
    'invalid',
    await token('other@example.invalid'),
    await token(undefined, false),
    await token(undefined, true, 'other-client'),
  ]) {
    assert.equal(await login({ credential }, host), undefined)
  }
  const cookie = sessionCookie(await login({ credential: await token() }, host))
  assert.ok(await authorized(cookie, host))
  assert.ok(!(await authorized(cookie, 'other.invalid')))
  assert.ok(!(await authorized(sessionCookie(), host)))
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

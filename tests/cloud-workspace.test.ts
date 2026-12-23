import { dateInLA } from '../src/daily'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { test, type TestContext } from 'node:test'
import { BlobPreconditionFailedError } from '@vercel/blob'
import { cookieName } from '../server/auth'
import { SignJWT } from 'jose'
import { handler, Workspace, type Persistence } from '../server/cloud'
import { snapshot, type Snapshot } from '../server/snapshot'
import { Store, type Catalog } from '../server/store'

const catalog: Catalog = {
  updated: '2026-01-01',
  sources: [],
  sectors: [],
  people: ['one', 'two'].map((id) => ({
    id,
    name: 'Example ' + id,
    role: 'Author',
    org: 'Example',
    kind: 'Contributor',
    aliases: [],
    sectors: [],
    shaper: [],
    claims: [
      {
        kind: 'Project',
        title: 'Example ' + id,
        role: 'Author',
        source: 'Example',
        detail: 'Original',
        skills: [],
        captured: '2026-01-01',
        url: 'https://example.org/' + id,
      },
    ],
  })),
}

// Each worker owns an isolated SQLite database. Only serialized snapshots are shared.
function fixture(t: TestContext) {
  const environment = process.env
  process.env = { BTO_CLOUD: '1' }
  const stores: Store[] = []
  t.after(() => {
    process.env = environment
    for (const s of stores) if (s.db.open) s.db.close()
  })
  const createStore = () => {
    const store = new Store(catalog, ':memory:', true)
    store.warm = async () => {}
    stores.push(store)
    return store
  }
  let revision = 1
  let state: Snapshot = { schema: 1, personal: {}, events: [], merges: [], history: [] }
  const backups: Snapshot[] = []
  const db: Persistence = {
    async load(previous) {
      if (previous !== String(revision))
        return { state: structuredClone(state), etag: String(revision) }
    },
    async save(next, previous) {
      if (previous !== String(revision)) throw new BlobPreconditionFailedError()
      state = JSON.parse(JSON.stringify(next))
      return String(++revision)
    },
    async backup(next) {
      backups.push(structuredClone(next))
    },
  }
  return { db, backups, worker: () => new Workspace(db, createStore) }
}

test('Private routes reject unsigned and cross-origin requests before reading the workspace', async (t) => {
  const { db, worker } = fixture(t)
  const read = t.mock.method(db, 'load')
  const handle = handler(worker())
  for (const [method, route, expected] of [
    ['GET', 'brief', 401],
    ['GET', 'profile?id=one', 401],
    ['GET', 'companies', 401],
    ['GET', 'builders', 401],
    ['GET', 'program-lists', 401],
    ['GET', 'audit', 401],
    ['GET', 'stats', 401],
    ['GET', 'directory', 401],
    ['GET', 'public-work', 401],
    ['GET', 'photo?file=1234567890abcdef.webp', 401],
    ['GET', 'saved', 401],
    ['GET', 'cron', 401],
    ['POST', 'change', 403],
  ] as const) {
    const request = Object.assign(new IncomingMessage(new Socket()), {
      method,
      url: '/api/v1/' + route,
      headers: { host: 'bto.test', origin: 'https://other.test', 'x-bto': '1' },
    })
    const response = new ServerResponse(request)
    await handle(request, response)
    assert.equal(response.statusCode, expected)
    assert.equal(response.getHeader('Cache-Control'), 'private, no-store')
  }
  assert.equal(read.mock.callCount(), 0)
})

test('A cold worker restores edits, merge history, tips and private notes', async (t) => {
  const { worker } = fixture(t)
  const saved = await worker().access((s) => {
    s.change({ action: 'mark', id: 'one', note: 'Test note', watch: true })
    s.change({ action: 'tip', id: 'one', text: 'Test tip', url: 'https://example.org/tip' })
    s.change({
      action: 'correct',
      id: 'one',
      index: 0,
      detail: 'Updated',
      url: 'https://example.org/edit',
    })
    s.change({ action: 'merge', id: 'two', target: 'one' })
    return snapshot(s)
  }, true)
  assert.ok(!('version' in saved.personal))
  assert.equal(saved.history.length, 1)
  await worker().access((s) => {
    assert.deepEqual(snapshot(s), saved)
    assert.equal(s.profile('one').person.claims[0].detail, 'Updated')
    assert.ok(!s.ids.has('two'))
    assert.equal(s.saved().marks.one.note, 'Test note')
    assert.equal(s.saved().leads[0].text, 'Test tip')
  })
})

test('A conflicting write returns 409 and discards the losing edit before retry', async (t) => {
  const { db, worker } = fixture(t)
  const first = worker()
  const other = worker()
  const save = db.save
  // A second worker commits after the request read its snapshot but before the write.
  t.mock.method(db, 'save', async (next: Snapshot, etag?: string) => {
    db.save = save
    await other.access((s) => s.change({ action: 'mark', id: 'one', note: 'Winner' }), true)
    return save(next, etag)
  })
  const host = 'bto.test'
  process.env.BTO_SESSION_SECRET = 'test-only'.repeat(6)
  const cookie =
    cookieName +
    '=' +
    (await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('bto-google-owner-v1')
      .setAudience(host)
      .setSubject('owner')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(Buffer.from(process.env.BTO_SESSION_SECRET)))
  const request = Object.assign(new IncomingMessage(new Socket()), {
    method: 'POST',
    url: '/api/v1/change',
    headers: { host, origin: 'https://' + host, 'x-bto': '1', cookie },
    body: { action: 'mark', id: 'one', note: 'Lost edit' },
  })
  const response = new ServerResponse(request)
  t.mock.method(console, 'error', () => {})
  await handler(first)(request, response)
  assert.equal(response.statusCode, 409)
  assert.equal(response.getHeader('Cache-Control'), 'private, no-store')
  assert.equal(await first.access((s) => s.saved().marks.one.note), 'Winner')
  await first.access((s) => s.change({ action: 'mark', id: 'one', watch: true }), true)
  assert.deepEqual(await worker().access((s) => s.saved().marks.one), {
    note: 'Winner',
    watch: true,
    interestSince: dateInLA(),
  })
})

test('A missing or incompatible remote snapshot cannot overwrite a known workspace', async (t) => {
  const { db, worker } = fixture(t)
  const active = worker()
  await active.access((s) => s.change({ action: 'mark', id: 'one', pinned: true }), true)
  const commit = t.mock.method(db, 'save')
  const read = t.mock.method(db, 'load', async () => null)
  const edit = () =>
    active.access((s) => s.change({ action: 'mark', id: 'one', pinned: false }), true)
  await assert.rejects(edit, /Missing workspace/)
  read.mock.restore()
  const incompatible = t.mock.method(db, 'load', async () => ({
    state: { schema: 2 },
    etag: 'new',
  }))
  await assert.rejects(edit, /Unknown workspace snapshot version/)
  incompatible.mock.restore()
  assert.equal(commit.mock.callCount(), 0)
  assert.equal(await active.access((s) => s.saved().marks.one.pinned), true)
})

test('A second daily request skips polling while another worker owns the refresh lock', async (t) => {
  const { worker, backups } = fixture(t)
  const poll = t.mock.method(globalThis, 'fetch', async () => new Response('offline'))
  const refresh = { running: true, started: new Date().toISOString(), checked: 1, errors: [] }
  await worker().access((s) => s.put('refresh', refresh), true)
  assert.deepEqual(await worker().runDaily(), { running: true })
  assert.equal(poll.mock.callCount(), 0)
  assert.equal(backups.length, 0)
  assert.deepEqual(await worker().access((s) => s.get('refresh', null)), refresh)
})

test('A daily retry reclaims an expired lock, preserves concurrent edits and backs up the result', async (t) => {
  const { worker, backups } = fixture(t)
  const daily = worker()
  const phone = worker()
  const started = new Date(Date.now() - 11 * 60000).toISOString()
  const url = 'https://example.org/old'
  const id = createHash('sha256').update(url).digest('hex').slice(0, 20)
  await daily.access((s) => {
    s.put('refresh', { started, running: true, checked: 0, errors: [] })
    s.event({ id, url, text: 'Earlier headline', status: 'open', observed: started })
  }, true)
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    if (input === 'https://openai.com/news/rss.xml') {
      await phone.access((s) => {
        s.change({ action: 'mark', id: 'one', note: 'Saved during refresh' })
        s.change({ action: 'review', id })
      }, true)
      const items = [url, 'https://example.org/new'].map(
        (link) =>
          `<item><title>Example joins Example Labs</title><link>${link}</link><pubDate>${started}</pubDate></item>`
      )
      return new Response('<rss><channel>' + items.join('') + '</channel></rss>')
    }
    return new Response('<rss><channel></channel></rss>')
  })
  const result = await daily.runDaily()
  assert.ok('checked' in result && result.checked > 0)
  assert.equal(backups.length, 1)
  await worker().access((s) => {
    assert.equal(s.get<{ running: boolean }>('refresh', { running: true }).running, false)
    assert.equal(s.saved().marks.one.note, 'Saved during refresh')
    assert.equal(s.saved().leads.find((l) => l.id === id)?.status, 'dismissed')
    assert.equal(s.saved().leads.find((l) => l.url === 'https://example.org/new')?.status, 'open')
    const current = snapshot(s)
    assert.ok(result.verifiedAt)
    assert.equal(current.personal['last-backup'], result.verifiedAt)
    delete current.personal['last-backup']
    assert.deepEqual(current, backups[0])
  })
})

test('Backup failure releases the lock and retains the last verified backup date', async (t) => {
  const { db, worker, backups } = fixture(t)
  const previous = '2026-01-01T00:00:00.000Z'
  const daily = worker()
  await daily.access((s) => s.put('last-backup', previous), true)
  t.mock.method(globalThis, 'fetch', async () => new Response('<rss><channel/></rss>'))
  const failed = t.mock.method(db, 'backup', async () => {
    throw Error('Simulated storage error')
  })
  await assert.rejects(daily.runDaily(), /Simulated storage error/)
  await worker().access((s) => {
    assert.equal(s.get('last-backup', ''), previous)
    const report = s.get('refresh', { running: true, errors: [] })
    assert.equal(report.running, false)
    assert.ok(report.errors.length)
  })
  failed.mock.restore()
  await daily.runDaily()
  assert.equal(backups.length, 1)
  assert.notEqual(await worker().access((s) => s.get('last-backup', '')), previous)
})

test('Paper feeds require the owner session and refreshes require the schedule key', async (t) => {
  const { db, worker } = fixture(t)
  const privateRead = t.mock.method(db, 'load')
  const load = t.mock.fn(async () => ({ asOf: dateInLA(), works: [] }))
  const refresh = t.mock.fn(async () => ({ asOf: dateInLA(), works: 1 }))
  const handle = handler(worker(), { load, refresh })
  const saved = process.env.CRON_SECRET
  process.env.CRON_SECRET = 'test-job-key'
  t.after(() => {
    if (saved === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = saved
  })
  async function get(route: string, authorization = '', cookie = '') {
    const request = Object.assign(new IncomingMessage(new Socket()), {
      method: 'GET',
      url: '/api/v1/' + route,
      headers: { host: 'example.test', authorization, cookie },
    })
    const response = new ServerResponse(request)
    await handle(request, response)
    return response
  }
  const secret = process.env.BTO_SESSION_SECRET
  process.env.BTO_SESSION_SECRET = 'fixture-'.repeat(6)
  t.after(() => {
    if (secret === undefined) delete process.env.BTO_SESSION_SECRET
    else process.env.BTO_SESSION_SECRET = secret
  })
  const cookie =
    cookieName +
    '=' +
    (await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('bto-google-owner-v1')
      .setAudience('example.test')
      .setSubject('owner')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(Buffer.from(process.env.BTO_SESSION_SECRET)))
  assert.equal((await get('public-work')).statusCode, 401)
  assert.equal((await get('public-work', 'Bearer test-job-key')).statusCode, 401)
  assert.equal((await get('public-work', '', cookieName + '=invalid')).statusCode, 401)
  assert.equal((await get('session?route=directory')).statusCode, 401)
  assert.equal(load.mock.callCount(), 0)
  const owner = await get('public-work', '', cookie)
  assert.equal(owner.statusCode, 200)
  assert.equal(owner.getHeader('Cache-Control'), 'private, no-store')
  assert.equal(owner.getHeader('Vary'), 'Cookie')
  assert.equal((await get('photo?file=bad', '', cookie)).statusCode, 404)
  assert.equal((await get('public-refresh')).statusCode, 401)
  assert.equal(refresh.mock.callCount(), 0)
  const scheduled = await get('public-refresh', 'Bearer test-job-key')
  assert.equal(scheduled.statusCode, 200)
  assert.equal(scheduled.getHeader('Cache-Control'), 'private, no-store')
  assert.equal(refresh.mock.callCount(), 1)
  assert.equal(load.mock.callCount(), 1)
  assert.equal(privateRead.mock.callCount(), 0)
})

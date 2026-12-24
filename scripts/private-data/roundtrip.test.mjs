import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import Database from 'better-sqlite3'
import { digest, pack, unpack, validate } from './archive.mjs'
import { checkURL, download } from './transport.mjs'
import { root } from './safety.mjs'
import { reconcile } from './workspace.mjs'

test('Reconciliation preserves evidence, earliest sightings and decisions, and refuses ambiguity', () => {
  const mac = {
    schema: 1,
    personal: {
      marks: { a: { note: 'synthetic' } },
      fresh: [{ id: 'a', name: 'Example', claims: [{ url: 'https://example.invalid/1' }] }],
    },
    events: [
      { id: 'm', status: 'dismissed', observed: '2026-01-02' },
      { id: 's', status: 'open', observed: '2026-01-02' },
    ],
    merges: [],
    history: [],
  }
  const hosted = structuredClone(mac)
  hosted.events.shift()
  hosted.events[0].observed = '2026-01-01'
  hosted.events.push({ id: 'r', status: 'open', observed: '2026-01-03' })
  hosted.personal.fresh[0].claims.push({ url: 'https://example.invalid/2' })
  hosted.personal.fresh.push({ id: 'b', name: 'Sample', claims: [] })
  hosted.personal.devices = ['excluded']
  const merged = reconcile(mac, hosted)
  assert.equal(merged.personal.fresh.length, 2)
  assert.equal(merged.personal.fresh[0].claims.length, 2)
  assert.equal(merged.events.length, 3)
  assert.equal(merged.events[0].status, 'dismissed')
  assert.equal(merged.events[1].observed, '2026-01-01')
  assert.equal(merged.personal.devices, undefined)
  assert.equal(mac.events[1].observed, '2026-01-02')
  assert.equal(mac.personal.fresh[0].claims.length, 1)
  for (const change of [
    (s) => delete s.personal.marks.a,
    (s) => (s.personal.marks.a.note = 'different'),
    (s) => (s.events[0].status = 'dismissed'),
    (s) => (s.personal.fresh[0].name = 'unrelated'),
    (s) => s.personal.fresh[0].claims.shift(),
    (s) => s.events.push(s.events[0]),
    (s) => s.merges.push(['a', 'b', '2026-01-01', 1]),
  ]) {
    const bad = structuredClone(hosted)
    change(bad)
    assert.throws(() => reconcile(mac, bad))
  }
})

const marker = 'fixture-' + randomBytes(16).toString('hex')
const forbidden = 'excluded-' + randomBytes(16).toString('hex')
const quiet = (log) =>
  assert.ok(!log.includes(marker) && !log.includes(forbidden), 'Sensitive output')
const cli = ['--import', 'tsx', 'scripts/private-data/cli.mjs']
const randomId = () => randomBytes(16).toString('hex')
const privateSession = ['--private-session']
const mock = ['--mock']
function invoke(cwd, env, args, success = true) {
  const proc = spawnSync(process.execPath, [...cli, ...args], {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 45000,
  })
  quiet(proc.stderr + proc.stdout)
  if (success) {
    assert.equal(proc.status, 0, args[0] + ' ' + proc.stderr)
    return JSON.parse(proc.stdout)
  }
  assert.ok(
    proc.status > 0 && proc.stderr.includes('BTO private data:'),
    'Expected safe refusal from ' + args[0]
  )
}
async function app(cwd, env, id, fn) {
  const child = spawn(
    process.execPath,
    [...cli, 'dev', '--version', id, ...privateSession, '--port', '0'],
    { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  let err = ''
  child.stderr.on('data', (b) => {
    err += b
  })
  const timer = setTimeout(() => child.kill(), 30000)
  const ended = once(child, 'exit')
  try {
    const chunk = await Promise.race([once(child.stdout, 'data'), ended.then(() => null)])
    quiet(err)
    assert.ok(chunk, 'Private server failed ' + err)
    quiet(chunk[0].toString())
    const { loopback } = JSON.parse(chunk[0])
    const base = 'http://127.0.0.1:' + loopback
    const request = (route, body, headers = {}) =>
      fetch(base + route, {
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        headers: {
          ...(body && { Origin: base, 'Content-Type': 'application/json', 'X-BTO': '1' }),
          ...headers,
        },
      })
    const api = async (route, body) => {
      const result = await request('/api/v1/' + route, body)
      assert.equal(result.status, 200, route)
      return result.json()
    }
    await fn(request, api)
  } finally {
    clearTimeout(timer)
    child.kill()
    await ended
    quiet(err)
  }
}

test('Only the selected private blob URL is accepted', () => {
  process.env.BTO_DEV_STORE_ID = 'demostore'
  const id = randomId()
  const base = 'https://demostore.private.blob.vercel-storage.com/snapshots/' + id + '.bto'
  assert.doesNotThrow(() => checkURL(base, id))
  for (const url of [
    base.replace('.private.', '.public.'),
    base.replace('https', 'http'),
    base.replace('demostore', 'another'),
    base.replace(id, randomId()),
    base + '/extra',
    base.replace('https://', 'https://a@'),
  ])
    assert.throws(() => checkURL(url, id))
})

test('A private download fails closed on anonymous access, expiry or redirects', async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bto-grant-')))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const paths = { home: path.join(dir, 'private') }
  const file = path.join(dir, 'one.grant')
  const id = randomId()
  const env = process.env
  const before = { ...env }
  t.after(() => {
    for (const name of [
      'BTO_DEV_STORE_ID',
      'BTO_PRIVATE_URL_FILE',
      'BTO_MOCK_STORE',
      'BTO_DEV_BLOB_WRITE_TOKEN_FILE',
    ]) {
      if (before[name] === undefined) delete env[name]
      else env[name] = before[name]
    }
  })
  delete env.BTO_DEV_BLOB_WRITE_TOKEN_FILE
  delete env.BTO_MOCK_STORE
  env.BTO_DEV_STORE_ID = 'demostore'
  env.BTO_PRIVATE_URL_FILE = file
  const setExpiry = (expiry) => {
    const url = new URL(
      'https://demostore.private.blob.vercel-storage.com/snapshots/' + id + '.bto'
    )
    url.searchParams.set('vercel-blob-valid-until', String(expiry))
    for (const field of ['vercel-blob-delegation', 'vercel-blob-signature'])
      url.searchParams.set(field, randomId())
    fs.writeFileSync(file, url.toString(), { mode: 0o600 })
  }
  setExpiry(Date.now() + 600000)
  let calls = 0
  const fake = (anonymous) => async (url, options) => {
    calls++
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    return new Response('synthetic', { status: url.search ? 200 : anonymous })
  }
  for (const status of [200, 302, 500])
    await assert.rejects(download(paths, id, false, fake(status)))
  assert.equal(calls, 3)
  assert.equal((await download(paths, id, false, fake(403))).length, 9)
  assert.equal(calls, 5)
  setExpiry(Date.now() - 1000)
  await assert.rejects(download(paths, id, false, fake(403)))
  assert.equal(calls, 5)
})

test('Isolated WAL export, authenticated import, edits and rollback', async (t) => {
  assert.ok(
    !fs.existsSync('server/meetings.ts') &&
      fs.readFileSync('server/roles.json', 'utf8').trim() === '[]',
    'Use the clean code-only demo export for this test'
  )
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bto-synthetic-')))
  t.after(() => fs.rmSync(tmp, { force: true, recursive: true }))
  const mkdir = (d) => {
    fs.mkdirSync(d, { mode: 0o700 })
    return d
  }
  const local = mkdir(path.join(tmp, 'mac'))
  const demo = mkdir(path.join(tmp, 'demo'))
  const privateDir = mkdir(path.join(tmp, 'secrets'))
  const env = {
    PATH: process.env.PATH,
    HOME: tmp,
    TMPDIR: tmp,
    BTO_PRIVATE_HOME: path.join(tmp, 'local'),
    BTO_DATA_KEY_FILE: path.join(privateDir, 'binary.key'),
    BTO_MOCK_STORE: mkdir(path.join(privateDir, 'mock')),
  }
  const cloud = { ...env, BTO_PRIVATE_HOME: path.join(tmp, 'cloud') }
  for (const item of [
    'package.json',
    'tsconfig.json',
    'src',
    'server',
    'scripts/demo.mjs',
    'scripts/private-data',
  ])
    fs.cpSync(path.join(root, item), path.join(local, item), { recursive: true })
  for (const item of [
    'package.json',
    'tsconfig.json',
    'src',
    'server',
    'scripts/demo.mjs',
    'scripts/directory.ts',
    'scripts/private-data',
    'index.html',
    'vite.config.ts',
    'public/manifest.webmanifest',
    'public/sw.js',
    'public/wave.svg',
    'public/icon-180.png',
    'public/icon-192.png',
    'public/icon-512.png',
  ])
    fs.cpSync(path.join(root, item), path.join(demo, item), { recursive: true })
  for (const base of [local, demo])
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(base, 'node_modules'), 'dir')
  const runDemo = (...args) => {
    const result = spawnSync(process.execPath, args, {
      cwd: demo,
      env: cloud,
      encoding: 'utf8',
      timeout: 90000,
    })
    quiet(result.stdout + result.stderr)
    assert.equal(result.status, 0, 'Demo subprocess failed')
    return result.stdout
  }
  runDemo('scripts/demo.mjs')
  assert.equal(spawnSync(process.execPath, ['scripts/demo.mjs'], { cwd: local, env }).status, 0)
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64'
  )
  const imagePath = '/pfp/' + digest(image).slice(0, 16) + '.png'
  const portraits = mkdir(path.join(mkdir(path.join(local, 'public')), 'portraits'))
  fs.writeFileSync(path.join(portraits, 'fixture.png'), image)
  fs.writeFileSync(
    path.join(local, 'data', 'credits.json'),
    JSON.stringify({
      'Cedar Example': { path: '/portraits/fixture.png', src: 'https://example.invalid/fixture' },
    })
  )
  fs.writeFileSync(
    path.join(local, 'data', 'arfurgrok.json'),
    JSON.stringify({ checked: '2026-01-01', posts: [], apiCursor: forbidden, errors: [forbidden] })
  )
  const db = new Database(path.join(mkdir(path.join(local, '.local')), 'bto.sqlite'))
  t.after(() => {
    if (db.open) db.close()
  })
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA wal_autocheckpoint=0;
    CREATE TABLE personal(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE events(id TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE merges(id TEXT,target TEXT,at TEXT,active INTEGER);
    CREATE TABLE history(id TEXT,at TEXT,record TEXT);
    CREATE TABLE people(id TEXT);
    CREATE TABLE edges(person TEXT);
    CREATE TABLE sessions(id TEXT);
    PRAGMA wal_checkpoint(TRUNCATE);
  `)
  const put = (key, value) =>
    db.prepare('INSERT OR REPLACE INTO personal VALUES(?,?)').run(key, JSON.stringify(value))
  const mark = { note: marker, list: 'Synthetic', watch: true }
  const views = { demo: { q: 'Example', mode: 'Index', cols: ['role'] } }
  put('marks', { 'demo-0': mark })
  put('views', views)
  put('devices', { subscriptions: [forbidden] })
  put('tokens', { apiKey: forbidden })
  db.prepare('INSERT INTO sessions VALUES(?)').run(forbidden)
  const event = {
    id: 'sample',
    text: marker,
    status: 'open',
    observed: '2026-01-01',
    url: 'https://example.invalid/source',
    person: 'demo-0',
  }
  db.prepare('INSERT INTO events VALUES(?,?)').run(event.id, JSON.stringify(event))
  const mac = (...args) => invoke(local, env, args)
  const remote = (...args) => invoke(demo, cloud, args)
  const fail = (environment, ...args) =>
    invoke(environment === env ? local : demo, environment, args, false)
  const keyfile = env.BTO_DATA_KEY_FILE
  const flags = ['export', '--source', 'mac', '--reviewed']
  const exportVersion = () => mac(...flags, '--mac-only')
  const pull = (id) => remote('pull', '--version', id, ...mock, ...privateSession)
  const upload = (id) => mac('upload', '--version', id, ...mock)
  const mockFile = (id) => path.join(env.BTO_MOCK_STORE, id + '.bto')
  const dest = (id) => path.join(cloud.BTO_PRIVATE_HOME, 'imports', id)
  mac('keygen')
  fail(env, 'keygen')
  const status = mac('status')
  assert.equal(status.workspace.notes, 1)
  assert.equal(status.hosted.comparison, 'unknown')
  fail(env, ...flags)
  fail(env, 'export', '--source', 'mac', '--mac-only')
  const other = path.join(privateDir, 'comparison.gz')
  fs.writeFileSync(
    other,
    gzipSync(
      JSON.stringify({ schema: 1, personal: { marks: {} }, events: [], history: [], merges: [] })
    ),
    { mode: 0o600 }
  )
  const comparison = { ...env, BTO_HOSTED_SNAPSHOT_FILE: other }
  assert.equal(invoke(local, comparison, ['status']).hosted.comparison, 'different')
  invoke(local, comparison, flags, false)
  const mergeFlags = ['export', '--source', 'reconciled', '--reviewed']
  fail(env, ...mergeFlags)
  invoke(local, comparison, mergeFlags, false)
  invoke(local, comparison, [...mergeFlags, '--mac-only'], false)
  const mergedEvent = { ...event, id: 'second', status: 'dismissed' }
  fs.writeFileSync(
    other,
    gzipSync(
      JSON.stringify({
        schema: 1,
        personal: { marks: { 'demo-0': mark }, views, devices: [forbidden] },
        events: [mergedEvent],
        history: [],
        merges: [],
      })
    )
  )
  const plan = invoke(local, comparison, ['status', '--source', 'reconciled'])
  assert.equal(plan.reconciled.events, 2)
  const combined = invoke(local, comparison, mergeFlags)
  assert.equal(combined.counts.events, 2)
  assert.equal(combined.counts.notes, 1)
  assert.equal(mac('verify', '--version', combined.version).counts.events, 2)
  assert.equal(mac('status').workspace.events, 1)
  const first = mac(...flags, '--mac-only', '--include-photos')
  assert.equal(first.counts.photos, 1)
  const one = first.version
  assert.equal(first.counts.notes, 1)
  assert.equal(first.counts.views, 1)
  assert.ok(first.counts.shared > 0 && first.counts.people === 8 && first.counts.edges >= 16)
  const key = fs.readFileSync(keyfile)
  assert.equal(key.length, 32)
  assert.equal(fs.statSync(keyfile).mode & 0o777, 0o600)
  const file = path.join(env.BTO_PRIVATE_HOME, 'exports', one + '.bto')
  const bytes = fs.readFileSync(file)
  assert.ok(!bytes.includes(marker) && !bytes.includes(key))
  const decoded = unpack(bytes, one, key)
  const state = decoded.files['workspace.json']
  assert.ok(!JSON.stringify(decoded).includes(forbidden))
  assert.ok(state.personal.marks['demo-0'].note === marker && state.events[0].text === marker)
  assert.throws(() => unpack(bytes, randomId(), key))
  const checksumMismatch = pack(
    decoded.files,
    { sha256: {}, counts: {}, relationships: '' },
    one,
    key
  )
  assert.throws(() => unpack(checksumMismatch.bytes, one, key), /checksum failed/)
  assert.throws(() => validate({ ...decoded.files, 'photos.json': { '../photo.png': 'invalid' } }))
  assert.throws(() => validate({ ...decoded.files, '../escape': {} }))
  assert.throws(() => validate({ ...decoded.files, 'workspace.json': { ...state, schema: 2 } }))
  assert.throws(() =>
    validate({ ...decoded.files, 'workspace.json': { ...state, personal: { devices: [] } } })
  )
  assert.throws(() =>
    validate({
      ...decoded.files,
      'workspace.json': {
        ...state,
        personal: { marks: { id: { note: 'password=' + forbidden } } },
      },
    })
  )
  assert.throws(() =>
    unpack(
      pack(decoded.files, { schema: 99, counts: {}, relationships: '' }, one, key).bytes,
      one,
      key
    )
  )
  assert.equal(mac('verify', '--version', one).counts.notes, 1)
  fail(env, 'upload', '--version', one)
  upload(one)
  fail(env, 'upload', '--version', one, ...mock)
  const wrong = path.join(privateDir, 'wrong.key')
  fs.writeFileSync(wrong, randomBytes(32), { mode: 0o600 })
  const rejected = ['pull', '--version', one, ...mock, ...privateSession]
  fail({ ...cloud, BTO_DATA_KEY_FILE: wrong }, ...rejected)
  fail(cloud, 'pull', '--version', one, ...mock)
  fail(cloud, 'pull', '--version', '../escape', ...mock, ...privateSession)
  fail({ ...cloud, BTO_PRIVATE_HOME: path.join(root, 'dist', 'unsafe') }, ...rejected)
  fail({ ...cloud, BLOB_READ_WRITE_TOKEN: forbidden }, ...rejected)
  const bad = Buffer.from(bytes)
  bad[60] ^= 1
  fs.writeFileSync(mockFile(one), bad)
  fail(cloud, ...rejected)
  const miscount = pack(decoded.files, { counts: {}, relationships: '' }, one, key)
  fs.writeFileSync(mockFile(one), miscount.bytes)
  fail(cloud, ...rejected)
  assert.equal(fs.existsSync(dest(one)), false)
  fs.writeFileSync(mockFile(one), bytes)
  assert.deepEqual(pull(one).counts, first.counts)
  assert.equal(fs.statSync(path.join(dest(one), 'work.sqlite')).mode & 0o777, 0o600)
  assert.equal(remote('verify', '--imported', '--version', one).workingNotes, 1)
  fail(cloud, ...rejected)
  // Build and generate directory artifacts with the private settings present. Use
  // a new checkout so this test cannot replace an existing dist or directory.
  runDemo('node_modules/vite/bin/vite.js', 'build')
  const output = runDemo('--import', 'tsx', 'scripts/directory.ts')
  assert.match(output, /Private directory 8 people 2 companies/)
  const directory = JSON.parse(gunzipSync(fs.readFileSync(path.join(demo, '.cloud/owner/directory.json.gz'))))
  assert.equal(directory.people.length, 8)
  for (const asset of ['showcase.json', 'directory.json', 'directory.json.gz', 'pfp', 'guest-supplement.gz'])
    assert.equal(fs.existsSync(path.join(demo, '.cloud/public', asset)), false)
  await app(demo, cloud, one, async (request, api) => {
    assert.ok(Buffer.from(await (await request(imagePath)).arrayBuffer()).equals(image))
    const html = await request('/')
    assert.equal(html.status, 200)
    assert.ok(html.headers.get('content-security-policy').includes("connect-src 'self'"))
    assert.equal(html.headers.get('cache-control'), 'no-store')
    assert.equal((await api('session')).privateDevelopment, true)
    const saved = await api('saved')
    assert.ok(saved.marks['demo-0'].note === marker && saved.views.demo.q === 'Example')
    const result = await api('search', { q: 'Cedar Example' })
    assert.equal(result.rows[0].id, 'demo-0')
    const profile = await api('profile?id=demo-0')
    assert.ok(profile.branches.some((b) => b.people.some((p) => p.id === 'demo-2')))
    assert.equal(
      (await request('/api/v1/saved', undefined, { 'X-Forwarded-For': '127.0.0.1' })).status,
      403
    )
    assert.equal(
      (await request('/api/v1/change', { action: 'mark' }, { Origin: 'https://example.invalid' }))
        .status,
      403
    )
    for (const route of [
      '/sw.js',
      '/work.sqlite',
      '/api/v1/directory',
      '/api/v1/public-work',
      '/showcase.json',
    ])
      assert.equal((await request(route)).status, 404)
    for (const route of ['refresh', 'push', 'login', 'voice', 'import', 'backup'])
      assert.equal((await request('/api/v1/' + route, {})).status, 404)
    await api('change', { action: 'mark', id: 'demo-0', note: marker + '-edit' })
  })
  put('marks', { 'demo-0': { ...mark, note: marker + '-second' } })
  const second = exportVersion()
  assert.equal(second.counts.photos, 0)
  const two = second.version
  assert.notEqual(one, two)
  upload(two)
  pull(two)
  for (const [id, expected] of [
    [two, '-second'],
    [one, '-edit'],
  ])
    await app(demo, cloud, id, async (_, api) =>
      assert.ok((await api('saved')).marks['demo-0'].note === marker + expected)
    )
  assert.ok(
    JSON.parse(db.prepare("SELECT value FROM personal WHERE key='marks'").pluck().get())['demo-0']
      .note ===
      marker + '-second'
  )
  for (const dir of [env.BTO_PRIVATE_HOME, cloud.BTO_PRIVATE_HOME])
    assert.equal(
      fs.readdirSync(dir).some((n) => n.startsWith('.stage-')),
      false
    )
  assert.ok(fs.readFileSync(mockFile(one)).equals(bytes))
  assert.equal(remote('status').imports.length, 2)
  assert.equal(fs.existsSync(path.join(demo, '.local', 'bto.sqlite')), false)
  for (const name of ['dist', '.cloud/public', '.cloud/owner', 'data', 'public']) {
    const dir = path.join(demo, name)
    if (!fs.existsSync(dir)) continue
    for (const item of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!item.isFile()) continue
      const raw = fs.readFileSync(path.join(item.parentPath, item.name))
      quiet(raw)
      if (item.name.endsWith('.gz')) {
        quiet(gunzipSync(raw))
      }
    }
  }
})

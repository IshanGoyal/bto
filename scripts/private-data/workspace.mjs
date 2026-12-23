import fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { isDeepStrictEqual } from 'node:util'
import Database from 'better-sqlite3'
import { check, directory, readPrivate, root, separate, writeNew } from './safety.mjs'
import { digest, fingerprint, object, validate } from './archive.mjs'
import { hydrate } from '../../server/snapshot.ts'

const source = '.local/bto.sqlite'
const supplemental = [
  'profile-pictures.json',
  'profile-links.json',
  'rising-checks.json',
  'program-accounts.json',
]
const collections = ['reviews', 'scoringReviews', 'skipOutreach', 'established', 'priorFounders']
const allowed = ['marks', 'views', 'edits', 'fresh', 'readUpdates', 'formation', 'signal-feed']
const dbRead = (file) => new Database(file, { readonly: true, fileMustExist: true })
function fromDB(db) {
  const rows = (sql) => db.prepare(sql).raw().all()
  const personal = {}
  const read = db.prepare('SELECT value FROM personal WHERE key=?').pluck()
  for (const key of allowed) {
    const value = read.get(key)
    if (value !== undefined) personal[key] = JSON.parse(value)
  }
  return {
    schema: 1,
    personal,
    events: rows('SELECT value FROM events ORDER BY rowid').map(([value]) => JSON.parse(value)),
    merges: rows('SELECT id,target,at,active FROM merges ORDER BY rowid'),
    history: rows('SELECT id,at,record FROM history ORDER BY rowid'),
  }
}
const size = (x) => Object.keys(x || {}).length
function counts(state) {
  const { marks = {}, views = {}, edits = {}, fresh = [] } = state.personal
  const marked = Object.values(marks)
  return {
    notes: marked.filter((m) => m.note).length,
    marks: marked.length,
    lists: new Set(marked.map((m) => m.list).filter(Boolean)).size,
    views: size(views),
    edits: size(edits),
    discovery: size(fresh),
    events: state.events.length,
    merges: state.merges.length,
    history: state.history.length,
  }
}
function readHosted() {
  const file = process.env.BTO_HOSTED_SNAPSHOT_FILE
  if (!file) return
  const data = readPrivate(separate(file, process.env.BTO_PRIVATE_HOME || root))
  const other = JSON.parse(gunzipSync(data, { maxOutputLength: 256 * 1024 * 1024 }))
  check(
    other.schema === 1 &&
      object(other.personal) &&
      ['events', 'history', 'merges'].every((k) => Array.isArray(other[k]))
  )
  return other
}
function hosted(state, other) {
  if (!other) return { comparison: 'unknown' }
  const differences = allowed.filter(
    (k) => !isDeepStrictEqual(state.personal[k], other.personal[k])
  )
  for (const k of ['events', 'merges', 'history'])
    if (!isDeepStrictEqual(state[k], other[k])) differences.push(k)
  return {
    comparison: differences.length ? 'different' : 'matches supplied backup',
    differences,
    ...counts(other),
  }
}
// No common edit log exists between the two workspaces. A missing note could
// represent an intentional deletion. Never guess which user decision wins.
export function reconcile(mac, other) {
  check(
    other?.schema === 1 && mac.schema === 1,
    'Supply a trusted hosted snapshot for reconciliation'
  )
  const result = structuredClone(mac)
  for (const key of ['marks', 'views', 'edits', 'readUpdates']) {
    const empty = key === 'readUpdates' ? [] : {}
    check(
      isDeepStrictEqual(mac.personal[key] ?? empty, other.personal[key] ?? empty),
      'Personal decisions differ. Reconcile privately before export'
    )
  }
  for (const key of ['history', 'merges'])
    check(isDeepStrictEqual(mac[key], other[key]), 'Correction or merge history differs')
  for (const key of ['formation', 'signal-feed']) {
    const a = mac.personal[key],
      b = other.personal[key]
    check(
      a == null || b == null || isDeepStrictEqual(a, b),
      'Different feed checkpoints require review'
    )
    if (a == null && b != null) result.personal[key] = structuredClone(b)
  }
  function keyed(items) {
    const map = new Map()
    for (const item of items) {
      check(
        typeof item.id === 'string' && item.id && !map.has(item.id),
        'Missing or duplicate source ID'
      )
      map.set(item.id, item)
    }
    return map
  }
  // Only accept a superset of the cited work for the same person.
  const fresh = keyed(result.personal.fresh ?? [])
  for (const [id, remote] of keyed(other.personal.fresh ?? [])) {
    const prior = fresh.get(id)
    if (prior) {
      const { claims: localClaims, ...localPerson } = prior
      const { claims: remoteClaims, ...remotePerson } = remote
      check(isDeepStrictEqual(localPerson, remotePerson), 'Discovery profiles disagree')
      const contains = (whole, part) =>
        part.every((c) => whole.some((d) => isDeepStrictEqual(c, d)))
      if (contains(localClaims, remoteClaims)) continue
      check(contains(remoteClaims, localClaims), 'Discovery evidence differs. Review both sources')
    }
    fresh.set(id, structuredClone(remote))
  }
  result.personal.fresh = [...fresh.values()]
  const events = keyed(result.events)
  for (const [id, event] of keyed(other.events)) {
    const prior = events.get(id)
    if (prior) {
      const { observed: a, ...left } = prior
      const { observed: b, ...right } = event
      check(isDeepStrictEqual(left, right), 'Conflicting event or review decision')
      check(date(a) && date(b), 'Invalid observation date')
      if (Date.parse(a) <= Date.parse(b)) continue
    }
    events.set(id, structuredClone(event))
  }
  result.events = [...events.values()]
  return result
}
function indexed(db) {
  return {
    people: db.prepare('SELECT count(*) FROM people').pluck().get(),
    edges: db.prepare('SELECT count(*) FROM edges').pluck().get(),
  }
}
function json(file, fallback) {
  if (!fs.existsSync(file)) return fallback
  check(fs.lstatSync(file).isFile())
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}
function date(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null
}
export async function status(paths, combined = false) {
  const versions = (dir, regex) =>
    dir
      ? fs
          .readdirSync(dir)
          .filter((n) => regex.test(n))
          .map((n) => n.slice(0, 32))
          .sort()
      : []
  const result = {
    schema: 1,
    exports: versions(paths?.exports, /^[a-f0-9]{32}\.bto$/),
    imports: versions(paths?.imports, /^[a-f0-9]{32}$/),
  }
  if (!fs.existsSync(source)) {
    check(!combined, 'Mac SQLite source missing')
    return { ...result, source: 'No local SQLite source' }
  }
  check(fs.lstatSync(source).isFile())
  const db = dbRead(source)
  let state, local
  try {
    local = db.transaction(() => {
      state = fromDB(db)
      const refresh = JSON.parse(
        db.prepare("SELECT value FROM personal WHERE key='refresh'").pluck().get() || '{}'
      )
      const catalog = json('data/catalog.json', {}),
        companies = json('data/companies.json', {})
      return {
        ...result,
        source: 'Mac SQLite and catalog files',
        lastRefresh: date(refresh.finished),
        catalogUpdated: date(catalog.updated),
        companiesCaptured: date(companies.captured),
        indexed: indexed(db),
        workspace: counts(state),
        inputs: {
          baseProfiles: size(catalog.people),
          sectors: size(catalog.sectors),
          companies: size(companies.companies),
          companyProfiles: size(companies.people),
          profileLinks: size(json('data/profile-links.json')),
          pictureCredits: size(json('data/profile-pictures.json')),
          portraitCredits: size(json('data/credits.json')),
        },
      }
    })()
  } finally {
    db.close()
  }
  const other = readHosted()
  local.hosted = hosted(state, other)
  if (combined) {
    state = reconcile(state, other)
    local.source = 'Mac catalog and reconciled workspace'
    local.reconciled = counts(state)
  }
  const { Store, readCatalog } = await import('../../server/store.ts')
  const { programAccounts } = await import('../../server/accounts.ts')
  const catalog = readCatalog()
  const store = new Store(catalog, ':memory:', true)
  try {
    hydrate(store, state)
    const rebuilt = indexed(store.db)
    return {
      ...local,
      rebuilt: {
        ...rebuilt,
        companies: size(catalog.companies),
        programAccounts: programAccounts(store).length,
        shared: [...store.links.values()].filter((m) => m.length > 1).length,
      },
      countsDiffer: !isDeepStrictEqual(local.indexed, rebuilt),
    }
  } finally {
    store.db.close()
  }
}
// Check for concurrent edits to file-based inputs across the backup and catalog build.
function inputs() {
  const names = ['.local/program-accounts.json']
  for (const dir of ['data', 'server'])
    for (const name of fs.readdirSync(dir).sort())
      if (/\.(?:json|ts)$/.test(name)) names.push(dir + '/' + name)
  return fingerprint(
    names.map((name) => (fs.existsSync(name) ? [name, digest(fs.readFileSync(name))] : [name]))
  )
}
function cleanFeed(feed) {
  if (!feed) return
  delete feed.apiCursor
  delete feed.errors
}
async function copiedState(temp) {
  check(
    fs.lstatSync(source).isFile() && fs.realpathSync(source) === path.join(root, source),
    'Invalid Mac source'
  )
  const dest = path.join(temp, 'copy.sqlite')
  const db = dbRead(source)
  try {
    await db.backup(dest)
  } finally {
    db.close()
  }
  const copy = dbRead(dest)
  try {
    check(
      copy.pragma('quick_check', { simple: true }) === 'ok',
      'Source failed SQLite integrity check'
    )
    return fromDB(copy)
  } finally {
    copy.close()
  }
}
async function proof(store, files) {
  const people = store.people
  const state = files['workspace.json']
  check(people.length && isDeepStrictEqual(fromDB(store.db), state), 'Workspace recovery failed')
  const shared = [...store.links].filter(([, members]) => members.length > 1)
  const samples = shared.slice(0, 5).map(([branch, members]) => {
    const person = people[members[0]]
    const linked = store.profile(person.id).branches.find((b) => b.id === branch)
    check(
      linked?.people.some((r) => r.id === people[members[1]].id),
      'Relationship check failed'
    )
    return [person.id, branch, linked.people.map((row) => row.id)]
  })
  const example = people.find((p) => p.name && /^[a-zA-Z ]{3,}$/.test(p.name)) || people[0]
  const search = await store.search({ q: example.name, literal: true, limit: 100 })
  check(
    search.rows.some((r) => r.id === example.id) &&
      store.profile(example.id).person.id === example.id,
    'Profile or search check failed'
  )
  const edges = store.db
    .prepare('SELECT person,kind,target,source FROM edges ORDER BY person,kind,target,source')
    .raw()
    .all()
  const tallies = {
    ...indexed(store.db),
    ...counts(state),
    shared: shared.length,
    companies: size(store.catalog.companies),
    reviews: size(files['editorial.json'].reviews),
    programAccounts: size(files['program-accounts.json']),
    profileLinks: size(files['profile-links.json']),
    photos: size(files['photos.json']),
  }
  return { counts: tallies, relationships: fingerprint([samples, edges]) }
}
export async function collect(temp, { macOnly, photos, combined }) {
  const initial = inputs()
  const mac = await copiedState(temp)
  const other = readHosted()
  const comparison = hosted(mac, other)
  const state = combined ? reconcile(mac, other) : mac
  check(
    combined || comparison.comparison === 'matches supplied backup' || macOnly,
    'Hosted state unknown or different. Check data:status before explicitly choosing --mac-only'
  )
  cleanFeed(state.personal['signal-feed'])
  const { readCatalog, Store } = await import('../../server/store.ts')
  const { programAccounts } = await import('../../server/accounts.ts')
  const { ledgers } = await import('../../server/review-data.ts')
  const reviews = await import('../../server/founder-reviews.ts')
  const { indexedBiographies } = await import('../../server/alumni.ts')
  const editorial = { ledgers, indexedBiographies: [...indexedBiographies] }
  for (const k of collections) editorial[k] = [...reviews[k]]
  const catalog = readCatalog()
  cleanFeed(catalog.feed)
  const portraits = {}
  for (const person of catalog.people) {
    const original = person.photo?.path
    if (!original) continue
    if (!photos) {
      delete person.photo
      continue
    }
    check(/^\/portraits\/[\w-]+\.(?:jpg|png)$/.test(original))
    const file = 'public' + original
    check(fs.realpathSync(file) === path.join(root, file) && fs.lstatSync(file).isFile())
    const image = fs.readFileSync(file)
    const name = digest(image).slice(0, 16) + path.extname(file)
    person.photo = { ...person.photo, path: '/pfp/' + name }
    portraits[name] = image.toString('base64')
  }
  const store = new Store(structuredClone(catalog), ':memory:', true)
  try {
    hydrate(store, structuredClone(state))
    const files = {
      'catalog.json': catalog,
      'workspace.json': state,
      'editorial.json': editorial,
      'program-accounts.json': programAccounts(store).map(({ person, ...account }) => account),
      'profile-links.json': json('data/profile-links.json', {}),
      'rising-checks.json': json('data/rising-checks.json', []),
      'profile-pictures.json': {},
      'photos.json': portraits,
    }
    if (photos) {
      const pictures = json('data/profile-pictures.json', {})
      for (const entry of Object.values(pictures)) {
        check(/^[a-f0-9]{16}\.webp$/.test(entry.file))
        const file = 'public/pfp/' + entry.file
        check(fs.realpathSync(file) === path.join(root, file) && fs.lstatSync(file).isFile())
        if (!files['photos.json'][entry.file])
          files['photos.json'][entry.file] = fs.readFileSync(file, 'base64')
      }
      files['profile-pictures.json'] = pictures
    }
    check(initial === inputs(), 'Source files changed during export. Retry when idle')
    const values = JSON.parse(JSON.stringify(files))
    validate(values)
    return { files: values, proof: await proof(store, values), comparison: comparison.comparison }
  } finally {
    store.db.close()
  }
}
export async function restore(archive, temp, destination) {
  const { files, manifest } = archive
  const data = directory(path.join(temp, 'data'), true)
  for (const name of supplemental) writeNew(path.join(data, name), JSON.stringify(files[name]))
  // All relative file readers now see only the authenticated supplements.
  process.chdir(temp)
  const { ledgers } = await import('../../server/review-data.ts')
  const reviews = await import('../../server/founder-reviews.ts')
  const editorial = files['editorial.json']
  Object.assign(ledgers, editorial.ledgers)
  for (const key of collections) {
    const target = reviews[key]
    target.clear()
    for (const item of editorial[key]) {
      if (target instanceof Map) target.set(...item)
      else target.add(item)
    }
  }
  const { indexedBiographies } = await import('../../server/alumni.ts')
  indexedBiographies.clear()
  for (const url of editorial.indexedBiographies) indexedBiographies.add(url)
  const { Store } = await import('../../server/store.ts')
  const store = new Store(structuredClone(files['catalog.json']), ':memory:', true)
  try {
    hydrate(store, structuredClone(files['workspace.json']))
    const result = await proof(store, files)
    check(
      result.relationships === manifest.relationships &&
        isDeepStrictEqual(result.counts, manifest.counts),
      'Counts or relationships changed'
    )
    if (destination) {
      store.db.exec('CREATE TABLE snapshot_origin(version TEXT PRIMARY KEY)')
      store.db.prepare('INSERT INTO snapshot_origin VALUES (?)').run(manifest.version)
      const dbFile = path.join(destination, 'work.sqlite')
      check(!fs.existsSync(dbFile))
      await store.db.backup(dbFile)
      const copy = dbRead(dbFile)
      try {
        check(
          copy.pragma('quick_check', { simple: true }) === 'ok' &&
            isDeepStrictEqual(indexed(copy), indexed(store.db)) &&
            isDeepStrictEqual(fromDB(copy), files['workspace.json']),
          'Staged database did not verify'
        )
      } finally {
        copy.close()
      }
    }
  } finally {
    store.db.close()
  }
  return Store
}
export function workingStore(Store, archive, dir, readonly = false) {
  const file = path.join(dir, 'work.sqlite')
  for (const suffix of ['', '-shm', '-wal', '-journal']) {
    if (suffix && !fs.existsSync(file + suffix)) continue
    const stat = fs.lstatSync(file + suffix)
    check(
      stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid() && !(stat.mode & 0o077),
      'Unsafe working copy'
    )
  }
  const copy = dbRead(file)
  try {
    check(
      copy.pragma('quick_check', { simple: true }) === 'ok' &&
        copy.prepare('SELECT version FROM snapshot_origin').pluck().get() ===
          archive.manifest.version,
      'Wrong working copy'
    )
    if (readonly) {
      const memory = new Store(archive.files['catalog.json'], ':memory:', true)
      hydrate(memory, fromDB(copy))
      check(isDeepStrictEqual(indexed(memory.db), indexed(copy)), 'Working index counts differ')
      return memory
    }
  } finally {
    copy.close()
  }
  return new Store(archive.files['catalog.json'], file)
}

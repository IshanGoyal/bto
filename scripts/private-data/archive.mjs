import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { check, limit, versionId } from './safety.mjs'

const magic = Buffer.from('BTO-SNAPSHOT-1\n')
const maxPlain = 384 * 1024 * 1024
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const fingerprint = (value) => digest(JSON.stringify(value))
export const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export function shape(x, allowed, required = allowed) {
  check(
    object(x) &&
      Object.keys(x).every((k) => allowed.includes(k)) &&
      required.every((k) => Object.hasOwn(x, k))
  )
}
const names = [
  'catalog.json',
  'workspace.json',
  'editorial.json',
  'profile-links.json',
  'rising-checks.json',
  'program-accounts.json',
  'profile-pictures.json',
  'photos.json',
]
function screen(x, depth = 0) {
  check(depth < 60)
  if (typeof x === 'string') {
    check(
      !/(?:-----BEGIN [\w ]*PRIVATE KEY|vercel_blob_rw_|\bgh[pousr]_[\w]{25,}|\bsk-[\w-]{24,}|\bBearer\s+[\w.-]{12,}|https?:\/\/[^/\s]+:[^/\s]+@|[?&](?:token|access_token|key|api_key|sig|signature|vercel-blob-(?:signature|delegation)|x-amz-signature|x-goog-signature|authorization|presignature)=|\b(?:api[_ -]?key|password|secret|auth[_ -]?token)\s*[:=]\s*\S+)/i.test(
        x
      ),
      'Possible credential in data. Review locally'
    )
  } else if (Array.isArray(x)) {
    for (const entry of x) screen(entry, depth + 1)
  } else if (object(x)) {
    for (const [k, v] of Object.entries(x)) {
      check(
        !/^(?:__proto__|constructor|prototype|password|passphrase|.*secret|.*token|api[_-]?key|private[_-]?key|cookie|authorization|credentials?|sessions?|devices?|(?:push)?subscriptions?|p256dh|auth)$/i.test(
          k
        ),
        'Unsupported sensitive field'
      )
      screen(v, depth + 1)
    }
  }
}
export function validate(files) {
  shape(files, names)
  const catalog = files['catalog.json']
  check(
    object(catalog) &&
      typeof catalog.updated === 'string' &&
      Array.isArray(catalog.people) &&
      catalog.people.length &&
      Array.isArray(catalog.sectors) &&
      Array.isArray(catalog.sources)
  )
  shape(
    catalog,
    [
      'people',
      'sectors',
      'sources',
      'updated',
      'companies',
      'captured',
      'identities',
      'program',
      'monitorFormation',
      'feed',
    ],
    ['people', 'sectors', 'sources', 'updated']
  )
  const workspace = files['workspace.json']
  shape(workspace, ['schema', 'personal', 'events', 'merges', 'history'])
  check(
    workspace.schema === 1 &&
      Array.isArray(workspace.events) &&
      Array.isArray(workspace.merges) &&
      Array.isArray(workspace.history)
  )
  const personal = workspace.personal
  shape(
    personal,
    ['marks', 'views', 'edits', 'fresh', 'readUpdates', 'formation', 'signal-feed'],
    []
  )
  for (const table of ['marks', 'views', 'edits']) check(object(personal[table] ?? {}))
  for (const table of ['fresh', 'readUpdates']) check(Array.isArray(personal[table] ?? []))
  for (const feed of [catalog.feed, personal['signal-feed']])
    if (feed)
      shape(
        feed,
        ['posts', 'reported', 'reportedAt', 'withdrawn', 'checked', 'lastSuccess', 'sources'],
        ['posts', 'checked']
      )
  for (const person of [
    ...catalog.people,
    ...(personal.fresh || []),
    ...Object.values(personal.edits || {}),
  ]) {
    shape(
      person,
      [
        'id',
        'name',
        'aliases',
        'sectors',
        'kind',
        'org',
        'role',
        'claims',
        'shaper',
        'photo',
        'builder',
        'meetings',
      ],
      ['id', 'name', 'claims']
    )
    check(
      typeof person.id === 'string' &&
        typeof person.name === 'string' &&
        Array.isArray(person.claims)
    )
    for (const claim of person.claims)
      shape(
        claim,
        [
          'kind',
          'title',
          'detail',
          'role',
          'url',
          'source',
          'evidence',
          'skills',
          'captured',
          'date',
          'org',
          'connection',
          'record',
          'pmid',
          'byline',
          'result',
          'specialty',
          'roleProof',
        ],
        ['kind', 'title', 'url']
      )
  }
  for (const mark of Object.values(personal.marks || {})) {
    shape(mark, ['interestSince', 'passed', 'followUp', 'pinned', 'watch', 'note', 'list'], [])
    for (const [key, value] of Object.entries(mark))
      check(typeof value === (['passed', 'pinned', 'watch'].includes(key) ? 'boolean' : 'string'))
  }
  for (const view of Object.values(personal.views || {})) {
    shape(
      view,
      [
        'literal',
        'sector',
        'kind',
        'q',
        'outside',
        'only',
        'sort',
        'mode',
        'cols',
        'group',
        'skill',
        'org',
        'focus',
        'branch',
      ],
      []
    )
    for (const [key, value] of Object.entries(view))
      check(
        key === 'cols'
          ? Array.isArray(value) && value.every((x) => typeof x === 'string')
          : typeof value === (['literal', 'outside', 'only'].includes(key) ? 'boolean' : 'string')
      )
  }
  for (const event of workspace.events) {
    shape(
      event,
      [
        'source',
        'via',
        'post',
        'notice',
        'move',
        'id',
        'text',
        'url',
        'observed',
        'published',
        'person',
        'status',
        'proof',
        'date',
      ],
      ['id', 'text', 'url', 'observed', 'status']
    )
    check(typeof event.id === 'string' && ['open', 'dismissed', 'verified'].includes(event.status))
  }
  for (const row of workspace.merges)
    check(Array.isArray(row) && row.length === 4 && [0, 1].includes(row[3]))
  for (const row of workspace.history) {
    check(Array.isArray(row) && row.length === 3 && typeof row[2] === 'string')
    screen(JSON.parse(row[2]))
  }
  const editorial = files['editorial.json']
  shape(editorial, [
    'ledgers',
    'reviews',
    'scoringReviews',
    'skipOutreach',
    'established',
    'priorFounders',
    'indexedBiographies',
  ])
  shape(editorial.ledgers, [
    'roles',
    'practitioners',
    'alumni',
    'contributions',
    'formationReviews',
    'formationSeed',
    'summaries',
    'verified',
  ])
  for (const [k, v] of Object.entries(editorial)) if (k !== 'ledgers') check(Array.isArray(v))
  check(
    Array.isArray(files['program-accounts.json']) &&
      Array.isArray(files['rising-checks.json']) &&
      object(files['profile-links.json'])
  )
  const pictures = files['profile-pictures.json'],
    photos = files['photos.json']
  check(object(pictures) && object(photos))
  const permitted = new Set(Object.values(pictures).map((e) => e.file))
  for (const name of permitted) check(/^[a-f0-9]{16}\.webp$/.test(name))
  for (const p of catalog.people)
    if (p.photo?.path) {
      check(/^\/pfp\/[a-f0-9]{16}\.(?:jpg|png)$/.test(p.photo.path))
      permitted.add(p.photo.path.slice(5))
    }
  check(permitted.size === Object.keys(photos).length)
  for (const [name, value] of Object.entries(photos)) {
    check(
      permitted.has(name) &&
        /^[a-f0-9]{16}\.(?:webp|jpg|png)$/.test(name) &&
        typeof value === 'string' &&
        value.length <= 1500000
    )
    const img = Buffer.from(value, 'base64')
    check(img.toString('base64') === value && digest(img).slice(0, 16) === name.slice(0, 16))
    if (name.endsWith('.webp'))
      check(img.toString('ascii', 0, 4) === 'RIFF' && img.toString('ascii', 8, 12) === 'WEBP')
    if (name.endsWith('.png')) check(img.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
    if (name.endsWith('.jpg')) check(img.subarray(0, 3).toString('hex') === 'ffd8ff')
  }
  for (const key of names) if (key !== 'photos.json') screen(files[key])
}
function checksums(files) {
  return Object.fromEntries(names.map((name) => [name, fingerprint(files[name])]))
}
// No filesystem unpacking. Only named JSON values cross this boundary.
export function pack(files, proof, version, key) {
  validate(files)
  const manifest = {
    schema: 1,
    version: versionId(version),
    created: new Date().toISOString(),
    sha256: checksums(files),
    ...proof,
  }
  const raw = Buffer.from(JSON.stringify({ manifest, files }))
  check(raw.length <= maxPlain, 'Snapshot too large')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(magic)
  const data = cipher.update(gzipSync(raw))
  const bytes = Buffer.concat([magic, iv, data, cipher.final(), cipher.getAuthTag()])
  check(bytes.length <= limit, 'Snapshot too large')
  return { bytes, manifest }
}
export function unpack(bytes, version, key) {
  check(
    bytes.length <= limit &&
      bytes.length > magic.length + 28 &&
      bytes.subarray(0, magic.length).equals(magic)
  )
  const start = magic.length + 12
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(magic.length, start))
  decipher.setAAD(magic)
  decipher.setAuthTag(bytes.subarray(-16))
  const data = Buffer.concat([decipher.update(bytes.subarray(start, -16)), decipher.final()])
  const archive = JSON.parse(gunzipSync(data, { maxOutputLength: maxPlain }))
  shape(archive, ['manifest', 'files'])
  const { manifest, files } = archive
  shape(manifest, ['schema', 'version', 'created', 'sha256', 'counts', 'relationships'])
  check(
    manifest.schema === 1 &&
      manifest.version === versionId(version) &&
      new Date(manifest.created).toISOString() === manifest.created
  )
  validate(files)
  check(fingerprint(manifest.sha256) === fingerprint(checksums(files)), 'Snapshot checksum failed')
  return archive
}

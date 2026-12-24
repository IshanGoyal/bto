// Run after the cloud build. Keep fixture data and rejected values out of build logs.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const here = (f) => pathToFileURL(resolve(f)).href
const { default: serve } = await import(here('.cloud/worker.mjs'))
const { guestSearch } = await import(here('server/guest-search.ts'))
const allowed = new Set([
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'wave.svg',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'assets',
])
for (const f of readdirSync('dist', { withFileTypes: true })) {
  assert(
    allowed.has(f.name) && (f.name === 'assets' ? f.isDirectory() : f.isFile()),
    'Unapproved static output'
  )
}
for (const f of readdirSync('dist/assets', { withFileTypes: true })) {
  assert(
    f.isFile() && /\.(png|jpg|jpeg|webp|js|css|svg|woff2)$/.test(f.name),
    'Unexpected static asset'
  )
  if (f.name.endsWith('.js'))
    assert(
      !/research\/(reviews|catalog)\/|BLOB_READ_WRITE_TOKEN|BTO_SESSION_SECRET|\/directory\.json/.test(
        readFileSync('dist/assets/' + f.name, 'utf8')
      ),
      'Server-only reference in client bundle'
    )
}
const request = async (url) => {
  const headers = {}
  let body
  const res = {
    statusCode: 200,
    setHeader: (key, value) => {
      headers[key] = value
    },
    end: (v) => {
      body = v
    },
  }
  await serve({ method: 'GET', url, headers: { host: 'p99.fyi' } }, res)
  assert.equal(headers['Cache-Control'], 'private, no-store')
  return { status: res.statusCode, body }
}
for (const route of ['directory', 'owner-reviews', 'saved', 'photo', 'public-work', 'change']) {
  for (const path of ['/api/v1/' + route, '/api/bto?route=' + route]) {
    assert.equal((await request(path)).status, 401, 'Anonymous request must fail for ' + path)
  }
}
const forbidden =
  /^(?:programCheck|returning|position|ycReview|notes?|email|phone|socialLinks|socialChecks|owner|basis|readiness|founder|activeFounder|roleProof|reviews?|score|watch|saved|secret|token|password)$/i
function inspect(obj) {
  if (typeof obj === 'string') {
    assert(!/bookface/i.test(obj), 'Private reference in guest output')
    assert(
      !/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:^|\s)(?:\+?1[ -]?)?\(?\d{3}\)?[ -]\d{3}[- ]\d{4}(?:$|\s)/i.test(
        obj
      ),
      'Possible personal contact in guest output'
    )
    if (/^https:\/\//i.test(obj)) {
      const url = new URL(obj)
      assert(
        !url.username &&
          !url.password &&
          !/\.blob\.vercel-storage\.com$/i.test(url.hostname) &&
          ![...url.searchParams.keys()].some((k) =>
            /^(email|key|token|signature|access_token|auth|x-amz-.+)$/i.test(k)
          ),
        'Potential private URL'
      )
    }
  } else if (obj && typeof obj === 'object') {
    for (const [key, v] of Object.entries(obj)) {
      assert(!forbidden.test(key), 'Private field in public projection')
      inspect(v)
    }
  }
}
if (process.argv.includes('--production-edition')) {
  // The server verifies the approved edition digest before building the guest index.
  const { query, photos } = await guestSearch()
  const data = JSON.parse(gunzipSync(readFileSync('.cloud/owner/directory.json.gz')))
  const extra = JSON.parse(gunzipSync(readFileSync('.cloud/owner/guest-supplement.gz')))
  inspect(extra)
  assert.equal(extra.people.length, 438)
  const ids = new Set(data.people.map((p) => p.id))
  for (const person of extra.people) {
    assert(!ids.has(person.id))
    ids.add(person.id)
    const matches = query(new URLSearchParams({ view: 'People', q: person.name }))
    assert(
      matches.people.some((p) => p.id === person.id),
      'New profile missing from name search'
    )
  }
  data.people.push(...extra.people)
  assert.equal(ids.size, 12150)
  const yc = JSON.parse(gunzipSync(readFileSync('.cloud/owner/guest-yc.gz')))
  inspect(yc)
  assert.equal(yc.people.length, 475)
  assert.equal(new Set(yc.people.map((p) => p.id)).size, 475)
  const cohort = query(new URLSearchParams({ view: 'People', group: 'yc' }))
  assert.equal(cohort.total, 475)
  assert.equal(new Set(yc.ycOrder).size, yc.ycOrder.length)
  assert(yc.ycOrder.length > 0 && yc.ycOrder.length <= 35)
  assert.deepEqual(cohort.people.slice(0, yc.ycOrder.length).map(p => p.id), yc.ycOrder)
  assert.equal(cohort.group, 'Y Combinator founders')
  assert.equal(query(new URLSearchParams({view:'People',group:'yc',q:'recent transition'})).total, 0)
  for (const person of yc.people) {
    assert(person.ycBatches.length && person.credits.length)
    const { profile } = query(new URLSearchParams({ view: 'Profile', id: person.id }))
    assert(
      profile &&
        profile.name === person.name &&
        profile.ycBatches.length === person.ycBatches.length
    )
    if (!ids.has(person.id)) data.people.push(person)
    ids.add(person.id)
  }
  assert.equal(ids.size, 12613)
  const oss = JSON.parse(gunzipSync(readFileSync('.cloud/owner/guest-oss.gz')))
  inspect(oss)
  assert.equal(oss.people.length, 399)
  for (const p of oss.people) {
    assert(
      p.credits.every((c) => /^https:\/\/(?:github.com|rust-lang.org|gakonst.com)\//.test(c.url))
    )
    if (!ids.has(p.id)) data.people.push(p)
    ids.add(p.id)
  }
  assert.equal(ids.size, 13002)
  const sora = JSON.parse(gunzipSync(readFileSync('.cloud/owner/guest-sora.gz')))
  inspect(sora)
  assert.equal(new Set(sora.people.map(p => p.id)).size, 127)
  assert.equal(sora.people.length, 127)
  for (const row of sora.people) {
    assert(row.credits.every(c => ['openai.com', 'timesofindia.indiatimes.com'].includes(new URL(c.url).hostname)))
    if (!ids.has(row.id)) data.people.push(row)
    ids.add(row.id)
    const { profile } = query(new URLSearchParams({view: 'Profile', id: row.id}))
    assert(profile && profile.name === row.name)
    assert(row.credits.every(c => profile.credits.some(w => w.url === c.url && w.title === c.title)))
  }
  assert.equal(ids.size, 13106)
  const programs = JSON.parse(gunzipSync(readFileSync('.cloud/owner/guest-programs.gz')))
  inspect(programs)
  assert.equal(new Set(programs.people.map(p => p.id)).size, 106)
  for (const row of programs.people) {
    assert(row.credits.every(c => ['www.businesswire.com','neo.com','www.zfellows.com','www.southparkcommons.com'].includes(new URL(c.url).hostname)))
    if (!ids.has(row.id)) data.people.push(row)
    ids.add(row.id)
  }
  assert.equal(ids.size, 13195)
  for (const [group,total] of Object.entries({rust:131,porto:17,thiel:27,'z-fellows':36,neo:9,spc:36}))
    assert.equal(query(new URLSearchParams({view:'People',group})).total,total)
  assert.equal(query(new URLSearchParams({view: 'People', group: 'paradigm-review'})).total, 0)

  const networks = query(
    new URLSearchParams({ view: 'Networks', type: 'product', page: '1', q: 'Rust' })
  ).networkPage
  assert.equal(networks.rows.find((r) => r.name === 'Rust')?.count, 131)
  assert.equal(
    query(new URLSearchParams({ view: 'Networks', page: '1', q: 'Supabase Knowledge Base' })).total,
    0
  )
  let profiles = 0,
    credits = 0,
    results = 0,
    tagged = 0
  for (const { id } of data.people) {
    const { profile: p } = query(new URLSearchParams({ view: 'Profile', id }))
    if (!p) continue
    profiles++
    credits += p.credits.length
    if (p.tags?.length) tagged++
    if (p.credits.some((c) => c.result)) results++
    inspect(p)
  }
  for (const view of ['People', 'Networks', 'Companies', 'Home', 'Suggest']) {
    for (let offset = 0; ; offset += 35) {
      const page = query(new URLSearchParams({ view, offset, q: view === 'Suggest' ? 'AI' : '' }))
      inspect(page)
      assert((page.people?.length ?? 0) <= 35 && (page.networks?.length ?? 0) <= 35)
      if (!['People', 'Networks'].includes(view) || offset + 35 >= page.total) break
    }
  }
  const response = await request('/api/v1/browse?view=People')
  assert.equal(response.status, 200)
  const page = JSON.parse(response.body)
  inspect(page)
  assert(profiles === ids.size && page.total === profiles && page.people.length <= 35)
  console.log({ profiles, credits, results, tagged, portraits: photos.size })
}
console.log('Security checks passed')

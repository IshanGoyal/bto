// Offline only. Both input hashes are fixed so later private work cannot be added accidentally.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const [basePath, approvedPath, output] = process.argv.slice(2)
assert(output && !resolve(output).startsWith(resolve('public') + '/'))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const baseBytes = readFileSync(basePath)
const approvedBytes = readFileSync(approvedPath)
assert.equal(hash(baseBytes), '934dc3925ceb4679c7b1d80bcdffaeb721a330ff23892af6dc145ae7f6b41926')
assert.equal(
  hash(approvedBytes),
  '6b8544b1f0b0e842e629f0d788297e57c9adff90710a929746efc0da4c7beef6'
)
const base = JSON.parse(baseBytes)
const approved = JSON.parse(gunzipSync(approvedBytes))
const ids = new Set(base.people.map((p) => p.id))
const known = new Set(base.companies.map((c) => c.name))
const companies = approved.companies
  .filter((c) => !known.has(c.name))
  .map(({ name, aliases, sector, focus }) => ({ name, aliases, sector, focus }))
assert.deepEqual(
  companies.map((c) => c.name),
  ['Dropbox']
)
const people = approved.people
  .filter((p) => !ids.has(p.id))
  .map(({ id, name, org, role, fields, teams, credits }) => {
    const work = credits
      .filter((c) => {
        const u = new URL(c.url)
        return (
          u.protocol === 'https:' &&
          !u.username &&
          !u.password &&
          !/(^|\.)(bookface\.ycombinator\.com|linkedin\.com|vercel-storage\.com)$/i.test(u.hostname)
        )
      })
      .map(({ kind, title, role, url, org, year, published }) => ({
        kind,
        title,
        role,
        url,
        org,
        year,
        published,
      }))
    assert(work.length && !ids.has(id))
    ids.add(id)
    return { id, name, org, role, fields, teams, tags: [], credits: work }
  })
assert.equal(people.length, 438)
assert.equal(ids.size, 12150)
const bytes = Buffer.from(JSON.stringify({ people, companies }))
writeFileSync(output, gzipSync(bytes), { flag: 'wx', mode: 0o600 })
console.log(hash(bytes))

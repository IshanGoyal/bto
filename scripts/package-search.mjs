// Extend the existing private archive release. This script never reads the research catalog.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
const [base, supplement, output] = process.argv.slice(2)
const request = JSON.parse(readFileSync(base))
const file = (name) => request.files.find((f) => f.file === name)
const code = JSON.parse(file('private-code.json').data)
assert.equal(request.project, 'prj_ULKrRBizbanblZOqUs0cDhBaMLEH')
assert.equal(request.target, 'production')
assert(
  JSON.parse(file('package.json').data).scripts['build:cloud'].endsWith(
    'node verify-private.mjs && node --import tsx scripts/security-check.mjs --production-edition'
  )
)
assert(code['server/cloud.ts'].includes("privateCatalog('" + request.meta.catalogVersion + "')"))
assert(!file('guest-supplement.gz'))
const bytes = readFileSync(supplement)
const digest = createHash('sha256').update(gunzipSync(bytes)).digest('hex')
const reader = readFileSync('server/guest-search.ts', 'utf8')
assert(reader.includes("const supplement = '" + digest + "'"))
request.meta.guestVersion = digest
request.meta.purpose = 'public-search-expansion'
code['server/guest-search.ts'] = reader
file('private-code.json').data = JSON.stringify(code)
file('scripts/security-check.mjs').data = readFileSync('scripts/security-check.mjs', 'utf8')
request.files.push({
  file: 'guest-supplement.gz',
  encoding: 'base64',
  data: bytes.toString('base64'),
})
file('install-private.mjs').data +=
  "\nif(process.argv[2]==='client') fs.copyFileSync('guest-supplement.gz','.cloud/owner/guest-supplement.gz')\n"
writeFileSync(output, JSON.stringify(request), { flag: 'wx', mode: 0o600 })

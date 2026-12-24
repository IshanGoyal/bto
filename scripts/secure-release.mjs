// Attach the same checks to the private archive build, which supplies its own package.json.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const [, , input, output] = process.argv
assert(input && output && input !== output, 'Supply a release request and a separate output file')
const request = JSON.parse(readFileSync(input))
assert.equal(request.project, 'prj_ULKrRBizbanblZOqUs0cDhBaMLEH')
const pkg = request.files.find((f) => f.file === 'package.json')
const manifest = JSON.parse(pkg.data)
const cmd = 'node --import tsx scripts/security-check.mjs --production-edition'
assert(manifest.scripts['build:cloud'].includes('node verify-private.mjs'))
assert.equal(
  JSON.parse(request.files.find((f) => f.file === 'vercel.json').data).buildCommand,
  'npm run build:cloud'
)
if (!manifest.scripts['build:cloud'].endsWith(cmd)) manifest.scripts['build:cloud'] += ' && ' + cmd
pkg.data = JSON.stringify(manifest)
const file = 'scripts/security-check.mjs'
request.files = request.files.filter((f) => f.file !== file)
request.files.push({
  file,
  data: readFileSync(new URL('security-check.mjs', import.meta.url), 'utf8'),
})
writeFileSync(output, JSON.stringify(request), { mode: 0o600, flag: 'wx' })

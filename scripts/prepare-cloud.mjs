import { build } from 'esbuild'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const root = '.cloud'
fs.mkdirSync(root, { recursive: true })
// Stage only public app assets. Portrait files stay out of the unauthenticated build.
fs.mkdirSync(root + '/public', { recursive: true })
for (const name of fs.readdirSync('public'))
  if (fs.statSync('public/' + name).isFile())
    fs.copyFileSync('public/' + name, root + '/public/' + name)
// Only the public projection belongs in the static build. Fail closed if it cannot be built.
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/directory.ts'], { stdio: 'inherit' })
if (fs.existsSync('.local/models'))
  fs.cpSync('.local/models', root + '/models', { recursive: true })
try {
  execFileSync(process.execPath, ['scripts/models.mjs'], {
    env: { ...process.env, BTO_MODEL_ROOT: root + '/models' },
    stdio: 'inherit',
  })
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/precompute.ts'], {
    env: { ...process.env, BTO_MODEL_ROOT: root + '/models', BTO_VECTOR_ROOT: root + '/vectors' },
    stdio: 'inherit',
  })
} catch {
  console.warn('Optional models unavailable. Using the full-text index.')
}
await build({
  entryPoints: ['server/cloud.ts'],
  outfile: root + '/worker.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'external',
  define: { 'process.env.BTO_CLOUD': '"1"' },
})

import { build } from 'esbuild'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const root = '.cloud'
fs.mkdirSync(root, { recursive: true })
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
for (const file of ['guest-supplement.gz', 'guest-yc.gz', 'guest-oss.gz', 'guest-sora.gz', 'guest-programs.gz']) {
  if (fs.existsSync(file)) {
    fs.mkdirSync(root + '/owner', { recursive: true })
    fs.copyFileSync(file, root + '/owner/' + file)
  }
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

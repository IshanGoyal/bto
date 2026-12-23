import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import {
  check,
  directory,
  discard,
  privatePaths,
  readPrivate,
  Refusal,
  root,
  separate,
  stage,
  versionId,
  writeNew,
} from './safety.mjs'
import { pack, unpack } from './archive.mjs'
import { collect, restore, status, workingStore } from './workspace.mjs'
import { download, noAmbientCredentials, publish } from './transport.mjs'

process.umask(0o077)
// Never log record values, untrusted paths, SDK exceptions, parser excerpts or secrets.
for (const name of ['log', 'debug', 'warn', 'error', 'info', 'trace', 'dir'])
  console[name] = () => {}
const report = (x) => process.stdout.write(JSON.stringify(x) + '\n')
function summary({ version, created, schema, counts }) {
  return { version, created, schema, counts }
}
async function run() {
  const [cmd, ...args] = process.argv.slice(2)
  const flags = {
    status: ['source'],
    keygen: [],
    export: ['source', 'reviewed', 'mac-only', 'include-photos'],
    verify: ['version', 'imported'],
    pull: ['version', 'mock', 'private-session'],
    upload: ['version', 'mock', 'approve'],
    share: ['version', 'approve'],
    dev: ['version', 'port', 'private-session'],
  }
  check(Object.hasOwn(flags, cmd) && process.cwd() === root, 'Run from the project root')
  const opts = Object.fromEntries(
    flags[cmd].map((k) => [
      k,
      { type: ['version', 'source', 'approve', 'port'].includes(k) ? 'string' : 'boolean' },
    ])
  )
  const { values: o } = parseArgs({ args, options: opts, strict: true })
  noAmbientCredentials()
  if (o.source !== undefined)
    check(['mac', 'reconciled'].includes(o.source), 'Choose mac or reconciled as the source')
  const combined = o.source === 'reconciled'
  check(!(combined && o['mac-only']), 'Cannot combine --mac-only with hosted data')
  if (!['pull', 'upload', 'share'].includes(cmd) || o.mock)
    globalThis.fetch = async () => {
      throw new Refusal('Network disabled')
    }
  if (cmd === 'status')
    return report(
      await status(
        process.env.BTO_PRIVATE_HOME && fs.existsSync(process.env.BTO_PRIVATE_HOME)
          ? privatePaths()
          : null,
        combined
      )
    )
  if (['dev', 'pull'].includes(cmd)) {
    check(o['private-session'], 'Confirm an isolated private session with --private-session')
    check(!process.env.BTO_DEV_BLOB_WRITE_TOKEN_FILE, 'Keep upload credentials on the Mac')
  }
  if (cmd === 'export')
    check(o.source && o.reviewed, 'Review free text locally and specify --source and --reviewed')
  const paths = privatePaths(true)
  const keyFile = separate(process.env.BTO_DATA_KEY_FILE, paths.home, cmd === 'keygen')
  if (cmd === 'keygen') {
    writeNew(keyFile, randomBytes(32))
    return report({ created: 'Owner-only key file. Save a separate recovery copy before export.' })
  }
  const key = readPrivate(keyFile, 32)
  check(key.length === 32, 'Expected a 32-byte binary key')
  const temp = stage(paths.home)
  try {
    if (cmd === 'export') {
      const { files, proof, comparison } = await collect(temp, {
        combined,
        macOnly: o['mac-only'],
        photos: o['include-photos'],
      })
      const id = randomBytes(16).toString('hex')
      const { bytes, manifest } = pack(files, proof, id, key)
      unpack(bytes, id, key)
      writeNew(path.join(paths.exports, id + '.bto'), bytes)
      return report({
        ...summary(manifest),
        bytes: bytes.length,
        hosted: comparison,
        source: combined ? 'Mac catalog and reconciled workspace' : 'Mac only',
      })
    }
    const id = versionId(o.version)
    const dir = path.join(paths.imports, id)
    const imported = cmd === 'dev' || o.imported
    const pulling = cmd === 'pull'
    if (pulling)
      check(
        !fs.existsSync(dir),
        'Version already imported. Select that copy or use a separate home'
      )
    const bytes = pulling
      ? await download(paths, id, o.mock)
      : readPrivate(
          imported
            ? path.join(directory(dir), 'archive.bto')
            : path.join(paths.exports, id + '.bto')
        )
    const dest = pulling ? directory(path.join(temp, 'incoming'), true) : undefined
    if (dest) writeNew(path.join(dest, 'archive.bto'), bytes)
    const archive = unpack(dest ? readPrivate(path.join(dest, 'archive.bto')) : bytes, id, key)
    key.fill(0)
    const Store = await restore(archive, temp, dest)
    const verified = summary(archive.manifest)
    if (pulling) {
      check(!fs.existsSync(dir))
      fs.renameSync(dest, dir)
      return report({ ...verified, imported: true })
    }
    if (cmd === 'share' || cmd === 'upload') {
      process.chdir(root)
      return report({ ...verified, ...(await publish(paths, id, bytes, o, cmd === 'share')) })
    }
    if (imported) {
      const store = workingStore(Store, archive, dir, cmd === 'verify')
      try {
        if (cmd === 'dev') {
          const { serve } = await import('./http.mjs')
          const port = Number(o.port ?? 4319)
          check(
            Number.isInteger(port) && (port === 0 || (port >= 1024 && port <= 65535)),
            'Invalid private port'
          )
          return await serve(store, archive.files['photos.json'], port)
        }
        return report({
          ...verified,
          workingPeople: store.people.length,
          workingNotes: Object.values(store.marks()).filter((m) => m.note).length,
        })
      } finally {
        store.db.close()
      }
    }
    report(verified)
  } finally {
    key.fill(0)
    process.chdir(root)
    discard(temp)
  }
}
run().catch((error) => {
  const reason =
    error instanceof Refusal
      ? error.message
      : error?.code === 'EEXIST'
        ? 'Destination already exists'
        : error?.code === 'ENOENT'
          ? 'Required input, version or private directory is missing'
          : error?.code === 'EPERM'
            ? 'Operation not permitted'
            : 'Operation failed. Check key, archive, schema, source selection, permissions and storage settings'
  process.stderr.write('BTO private data: ' + reason + '\n')
  process.exitCode = 1
})

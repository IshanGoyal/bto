import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { privateCatalog, privatePhoto } from '../server/private-catalog'

test('The packaged owner directory remains available without a selected Blob version', async () => {
  const cwd = process.cwd()
  const root = await mkdtemp(join(tmpdir(), 'p99-catalog-'))
  try {
    const owner = join(root, '.cloud', 'owner')
    await mkdir(owner, { recursive: true })
    const body = gzipSync('{"people":[]}')
    await writeFile(join(owner, 'directory.json.gz'), body)
    process.chdir(root)
    assert.deepEqual(await privateCatalog(''), { version: 'packaged', body })
  } finally {
    process.chdir(cwd)
    await rm(root, { recursive: true, force: true })
  }
})

test('Invalid catalog versions and photo paths are rejected before storage access', async () => {
  for (const version of ['../other', 'a'.repeat(63), 'x'.repeat(64)]) {
    await assert.rejects(privateCatalog(version), /Invalid catalog version/)
  }
  for (const path of ['../directory.json.gz', 'avatar.webp', 'a'.repeat(16) + '.webp/other']) {
    assert.equal(await privatePhoto(path), undefined)
  }
})

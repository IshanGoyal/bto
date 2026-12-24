import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { get } from '@vercel/blob'

const sha = (body: Buffer) => createHash('sha256').update(body).digest('hex')
let verified: { version: string; body: Buffer } | undefined

async function load(path: string, digest: string) {
  const result = await get(path, {
    access: 'private',
    useCache: false,
    abortSignal: AbortSignal.timeout(9000),
  })
  if (!result?.stream) throw Error('Private object missing')
  const body = Buffer.from(await new Response(result.stream).arrayBuffer())
  if (!sha(body).startsWith(digest)) throw Error('Private object checksum mismatch')
  return body
}

// Call only after the owner session check. The release selects the version.
export async function privateCatalog(version = process.env.BTO_CATALOG_DIGEST) {
  if (version) {
    if (!/^[a-f0-9]{64}$/.test(version)) throw Error('Invalid catalog version')
    if (verified?.version === version) return verified
    try {
      const body = await load('research/catalog/' + version + '.json.gz', version)
      verified = { version, body }
      return verified
    } catch {
      console.error('Private catalog unavailable, serving packaged owner edition')
    }
  }
  return { version: 'packaged', body: await readFile('.cloud/owner/directory.json.gz') }
}

export async function privatePhoto(file: string) {
  if (!/^[a-f0-9]{16}\.webp$/.test(file)) return
  return readFile('.cloud/owner/pfp/' + file).catch(() =>
    load('research/pfp/' + file, file.slice(0, 16)).catch(() => undefined)
  )
}

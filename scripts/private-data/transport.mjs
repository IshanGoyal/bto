import path from 'node:path'
import { check, directory, limit, readPrivate, separate, versionId, writeNew } from './safety.mjs'

function objectName(id) {
  return 'snapshots/' + versionId(id) + '.bto'
}
function mockFile(home, id) {
  const store = directory(separate(process.env.BTO_MOCK_STORE, home))
  return path.join(store, versionId(id) + '.bto')
}
function storeId() {
  const id = process.env.BTO_DEV_STORE_ID
  check(id && /^[a-zA-Z0-9]{5,64}$/.test(id), 'Select the approved development store ID')
  return id.toLowerCase()
}
export function checkURL(url, id) {
  const parsed = new URL(url)
  check(
    parsed.origin === 'https://' + storeId() + '.private.blob.vercel-storage.com' &&
      parsed.pathname === '/' + objectName(id) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.hash,
    'Unexpected private storage URL'
  )
  return parsed
}
export function noAmbientCredentials() {
  for (const k of [
    'VERCEL',
    'VERCEL_OIDC_TOKEN',
    'BLOB_STORE_ID',
    'BLOB_READ_WRITE_TOKEN',
    'VERCEL_BLOB_API_URL',
    'VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API',
    'NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API',
    'NEXT_PUBLIC_VERCEL_BLOB_API_URL',
    'BTO_CLOUD',
    'NODE_DEBUG',
    'DEBUG',
    'NODE_TLS_REJECT_UNAUTHORIZED',
  ])
    check(!process.env[k], 'Remove production, debug and endpoint overrides before continuing')
}
export async function publish(paths, id, bytes, options, share) {
  if (options.mock) {
    check(!share)
    writeNew(mockFile(paths.home, id), bytes)
    return { destination: 'local mock' }
  }
  const store = storeId()
  check(
    options.approve === store + '/' + id && !process.env.BTO_MOCK_STORE,
    'Explicit approval for this development store and version required'
  )
  const token = readPrivate(separate(process.env.BTO_DEV_BLOB_WRITE_TOKEN_FILE, paths.home), 4096)
    .toString()
    .trim()
  check(
    token.startsWith('vercel_blob_rw_') && token.split('_')[3].toLowerCase() === store,
    'Unexpected write credential'
  )
  const pathname = objectName(id)
  const { put, issueSignedToken, presignUrl } = await import('@vercel/blob')
  if (!share) {
    const result = await put(pathname, bytes, {
      token,
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: false,
      ttlDays: 7,
      contentType: 'application/octet-stream',
      cacheControlMaxAge: 60,
    })
    checkURL(result.url, id)
    return { destination: 'dedicated private development store', retentionDays: 7 }
  }
  const file = separate(process.env.BTO_PRIVATE_URL_FILE, paths.home)
  const validUntil = Date.now() + 10 * 60 * 1000
  // The SDK emits an explicit URL expiry only when it precedes the
  // delegation expiry. The client receives the GET URL alone.
  const ticket = await issueSignedToken({
    token,
    pathname,
    operations: ['get'],
    validUntil: validUntil + 60000,
  })
  const { presignedUrl } = await presignUrl(ticket, {
    operation: 'get',
    pathname,
    access: 'private',
    validUntil,
    useCache: false,
  })
  check(
    Number(checkURL(presignedUrl, id).searchParams.get('vercel-blob-valid-until')) === validUntil,
    'Missing signed expiry'
  )
  writeNew(file, presignedUrl)
  return { access: 'single object GET', expires: new Date(validUntil).toISOString() }
}
export async function download(paths, id, mock, request = fetch) {
  if (mock) return readPrivate(mockFile(paths.home, id))
  check(
    !process.env.BTO_DEV_BLOB_WRITE_TOKEN_FILE && !process.env.BTO_MOCK_STORE,
    'Remove writer and mock settings from the download session'
  )
  const url = checkURL(
    readPrivate(separate(process.env.BTO_PRIVATE_URL_FILE, paths.home), 16384).toString().trim(),
    id
  )
  const expiry = Number(url.searchParams.get('vercel-blob-valid-until'))
  check(
    url.searchParams.get('vercel-blob-signature') &&
      url.searchParams.get('vercel-blob-delegation') &&
      expiry > Date.now() &&
      expiry <= Date.now() + 11 * 60 * 1000,
    'Missing or expired download grant'
  )
  const options = {
    method: 'GET',
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(120000),
  }
  // The same object must reject an ordinary unauthenticated GET. Do not
  // consume an anonymous response body, even if it is encrypted.
  const anonymous = await request(new URL(url.pathname, url.origin), options)
  await anonymous.body?.cancel()
  check([401, 403, 404].includes(anonymous.status), 'Anonymous download was not denied')
  const res = await request(url, options)
  check(
    res.status === 200 && res.body && Number(res.headers.get('content-length')) <= limit,
    'Download denied, expired or too large'
  )
  const chunks = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    check(size <= limit, 'Download too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

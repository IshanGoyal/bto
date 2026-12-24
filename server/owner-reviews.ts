import { get } from '@vercel/blob'
import { createHash } from 'node:crypto'
import { reviewDigest } from './review-version'

// Only the server selects an immutable release. Never accept a path from a request.
export async function ownerReviews() {
  const digest = process.env.BTO_REVIEW_DIGEST || reviewDigest
  if (!digest) return (await import('node:zlib')).gzipSync('[]')
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Missing review version')
  const result = await get('research/reviews/' + digest + '.json.gz', {
    access: 'private',
    useCache: false,
  })
  if (!result?.stream) throw Error('Missing review data')
  const body = Buffer.from(await new Response(result.stream).arrayBuffer())
  if (createHash('sha256').update(body).digest('hex') !== digest) throw Error('Invalid review data')
  return body
}

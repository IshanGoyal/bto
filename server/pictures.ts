import { createHash } from 'node:crypto'
import fs from 'node:fs'
import type { ProfilePhoto } from '../src/types'

export const publicId = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 14)

type RecordEntry = Omit<ProfilePhoto, 'path'> & { name: string; credit: string; file: string }
type PictureIndex = Record<string, RecordEntry>

const file = 'data/profile-pictures.json'
const pictures: PictureIndex = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}

// Match the reviewed public ID and a specific credit. A name alone is never a match.
// Only content-addressed local thumbnails can be served as directory images.
export function profilePhoto(
  id: string,
  name: string,
  credits: { url: string }[],
  index: PictureIndex = pictures
): ProfilePhoto | undefined {
  const entry = index[id]
  if (!entry || entry.name !== name || !credits.some((c) => c.url === entry.credit)) return
  const { file, src, creator, license } = entry
  if (!/^[a-f0-9]{16}\.webp$/.test(file)) return
  let source: URL
  try {
    source = new URL(src)
  } catch {
    return
  }
  if (
    source.protocol !== 'https:' ||
    source.username ||
    source.password ||
    source.search ||
    !source.hostname.includes('.') ||
    /^(localhost|127\.|0\.)/.test(source.hostname) ||
    /arfurgrok/i.test(src)
  )
    return
  if (license && !/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\//.test(license)) return
  return { path: '/pfp/' + file, src, ...(license && creator ? { creator, license } : {}) }
}

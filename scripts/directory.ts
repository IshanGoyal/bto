import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { showcase } from '../server/showcase'
import { readCatalog } from '../server/store'
import { publicAuthors } from '../server/verified-work'
import { directory } from '../server/directory'
import { initialState } from '../server/snapshot'
import type { Person } from '../src/types'
// Clear earlier public artifacts, including legacy full directory.json and pfp.
fs.rmSync('.cloud/public', { recursive: true, force: true })
fs.mkdirSync('.cloud/public', { recursive: true })
for (const name of [
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'manifest.webmanifest',
  'sw.js',
  'wave.svg',
])
  fs.copyFileSync('public/' + name, '.cloud/public/' + name)
const sample = showcase(JSON.parse(fs.readFileSync('data/showcase.json', 'utf8')))
fs.writeFileSync('.cloud/public/showcase.json', JSON.stringify(sample))
const fresh = initialState().personal.fresh
const sitesPath = 'data/organization-sites.json'
const sites: Record<string, string> = fs.existsSync(sitesPath)
  ? JSON.parse(fs.readFileSync(sitesPath, 'utf8'))
  : {}
const data = directory(readCatalog(), Array.isArray(fresh) ? (fresh as Person[]) : [], sites)
if (!data.people.length || new Set(data.people.map((p) => p.id)).size !== data.people.length)
  throw Error('Invalid owner index')
const pictureDir = '.cloud/owner/pfp'
fs.rmSync(pictureDir, { recursive: true, force: true })
fs.mkdirSync(pictureDir, { recursive: true })
for (const { photo } of data.people) {
  if (photo) fs.copyFileSync('public' + photo.path, '.cloud/owner' + photo.path)
}
fs.writeFileSync('.cloud/public-authors.json', JSON.stringify(publicAuthors(data.people)))
const packed = gzipSync(JSON.stringify(data))
if (packed.length > 4_000_000) throw Error('Owner directory exceeds response budget')
fs.writeFileSync('.cloud/owner/directory.json.gz', packed)
console.log(
  'Public preview',
  sample.people.length,
  'people. Owner directory',
  data.people.length,
  'people.'
)

import { gzipSync } from 'node:zlib'
import fs from 'node:fs'
import { readCatalog } from '../server/store'
import { publicAuthors } from '../server/verified-work'
import { directory } from '../server/directory'
import { initialState } from '../server/snapshot'
import type { Person } from '../src/types'
const fresh = initialState().personal.fresh
const sitesPath = 'data/organization-sites.json'
const sites: Record<string, string> = fs.existsSync(sitesPath)
  ? JSON.parse(fs.readFileSync(sitesPath, 'utf8'))
  : {}
const reviewPath = 'data/presenter-reviews.json'
const reviews = fs.existsSync(reviewPath)
  ? JSON.parse(fs.readFileSync(reviewPath, 'utf8'))
  : undefined
const data = directory(
  readCatalog(),
  Array.isArray(fresh) ? (fresh as Person[]) : [],
  sites,
  reviews
)
if (!data.people.length || new Set(data.people.map((p) => p.id)).size !== data.people.length)
  throw Error('Invalid owner index')
fs.rmSync('.cloud/public', { recursive: true, force: true })
fs.mkdirSync('.cloud/public', { recursive: true })
for (const file of [
  'manifest.webmanifest',
  'sw.js',
  'wave.svg',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
])
  fs.copyFileSync('public/' + file, '.cloud/public/' + file)
fs.mkdirSync('.cloud/owner', { recursive: true })
// Never copy a private photo directory wholesale, including on a repeated build.
const pictureDir = '.cloud/owner/pfp'
fs.rmSync(pictureDir, { recursive: true, force: true })
fs.mkdirSync(pictureDir, { recursive: true })
for (const { photo } of data.people) {
  if (photo) fs.copyFileSync('public' + photo.path, '.cloud/owner' + photo.path)
}
fs.writeFileSync('.cloud/public-authors.json', JSON.stringify(publicAuthors(data.people)))
fs.writeFileSync('.cloud/owner/directory.json.gz', gzipSync(JSON.stringify(data)))
console.log('Private directory', data.people.length, 'people', data.companies.length, 'companies')

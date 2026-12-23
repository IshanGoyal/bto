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
const data = directory(readCatalog(), Array.isArray(fresh) ? (fresh as Person[]) : [], sites)
if (!data.people.length || new Set(data.people.map((p) => p.id)).size !== data.people.length)
  throw Error('Invalid public index')
fs.mkdirSync('.cloud/public', { recursive: true })
// Never copy a private photo directory wholesale, including on a repeated build.
const pictureDir = '.cloud/public/pfp'
fs.rmSync(pictureDir, { recursive: true, force: true })
fs.mkdirSync(pictureDir, { recursive: true })
for (const { photo } of data.people) {
  if (photo) fs.copyFileSync('public' + photo.path, '.cloud/public' + photo.path)
}
fs.writeFileSync('.cloud/public-authors.json', JSON.stringify(publicAuthors(data.people)))
fs.writeFileSync('.cloud/public/directory.json', JSON.stringify(data))
console.log('Public directory', data.people.length, 'people', data.companies.length, 'companies')

import fs from 'node:fs'
import { readCatalog } from '../server/store'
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
fs.writeFileSync('.cloud/public/directory.json', JSON.stringify(data))
console.log('Public directory', data.people.length, 'people', data.companies.length, 'companies')

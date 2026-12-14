import fs from 'node:fs'
import { reconcileAccounts } from '../src/accounts'
import type { Store } from './store'
const local = '.local/program-accounts.json'
export function programAccounts(store: Store, incoming?: unknown) {
  const allowed = new Set(
    store.catalog.program?.related.filter((s) => s.owner).map((s) => s.url.split('/')[5])
  )
  if (incoming && process.env.BTO_CLOUD) throw Error('Local import only')
  const data: unknown[] = []
  for (const file of ['data/program-accounts.json', ...(!process.env.BTO_CLOUD ? [local] : [])])
    if (fs.existsSync(file)) data.push(...JSON.parse(fs.readFileSync(file, 'utf8')))
  if (incoming) data.push(...reconcileAccounts(incoming, allowed))
  if (!data.length) return []
  const accounts = reconcileAccounts(data, allowed)
  if (incoming) {
    fs.writeFileSync(local + '.tmp', JSON.stringify(accounts), { mode: 0o600 })
    fs.renameSync(local + '.tmp', local)
  }
  const identities = new Map<string, string | null>()
  for (const [handle, id] of Object.entries(store.catalog.identities?.handles || {})) {
    const canonical = store.redirects.get(id) || id
    if (store.ids.has(canonical)) identities.set(handle.toLowerCase(), canonical)
  }
  for (const p of store.people) {
    const handles = [
      ...(p.builder?.links.map((l) => l.handle) || []),
      p.builder?.site?.match(/^https:\/\/(?:twitter|x)\.com\/(\w+)\/?$/i)?.[1],
    ]
    for (const name of handles)
      if (name) {
        const h = name.toLowerCase()
        identities.set(h, identities.has(h) && identities.get(h) !== p.id ? null : p.id)
      }
  }
  return accounts.map((r) => ({ ...r, person: identities.get(r.handle) || undefined }))
}

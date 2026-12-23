import { programAccounts } from './accounts'
import { transcribe } from './models'
import { conversationFor } from './suggestions'
import { brief } from './brief'
import { savedConnections } from './connections'
import { profileEvidence } from './directory'
import type { Store } from './store'
export async function dispatch(
  store: Store,
  route: string,
  url: URL,
  method: string,
  input: any,
  raw: Buffer,
  schedule?: () => void | Promise<void>
) {
  if (route === 'brief') return brief(store)
  if (route === 'companies') {
    const name = url.searchParams.get('name')
    return name
      ? store.companies.roster(name)
      : {
          companies: store.companies.companies,
          total: store.companies.total,
          captured: store.catalog.captured,
        }
  }
  if (route === 'program-lists') return programAccounts(store)
  if (route === 'builders') return store.rows.filter((p) => p.builder)
  if (route === 'stats')
    return {
      ...store.stats,
      refresh: store.get('refresh', null),
      backup: store.get('last-backup', null),
    }
  if (route === 'saved') return store.saved()
  if (route === 'profile') {
    const profile = store.profile(url.searchParams.get('id') || '')
    Object.assign(profile,profileEvidence(profile.person))
    if (url.searchParams.get('connections') === '1') {
      profile.paths = savedConnections(store, store.marks()).pathsFor(profile.person)
      profile.idea = conversationFor(store, profile.person, profile.paths[0])
    }
    return profile
  }
  if (route === 'audit')
    return {
      merges: store.db.prepare('SELECT * FROM merges WHERE active=1').all(),
      edits: Object.keys(store.get('edits', {})),
      duplicates: store.db
        .prepare(
          "SELECT group_concat(id) AS ids,json_extract(record,'$.name') AS name FROM people GROUP BY name HAVING count(*)>1"
        )
        .all(),
    }
  if (method === 'POST') {
    if (route === 'facets') {
      const rows = store.rows.filter((r) => !input.sector || r.sectors.includes(input.sector))
      return {
        orgs: [...new Set(rows.map((r) => r.org))].sort(),
        skills: [...new Set(rows.flatMap((r) => r.skills))].sort(),
      }
    }
    if (route === 'neighborhood')
      return input.ids.slice(0, 90).map((id: string) => store.profile(id))
    if (route === 'search') return await store.search(input)
    if (route === 'change') return store.change(input)
    if (route === 'refresh' && schedule) {
      await schedule()
      return { started: true }
    }
    if (route === 'voice') {
      if (raw.length < 4 || raw.length % 4) throw Error('Missing PCM audio')
      return {
        text: await transcribe(
          new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
        ),
      }
    }
  }
  throw Error('Missing route')
}

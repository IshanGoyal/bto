import fs from 'node:fs'
import type { Store } from './store'
import type { Lead } from '../src/types'
export type Snapshot = {
  schema: 1
  personal: Record<string, unknown>
  events: Lead[]
  merges: unknown[][]
  history: unknown[][]
}
export function initialState(): Snapshot {
  const initial = JSON.parse(fs.readFileSync('data/discovery.json', 'utf8'))
  return { schema: 1, personal: initial, events: [], merges: [], history: [] }
}
export function snapshot(s: Store): Snapshot {
  const rows = (sql: string) => s.db.prepare(sql).raw(true).all() as string[][]
  return {
    schema: 1,
    personal: Object.fromEntries(
      rows("SELECT key,value FROM personal WHERE key != 'version'").map(([key, val]) => [
        key,
        JSON.parse(val),
      ])
    ),
    events: rows('SELECT value FROM events ORDER BY rowid').map(([val]) => JSON.parse(val)),
    merges: rows('SELECT id,target,at,active FROM merges'),
    history: rows('SELECT id,at,record FROM history'),
  }
}
export function hydrate(s: Store, state: Snapshot) {
  if (state.schema !== 1) throw Error('Unknown workspace snapshot version')
  if (s.db.name !== ':memory:') throw Error('Restore only into an isolated worker')
  s.db.transaction(() => {
    s.db.exec('DELETE FROM personal; DELETE FROM events; DELETE FROM merges; DELETE FROM history')
    for (const [key, value] of Object.entries(state.personal)) s.put(key, value)
    for (const event of state.events) s.event(event)
    for (const row of state.merges) s.db.prepare('INSERT INTO merges VALUES (?,?,?,?)').run(...row)
    for (const row of state.history) s.db.prepare('INSERT INTO history VALUES (?,?,?)').run(...row)
  })()
  s.rebuild()
}

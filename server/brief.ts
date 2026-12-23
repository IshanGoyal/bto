import type { Store } from './store'
import { dateInLA } from '../src/daily'
import { suggestions } from './suggestions'
import { formation } from './formation'
import { developments } from './developments'

export { dateInLA }
export type RoleCheck = {
  id: string
  name: string
  company: string
  url: string
  date: string
  status: 'Both names found' | 'Review page' | 'Unavailable'
}

export function brief(store: Store, now = new Date()) {
  const saved = store.saved()
  const { marks } = saved
  const date = dateInLA(now)
  const updates = developments(store, saved, now)
  const due = Object.entries(marks)
    .flatMap(([id, m]) => {
      const i = store.ids.get(id)
      if (i === undefined || !m.followUp || m.followUp > date) return []
      return [{ id, name: store.people[i].name, day: m.followUp }]
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name))

  return {
    date,
    ...suggestions(store, marks, now),
    due,
    updates,
    formation: formation(store, saved, now),
    checks: store.get<RoleCheck[]>('role-checks', []).filter((c) => store.ids.has(c.id)),
  }
}
export type Brief = ReturnType<typeof brief>

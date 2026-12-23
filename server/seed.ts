import { initialState } from './snapshot'
import type { Store } from './store'

// A new local workspace should have the same publication evidence as a new
// hosted one. Keep the local poller's own cursors, even on an empty start.
export function seedDiscovery(store: Store) {
  if (store.get('fresh', null) !== null) return
  const { fresh } = initialState().personal
  if (Array.isArray(fresh)) store.put('fresh', fresh)
}

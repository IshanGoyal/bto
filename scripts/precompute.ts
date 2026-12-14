import { Store } from '../server/store'
import { hydrate, initialState } from '../server/snapshot'
const s = new Store(undefined, ':memory:', true)
hydrate(s, initialState())
await s.warm()
if (!s.stats.semantic) throw Error('Index unavailable')
s.db.close()

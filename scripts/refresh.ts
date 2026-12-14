import { Store } from '../server/store'
import { refresh } from '../server/refresh'
import fs from 'node:fs'
fs.mkdirSync('.local', { recursive: true })
const store = new Store()
try {
  const result = await refresh(store)
  console.log(result)
  if (!result.checked) process.exitCode = 1
} finally {
  store.db.close()
}

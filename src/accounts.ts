export type Account = { name: string; handle: string; sources: string[]; person?: string }
export function reconcileAccounts(raw: unknown, allowed: Set<string>) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20000)
    throw Error('Enter a JSON array of accounts.')
  const accounts = new Map<string, Account>()
  for (const r of raw) {
    const handle =
      typeof r?.handle === 'string' ? r.handle.trim().replace(/^@/, '').toLowerCase() : ''
    if (
      !/^\w{1,15}$/.test(handle) ||
      typeof r.name !== 'string' ||
      r.name.length > 180 ||
      !Array.isArray(r.sources) ||
      !r.sources.length
    )
      throw Error('Every account needs a handle, a display name and at least one list ID.')
    const entry: Account = accounts.get(handle) || {
      handle,
      name: r.name.trim() || '@' + handle,
      sources: [],
    }
    for (const source of r.sources) {
      if (!allowed.has(source)) throw Error('Use a list ID from the program directory.')
      if (!entry.sources.includes(source)) entry.sources.push(source)
    }
    accounts.set(handle, entry)
  }
  return [...accounts.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.handle.localeCompare(b.handle)
  )
}

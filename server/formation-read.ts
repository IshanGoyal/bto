import type { Catalog } from './store'
import { directory } from './directory'

// Only reviewed public directory accounts can enter the poll schedule. Never
// serialize the live Store, follow links in posts or send private watch lists.
export function formationAccounts(catalog: Catalog) {
  return directory(catalog)
    .people.flatMap(({ id, name, socialLinks }) =>
      socialLinks?.github ? [{ publicId: id, name, github: socialLinks.github }] : []
    )
    .sort((a, b) => a.publicId.localeCompare(b.publicId))
}

// Callers construct URLs from constant feeds, validated YC slugs or GitHub
// handles. Third-party redirects and unrestricted response sizes are disabled.
export function formationRequest(deadline: AbortSignal) {
  const budget = AbortSignal.any([deadline, AbortSignal.timeout(120000)])
  return async (url: string) => {
    budget.throwIfAborted()
    const target = new URL(url)
    if (target.protocol !== 'https:' || target.port || target.username || target.password)
      throw Error('Invalid public source')
    const response = await fetch(target, {
      headers: { 'User-Agent': 'p99.fyi/1.0 (public project and company research)' },
      signal: AbortSignal.any([budget, AbortSignal.timeout(8500)]),
      redirect: 'manual',
    })
    const max = 3_500_000
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > max) {
      await response.body?.cancel()
      if (!response.ok) throw Error('HTTP ' + response.status)
      throw Error('Unreadable public source')
    }
    const reader = response.body.getReader()
    const parts: Uint8Array[] = []
    let size = 0
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.length
        if (size > max) throw Error('Response too large')
        parts.push(value)
      }
    } finally {
      await reader.cancel()
    }
    const headers = new Headers()
    for (const key of ['content-type', 'x-ratelimit-remaining']) {
      const v = response.headers.get(key)
      if (v) headers.set(key, v)
    }
    return new Response(Buffer.concat(parts), { headers })
  }
}

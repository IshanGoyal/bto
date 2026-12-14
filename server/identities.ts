import type { Person } from '../src/types'
import { appendCredits, norm } from './companies'

export type IdentityReview = {
  pairs: { source: string; target: string; name: string; reason: string }[]
  handles: Record<string, string>
}

// Resolve reviewed IDs over disposable copies of the source data. A name is
// only a guard against a stale assignment. It is never a matching rule.
export function reconcileProfiles(
  people: Map<string, Person>,
  review: IdentityReview | undefined,
  protectedIds: Set<string>
) {
  const redirects = new Map<string, string>()
  if (!review) return redirects
  const nameKey = (s: string) => norm(s).replaceAll(' ', '')
  for (const { source, target, name, reason } of review.pairs) {
    const a = people.get(target),
      b = people.get(source)
    if (!a || !b || a === b || !reason.trim() || protectedIds.has(source)) continue
    if ([a, b].some((p) => nameKey(p.name) !== nameKey(name))) continue
    if (a.builder && b.builder) continue
    appendCredits(a, b)
    a.shaper = [...new Set([...a.shaper, ...b.shaper])]
    if (b.meetings) a.meetings = { ...b.meetings, ...a.meetings }
    if (!a.builder && b.builder) a.builder = b.builder
    if (!a.photo && b.photo) a.photo = b.photo
    redirects.set(source, target)
    people.delete(source)
  }
  for (const [h, id] of Object.entries(review.handles)) {
    const p = people.get(redirects.get(id) || id)
    if (p && !p.aliases.includes(h)) p.aliases.push(h)
  }
  return redirects
}

import type { Directory, PublicPerson } from './directory'

// Apply to an authenticated view only. Reject stale or ambiguous replacements.
export function reviewedDirectory(base: Directory, changes: PublicPerson[]): Directory {
  const byId = new Map(base.people.map((p) => [p.id, p]))
  const seen = new Set<string>()
  for (const row of changes) {
    const previous = byId.get(row.id)
    if (
      !row.id ||
      !row.name ||
      seen.has(row.id) ||
      !row.credits.length ||
      (previous && previous.name !== row.name)
    )
      throw Error('Invalid reviewed profile')
    seen.add(row.id)
    byId.set(row.id, row)
  }
  return { ...base, people: [...byId.values()] }
}

// Earlier releases stored the evidence categories as integers. Translate the
// categories, never the old point total, before ranking mixed editions.
export function normalizeDirectory(data: Directory): Directory {
  return {
    ...data,
    people: data.people.map((p) => {
      if (!p.basis || typeof p.basis.execution !== 'number') return p
      const { execution, repeat } = p.basis as unknown as { execution: number; repeat: number }
      return {
        ...p,
        basis: {
          ...p.basis,
          execution: execution === 3 ? 'release' : execution === 2 ? 'project' : 'research',
          repeat: repeat === 2 ? 'independent' : repeat === 1 ? 'supporting' : undefined,
        },
      }
    }),
  }
}

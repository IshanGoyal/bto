import { readCatalog } from '../server/store'
import type { Catalog } from '../server/store'
import type { Person } from '../src/types'
// Isolated performance fixture. No real identity, employer, accomplishment or web claim.
export function fixture(): Catalog {
  const { sectors } = readCatalog()
  const skills = [
    'Rust',
    'Python',
    'TypeScript',
    'robot manipulation',
    'battery storage',
    'evaluation',
    'cloud computing',
    'distributed systems',
    'neural networks',
    'analytics',
    'databases',
    'imaging',
    'fintech',
    'video',
    'space',
    'digital health',
    'robotics',
    'reinforcement learning',
    'manufacturing',
    'quantum computing',
  ]
  const people: Person[] = Array.from({ length: 100000 }, (_, i) => {
    const id = 'test' + i,
      org = 'Lab ' + Math.floor(i / 20),
      skill = skills[i % 20],
      sector = sectors[Math.floor(i / 20) % 26]
    const detail = skill + ' test project ' + i + ' in ' + sector.name.toLowerCase()
    return {
      id,
      name: 'Fixture Person ' + i,
      role: 'Engineer',
      org,
      kind: 'Engineer',
      aliases: [],
      sectors: [sector.id],
      shaper: [],
      claims: [
        {
          title: org,
          role: 'Engineer',
          detail,
          kind: 'Organization',
          skills: [skill],
          captured: '2026-12-11',
          source: 'Load test',
          url: 'https://example.invalid/' + id,
        },
      ],
    }
  })
  return { sectors, people, sources: [], updated: '2026-12-11' }
}

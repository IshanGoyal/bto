import assert from 'node:assert/strict'
import test from 'node:test'
import {
  indexDirectory,
  type Directory,
  type PublicPerson,
  type PublicCredit,
} from '../src/directory'
import { similarPeople } from '../src/similar'
import { risingCandidates } from '../src/rising'
import { eligible, rankPeople, readinessValue } from '../src/priority'
import { withPublicWork, publicUpdate } from '../src/public-work'
import { collectPublicWork } from '../server/public-work'
import { publicId } from '../server/pictures'

const date = '2026-12-15'
const id = publicId('oa-A123')
const paper: PublicCredit = {
  kind: 'Paper',
  role: 'Author',
  url: 'https://arxiv.org/abs/2611.12345',
  title: 'Ocean current prediction',
  published: '2026-11-02',
}
function person(id: string, extra: Partial<PublicPerson> = {}): PublicPerson {
  return {
    id,
    name: id,
    tags: [],
    teams: [],
    fields: [],
    credits: [
      { kind: 'Organization', title: id, url: 'https://example.org/' + id, role: 'Member' },
    ],
    ...extra,
  }
}
function directory(people: PublicPerson[]): Directory {
  return {
    sectors: [{ id: 'ai', name: 'Artificial intelligence' }],
    companies: [],
    sources: [],
    people,
  }
}
const basis = {
  identity: 'Reviewed bibliography',
  summary: 'Ocean current prediction.',
  execution: 'research',
  repeat: 'independent',
  sources: [],
  emerging: true,
} satisfies NonNullable<PublicPerson['basis']>

test('Rising admits dated work from verified emerging profiles and excludes leadership, founders and invalid dates', () => {
  const candidate = person(id, { basis, credits: [paper] })
  const pool = [
    candidate,
    { ...candidate, id: 'former', basis: { ...basis, prior: true } },
    { ...candidate, id: 'founder', readiness: { founding: 0 } },
    { ...candidate, id: 'executive', leadership: true },
    { ...candidate, id: 'established', basis: { ...basis, emerging: false } },
    { ...candidate, id: 'missing', basis: undefined },
    { ...candidate, id: 'incorrect', credits: [{ ...paper, published: '2026-11-31' }] },
  ]
  assert.deepEqual(
    risingCandidates(pool, date).map((r) => r.p.id),
    [id]
  )
})

test('Similar people ranks shared work above broad matches and excludes repeats, self and unrelated namesakes', () => {
  const me = person('me', { credits: [paper], tags: ['Oceanography'], fields: ['ai'] })
  const others = [
    person('unrelated', { name: me.name }),
    person('coworker', { credits: [paper, paper] }),
    person('topic', { tags: ['oceanography'] }),
    person('researcher', {
      credits: [{ ...paper, url: 'https://example.org/other', title: 'Ocean current dynamics' }],
    }),
    ...['e', 'b', 'a', 'd', 'c'].map((id) => person(id, { fields: ['ai'] })),
  ]
  const get = (people: PublicPerson[]) => similarPeople(indexDirectory(directory(people)), me)
  const rows = get([me, ...others])
  assert.deepEqual(
    rows.map((r) => r.p.id),
    ['coworker', 'topic', 'researcher', 'a', 'b']
  )
  assert.equal(rows[0].reason, paper.title)
  assert.deepEqual(get([...others.reverse(), me]), rows)
  assert.deepEqual(get([me, others.at(-1)!]), [])
})

test('Only matching first authors on dated, unretracted research enter the public response', async () => {
  const author = {
    author: { id: 'https://openalex.org/A123', display_name: 'Ada Example' },
    institutions: [{ display_name: 'Example Lab' }],
    author_position: 'first',
  }
  const second = {
    ...author,
    author_position: 'last',
    author: { id: 'A456', display_name: 'Other Author' },
  }
  const work = {
    title: 'Ocean measurements',
    doi: 'https://doi.org/10.1234/abc',
    type: 'article',
    authorships: [author, second],
    publication_date: date,
    is_retracted: false,
    hidden: 'ignore',
  }
  const invalid = [
    { is_retracted: true },
    { publication_date: '2026-12-16' },
    { publication_date: '2026-04-01' },
    { type: 'dataset' },
    { authorships: [{ ...author, author_position: 'middle' }, second] },
    { authorships: [{ ...author, institutions: [{ display_name: 'Other Lab' }] }, second] },
    {
      authorships: [
        { ...author, author: { ...author.author, display_name: 'Different Author' } },
        second,
      ],
    },
    { authorships: [{ ...author, author: { ...author.author, id: 'A321' } }, second] },
  ]
  const results = [
    work,
    work,
    ...invalid.map((item, i) => ({ ...work, ...item, doi: work.doi + i })),
  ]
  const roster = new Map([['oa-A123', { name: 'Ada Example', org: 'Example Lab' }]])
  const result = await collectPublicWork(
    date,
    async (url) => {
      assert.match(new URL(url).searchParams.get('filter')!, /author.id:A123,/)
      return Response.json({ results, meta: { count: results.length } })
    },
    roster
  )
  assert.deepEqual(result, {
    asOf: date,
    works: [{ id, title: work.title, url: work.doi, published: date, role: 'First author' }],
  })
  await assert.rejects(
    collectPublicWork(date, async () => Response.json({ results: [], meta: { count: 1 } }), roster)
  )
  await assert.rejects(
    collectPublicWork(date, async () => new Response(null, { status: 429 }), roster)
  )
})

test('The public feed strips extra fields, rejects unsafe URLs and adds distinct papers without moving original references', () => {
  const original = person(id, { credits: [paper], basis, readiness: { research: 0 } })
  const other = person('1234567890abcd')
  const data = directory([original, other])
  const row = {
    id,
    title: 'New result',
    url: 'https://doi.org/10.1000/Latest',
    published: date,
    role: 'First author',
  }
  const update = publicUpdate(
    {
      asOf: date,
      private: 'removed',
      works: [
        { ...row, notes: 'removed' },
        { ...row, url: 'https://doi.org/10.1000/latest', title: 'Different spelling' },
        { ...row, url: 'https://doi.org/10.48550/arXiv.2611.12345v2', title: 'Revision' },
        { ...row, url: 'https://doi.org/10.1000/variant', title: paper.title },
        { ...row, id: other.id },
        { ...row, url: 'javascript:alert(1)' },
        { ...row, published: '2026-11-31' },
        { ...row, published: '2026-12-16' },
        { ...row, role: 'Co-author' },
      ],
    },
    date
  )
  assert.equal(update.works.length, 5)
  assert.ok(!JSON.stringify(update).includes('removed'))
  const next = withPublicWork(data, update)
  assert.equal(next.people[0].credits.length, 2)
  assert.equal(next.people[0].credits[0], paper)
  assert.equal(next.people[0].credits[1].title, row.title)
  assert.equal(next.people[1], other)
  assert.equal(original.credits.length, 1)
  assert.equal(withPublicWork(next, update), next)
  assert.equal(risingCandidates(next.people, date)[0].latest.title, row.title)
  assert.throws(() => publicUpdate({ asOf: date, works: 'invalid' }, date))
})

test('Founding evidence overrides a score without assigning a rank or losing the work', () => {
  const candidate = person('builder', { basis, credits: [paper] })
  const founder = person('founder', { basis, readiness: { founding: 0 }, credits: [paper] })
  const unknown = person('unknown', { role: 'CEO' })
  assert.equal(readinessValue(unknown, date), 'Unknown')
  assert.equal(readinessValue({ readiness: { founding: 0 } }, date), 'N/A')
  assert.equal(readinessValue({ basis: { ...basis, prior: true } }, date), 'N/A')
  assert.equal(readinessValue(founder, date), 'N/A')
  assert.equal(typeof readinessValue(candidate, date), 'number')
  assert.equal(eligible(founder, 'meet'), false)
  assert.equal(eligible(founder, 'ranked'), true)
  const { rows, places } = rankPeople([{ p: founder }, { p: candidate }], date)
  assert.equal(places.has(founder.id), false)
  assert.equal(places.get(candidate.id)?.rank, 1)
  assert.equal(rows[1].p.credits[0], paper)
  const proof = {
    title: 'Chief Technology Officer and Co-Founder',
    url: 'https://example.org/team',
  }
  const sourced = person('sourced', { basis, credits: [{ ...paper, roleProof: proof }] })
  assert.equal(readinessValue(sourced, date), 'N/A')
  assert.equal(risingCandidates([sourced, founder], date).length, 0)
  assert.equal(
    readinessValue({ credits: [{ roleProof: { ...proof, title: 'Founding engineer' } }] }, date),
    'Unknown'
  )
})

test('A stock phrase in paper titles does not create a recommendation', () => {
  const a = person('first', { credits: [{ ...paper, title: 'Matrices are all you need' }] })
  const b = person('second', {
    credits: [{ ...paper, title: 'Satellites are all you need', url: 'https://example.org/other' }],
  })
  assert.deepEqual(similarPeople(indexDirectory(directory([a, b])), a), [])
})

test('public checks can renew or disable only the same reviewed account and person', () => {
  const url = 'https://github.com/reviewed'
  const prior = { id, url, checked: '2026-12-10', live: true }
  const current = { ...prior, checked: date, live: false }
  const base = directory([person(id, { socialLinks: { github: url }, socialChecks: [prior] })])
  const update = (...checks: unknown[]) => publicUpdate({ asOf: date, works: [], checks }, date)
  const clean = update(
    { ...current, private: 'hidden' },
    { ...current, url: url + '/repo' },
    { ...current, live: 'yes' },
    { ...current, checked: '2026-12-16' }
  )
  assert.deepEqual(clean.checks, [current])
  assert.deepEqual(withPublicWork(base, clean).people[0].socialChecks, [current])
  assert.deepEqual(base.people[0].socialChecks, [prior])
  for (const entry of [
    { ...current, id: publicId('other') },
    { ...current, url: 'https://github.com/other' },
    { ...current, checked: '2026-11-30' },
  ])
    assert.equal(withPublicWork(base, update(entry)), base)
})

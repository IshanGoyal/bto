import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guestIndex } from '../server/guest-search'
import type { Directory } from '../src/directory'

function fixture() {
  const people = Array.from({ length: 44 }, (_, i) => ({
    id: 'p' + i,
    name: 'Guest ' + i,
    org: 'Example',
    role: 'Designer',
    fields: ['art'],
    teams: ['Example'],
    tags: [],
    credits: [
      {
        kind: 'Project' as const,
        title: 'Illustration',
        role: 'Artist',
        url: 'https://example.org/art',
        org: 'Example',
        roleProof: { title: 'confidential', url: 'https://example.org/private' },
      },
    ],
    founder: { summary: 'confidential', evidence: {}, reviewed: '2026-12-23' },
    activeFounder: true,
    readiness: { project: 0 },
    notes: 'confidential',
    photo: {
      path: '/pfp/aaaaaaaaaaaaaaaa.webp',
      src: 'https://example.org/art',
      extra: 'confidential',
    },
  }))
  return {
    people,
    companies: [{ name: 'Example', sector: 'art', focus: 'Art', aliases: [] }],
    sectors: [{ id: 'art', name: 'Art' }],
    sources: [],
  } satisfies Directory
}
test('Guest pages cap public rows and never serialize review, proof or workspace fields', () => {
  const { query, photos } = guestIndex(fixture())
  const first = query(new URLSearchParams('view=People&team=Example&limit=5000'))
  assert.equal(first.people?.length, 35)
  assert.equal(first.total, 44)
  const rest = query(new URLSearchParams('view=People&offset=35'))
  assert.equal(rest.people?.length, 9)
  assert.equal(new Set([...first.people!, ...rest.people!].map((p) => p.id)).size, 44)
  assert(photos.has('/api/v1/portrait?file=aaaaaaaaaaaaaaaa.webp'))
  for (const args of [
    'view=People',
    'view=Suggest&q=Guest',
    'view=Profile&id=p2',
    'view=Networks',
    'view=Companies',
  ]) {
    const data = query(new URLSearchParams(args))
    assert.doesNotMatch(
      JSON.stringify(data),
      /confidential|roleProof|readiness|founder|activeFounder|notes|basis/
    )
  }
  assert.equal(query(new URLSearchParams('view=Profile&id=owner-only')).profile, null)
})

test('Network pages separate publications and sort all kinds by distinct people before paging', () => {
  const data: Directory = fixture()
  for (const [i, person] of data.people.entries()) {
    person.credits = i < 3 ? person.credits : []
    for (let n = 0; n < 14; n++) {
      if (i < 16 - n) {
        const paper = {
          kind: 'Paper' as const,
          title: 'Test paper ' + n,
          url: 'https://example.org/' + n,
          role: 'Author',
        }
        person.credits.push(paper, paper)
      }
    }
  }
  const { query } = guestIndex(data)
  const page = (q = '') => query(new URLSearchParams('view=Networks&page=1' + q)).networkPage!
  assert.deepEqual(page().counts, { communities: 0, research: 14, product: 1, all: 15 })
  assert.equal(page('&type=product').rows[0].name, 'Illustration')
  const first = page('&type=all')
  assert.equal(first.rows.length, 12)
  assert.equal(first.rows[0].count, 16)
  assert.equal(first.pages, 2)
  const second = query(new URLSearchParams('view=Networks&type=all&page=2')).networkPage!
  const rows = [...first.rows, ...second.rows]
  assert.equal(new Set(rows.map((x) => x.id)).size, 15)
  assert.ok(rows.every((x, i) => !i || x.count <= rows[i - 1].count))
  assert.equal(page('&q=paper').total, 14)
  assert.equal(page('&type=groups&q=paper').total, 0)
  assert.equal(page('&type=publications').total, 14)
  assert.ok(!JSON.stringify(first).includes('"ids"'))
})

test('Repeat filtering spans categories, counts a person once and follows the network into people', () => {
  const data: Directory = fixture()
  const group = {
    kind: 'Achievement' as const,
    title: 'Paradigm Fellowship 2026 · X list',
    role: 'Listed',
    url: 'https://x.com/i/lists/12/members',
  }
  const video = {
    kind: 'Project' as const,
    title: 'Developer talk',
    role: 'Presenter',
    url: 'https://youtu.be/abc',
  }
  const paper = {
    kind: 'Paper' as const,
    title: 'Study',
    role: 'Author',
    url: 'https://example.org/study',
  }
  const product = data.people[0].credits[0]
  data.people = data.people.slice(0, 5)
  data.people[0].credits = [group, video, paper, product]
  data.people[1].credits = [
    group,
    video,
    video,
    { ...video, url: 'https://www.youtube.com/watch?v=abc' },
  ]
  data.people[2].credits = [group, paper, { ...paper, url: 'https://example.org/mirror' }]
  data.people[3].credits = [
    group,
    product,
    { ...product, title: 'Same project', url: product.url + '#team' },
  ]
  data.people[4].credits = [
    group,
    { ...group, title: 'Other · X list', url: 'https://x.com/i/lists/13/members' },
  ]
  const { query } = guestIndex(data)
  const page = (repeat: string) =>
    query(new URLSearchParams({ view: 'Networks', page: '1', repeat })).networkPage!
  assert.deepEqual(page('').counts, { all: 3, communities: 1, research: 1, product: 1 })
  assert.equal(page('').rows[0].count, 5)
  for (const row of page('1').rows) {
    assert.equal(row.count, 1)
    const roster = query(new URLSearchParams({ view: 'People', group: row.id, repeat: '1' }))
    assert.equal(roster.total, 1)
    assert.equal(roster.people![0].id, data.people[0].id)
  }
  assert.equal(page('1').rows.length, 3)
})

test('Classifies work by what was released even when it shares a blog platform', () => {
  const data: Directory = fixture()
  for (const p of data.people)
    p.credits = [
      'Introducing our Training API',
      'How we built our multi-agent research system',
      'OWE-Bench',
    ].map((title, i) => ({
      kind: 'Project',
      title,
      url: 'https://example.org/blog/' + i,
      role: 'Author',
    }))
  const { query } = guestIndex(data)
  const page = query(new URLSearchParams('view=Networks&page=1')).networkPage!
  assert.deepEqual(page.counts, { all: 1, communities: 0, research: 1, product: 0 })
  assert.deepEqual(Object.fromEntries(page.rows.map((r) => [r.name, r.category])), {
    'OWE-Bench': 'research',
  })
})

test('A network with no qualifying people stays accessible from the unfiltered view', () => {
  const { query } = guestIndex(fixture())
  const page = (repeat: string) =>
    query(new URLSearchParams({ view: 'Networks', page: '1', repeat })).networkPage!
  const original = page('').rows[0]
  assert.equal(original.count, 44)
  assert.equal(page('1').total, 0)
  assert.equal(
    query(new URLSearchParams({ view: 'People', group: original.id, repeat: '1' })).total,
    0
  )
  assert.equal(query(new URLSearchParams({ view: 'People', group: original.id })).total, 44)
})

test('YC is a community, with no private review or repeat work inferred from membership', () => {
  const data: Directory = fixture()
  data.people[1].name = data.people[0].name
  for (const person of data.people.slice(0, 2)) {
    person.ycBatches = ['S15', 'W21']
    person.ycReview = {
      stage: 'confidential',
      note: 'private note',
      history: 'private history',
      ended: '',
      acquired: '',
      recent: true,
      active: 1,
      date: '2026-12-24',
    }
  }
  const { query } = guestIndex(data)
  const search = (params: string) => query(new URLSearchParams(params))
  const group = search('view=People&group=yc')
  assert.equal(group.total, 2)
  assert.equal(new Set(group.people?.map((p) => p.id)).size, 2)
  assert.equal(search('view=People&group=yc&repeat=1').total, 0)
  assert.equal(search('view=People&q=recent+transition').total, 0)
  const profile = search('view=Profile&id=p0').profile
  assert.deepEqual(profile?.ycBatches, ['S15', 'W21'])
  assert.doesNotMatch(JSON.stringify([group, profile]), /ycReview|private history|confidential/)
  assert.equal(search('view=Networks&type=communities&q=YC').networkPage?.rows[0]?.id, 'yc')
  const name = 'Y Combinator founders'
  assert.equal(group.group, name)
  assert.equal(search('view=Networks&q=YC').networks?.[0]?.name, name)
  assert.equal(search('view=Networks&page=1&q=Y+Combinator').networkPage?.rows[0]?.name, name)
  assert.equal(search('view=People&q=YC').total, 2)
  assert.equal(search('view=People&q=Y+Combinator').total, 2)
})

test('A launch byline stays searchable on the person and company without creating a product team', () => {
  const d: Directory = fixture()
  const title = 'Introducing Supabase Knowledge Base'
  for (const p of d.people) {
    p.role = 'Project credit'
    p.credits = [
      {
        kind: 'Project',
        role: 'Author',
        title,
        url: 'https://supabase.com/blog/knowledge-base',
        org: 'Example',
      },
    ]
  }
  const { query } = guestIndex(d)
  const get = (args: Record<string, string>) => query(new URLSearchParams(args))
  assert.equal(get({ view: 'Networks', type: 'product' }).total, 0)
  const team = get({ view: 'People', team: 'Example' })
  assert.equal(team.total, d.people.length)
  assert.equal(team.people![0].role, 'Article author')
  assert.equal(get({ view: 'People', q: 'Knowledge Base' }).people![0].work.title, title)
  assert.equal(get({ view: 'Profile', id: d.people[0].id }).profile!.credits[0].title, title)
})
test('Repository contributors share a project but keep separate author links', () => {
  const d: Directory = fixture()
  for (const p of d.people)
    p.credits = [
      {
        kind: 'Project',
        role: 'Contributor · 2 commits',
        title: 'Reth',
        org: 'Reth',
        url: 'https://github.com/paradigmxyz/reth/commits?author=' + p.id,
      },
    ]
  const { query } = guestIndex(d)
  const page = query(new URLSearchParams('view=Networks&type=product&q=Rust')).networkPage!
  assert.equal(page.total, 1)
  assert.equal(page.rows[0].count, 44)
  const members = query(new URLSearchParams({ view: 'People', group: page.rows[0].id })).people!
  assert(members.every((p) => p.work.url.endsWith('author=' + p.id)))
})

test('YC browsing applies editorial order before paging without exposing owner research', () => {
  const data: Directory = fixture()
  data.ycOrder = ['p41', 'p0']
  for (const p of data.people) p.ycBatches = ['S24']
  data.people[0].ycReview = {
    stage: 'owner stage', note: '', history: '', ended: '', acquired: '',
    recent: true, active: 0, date: '2026-12-24',
    research: {
      position: 1, status: 'private status', evidence: 'owner observation',
      next: 'owner action', links: ['https://example.org/owner-only']
    }
  }
  const { query } = guestIndex(data)
  const find = (s: string) => query(new URLSearchParams(s))
  for (const s of ['group=yc', 'q=YC', 'q=Y+Combinator']) {
    const first = find('view=People&' + s)
    const next = find('view=People&offset=35&' + s)
    assert.deepEqual(first.people?.slice(0, 2).map(p => p.id), data.ycOrder)
    assert.equal(new Set([...first.people!, ...next.people!].map(p => p.id)).size, 44)
    assert.doesNotMatch(JSON.stringify(first), /ycOrder|ycReview|owner observation|private status/)
  }
  assert.equal(find('view=People&group=yc&q=Guest+0').people?.[0]?.id, 'p0')
  assert.equal(find('view=People&group=yc&q=recent+transition').total, 0)
  assert.doesNotMatch(JSON.stringify(find('view=Profile&id=p0')), /ycOrder|ycReview|owner-only/)
})

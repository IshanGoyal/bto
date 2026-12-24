import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProfilePicture } from '../src/ProfilePicture'
import { profilePhoto, publicId } from '../server/pictures'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directory } from '../server/directory'
import { addOlympiads, chemistryURL } from '../server/olympiads'
import {
  creditTitleUrl,
  findPeople,
  indexDirectory,
  searchDirectory,
  suggestDirectory,
} from '../src/directory'
import type { Catalog } from '../server/store'
import type { Person, Claim } from '../src/types'
const work: Claim = {
  kind: 'Project',
  title: 'Walking robot',
  detail: 'PRIVATE_DETAIL',
  skills: ['Robotics'],
  captured: '2026-01-01',
  role: 'Contributor',
  source: 'Project',
  url: 'https://example.org/work',
  org: 'Example',
}
const person = (id: string, name: string): Person => ({
  id,
  name,
  org: 'Example',
  role: 'PRIVATE_ROLE',
  aliases: ['PRIVATE_ALIAS'],
  sectors: ['robotics'],
  kind: 'Engineer',
  shaper: [],
  claims: [work],
  builder: { links: [], why: 'PRIVATE_THESIS' },
  meetings: {
    Example: {
      status: 'Self',
      proof: 'https://example.org',
      rank: 1,
      role: 'Engineer',
      why: 'PRIVATE_RANK',
    },
  },
})
const project = (people: Person[]): Catalog => ({
  people,
  updated: '2026-01-01',
  companies: [{ name: 'Example', aliases: [], sector: 'robotics', focus: 'Robots' }],
  sectors: [{ id: 'robotics', name: 'Robotics', topic: 'Robots', labels: [] }],
  sources: [],
})
test('The static directory projects only public evidence and never carries workspace records', () => {
  const p = person('PRIVATE_ID', 'Cedar Example')
  p.claims = [
    work,
    { ...work, kind: 'Role change', title: 'PRIVATE_TIP' },
    { ...work, kind: 'Report', title: 'PRIVATE_POST' },
    { ...work, role: 'Work history', title: 'PRIVATE_NOTES' },
    { ...work, title: 'PRIVATE_CORRECTION', source: 'Manual correction' },
    { ...work, url: 'https://example.org/?token=PRIVATE_TOKEN' },
  ]
  const data = directory(project([p, person('reported-person', 'PRIVATE_PERSON')]), [
    person('new', 'PRIVATE_ADDITION'),
  ])
  assert.doesNotMatch(
    JSON.stringify(data),
    /PRIVATE|meetings|workUrl|builder|shaper|pinned|note|why|proof|rank/
  )
  assert.equal(data.people.length, 1)
  assert.equal(data.people[0].credits.length, 1)
  assert.equal(data.people[0].credits[0].url, work.url)
})
test('Company links use reviewed homepages and preserve the original citation', () => {
  const p = person('example', 'Cedar Example')
  const url = 'https://investor.example.org/portfolio'
  const org: Claim = { ...work, kind: 'Organization', title: 'Example', url }
  p.claims = [org, { ...org, title: 'Example Labs' }, { ...org, title: 'Unknown' }, work]
  const catalog = project([p])
  catalog.companies![0].aliases = ['Example Labs']
  const sites = { Example: 'https://company.example.org/' }
  const [company, alias, unknown, projectCredit] = directory(catalog, [], sites).people[0].credits
  assert.equal(creditTitleUrl(company), sites.Example)
  assert.equal(creditTitleUrl(alias), sites.Example)
  assert.equal(company.url, url)
  assert.equal(creditTitleUrl(unknown), undefined)
  assert.equal(unknown.url, url)
  assert.equal(creditTitleUrl(projectCredit), work.url)
  assert.throws(() => directory(catalog, [], { Example: url }), /Invalid homepage/)
  assert.throws(
    () => directory(catalog, [], { Example: 'javascript:alert(1)' }),
    /Invalid homepage/
  )
})

test('Visitors can search a source, field, company, misspelled name or shared project', () => {
  const data = directory(project([person('a', 'Cedar Example'), person('b', 'Rye Example')]))
  const index = indexDirectory(data)
  assert.equal(index.networks.length, 1)
  assert.equal(findPeople(index, 'Cedr Example').length, 1)
  assert.equal(findPeople(index, 'robot', 'robotics', 'Example').length, 2)
  assert.equal(findPeople(index, 'walking', '', '', index.networks[0].id).length, 2)
  assert.equal(findPeople(index, 'PRIVATE_THESIS').length, 0)
})

test('Home suggestions link to public results and field counts agree with the directory', () => {
  const catalog = project([person('a', 'Cédar Example'), person('b', 'Rye Example')])
  catalog.companies![0].aliases.push('Example Labs')
  const index = indexDirectory(directory(catalog))
  const first = (q: string) => suggestDirectory(index, q)[0].params
  assert.deepEqual(first('Example Labs'), { team: 'Example' })
  assert.deepEqual(first('robotics'), { field: 'robotics' })
  assert.equal(suggestDirectory(index, 'Robotics')[0].exact, true)
  assert.equal(index.fieldCounts.get('robotics'), findPeople(index, '', 'robotics').length)
  assert.deepEqual(first('walking robot'), { group: index.networks[0].id })
  const { id, q } = first('cedar')
  assert.equal(index.byId.get(id)?.name, 'Cédar Example')
  assert.equal(q, 'Cédar Example')
  assert.deepEqual(suggestDirectory(index, '  '), [])
  assert.deepEqual(suggestDirectory(index, 'PRIVATE_THESIS'), [])
})

test('Olympiad counts distinct medalists, keeps every year, and ignores title-only mentions', () => {
  const people = [person('a', 'Cedar Example'), person('b', 'Rye Example')]
  people[1].claims = [
    { ...work, kind: 'Paper', title: 'Solving Olympiad geometry' },
    work,
    { ...work, title: 'Geometry tools', url: 'https://example.org/drawing' },
  ]
  addOlympiads(people, {
    captured: '2026-12-14',
    biology: {},
    people: [
      [
        'a',
        'Cedar Example',
        [
          ['IMO', 2017, 'Gold', 'Canada', '123'],
          ['IMO', 2016, 'Gold', 'Canada', '123'],
          ['IOI', 2017, 'Silver', 'Canada', '43'],
        ],
      ],
      ['olympiad-00000000000000000001', 'Fern Example', [['IChO', 2014, 'Bronze', 'Germany', '']]],
    ],
  })
  const index = indexDirectory(directory(project(people)))
  const all = searchDirectory(index, 'Olympiads')
  assert.equal(all.rows.length, 2)
  assert.equal(all.counts.get('IMO'), 1)
  assert.equal(all.counts.get('IOI'), 1)
  assert.equal(all.counts.get('IChO'), 1)
  assert.equal(findPeople(index, 'Math olympiad')[0].awards.length, 2)
  assert.equal(findPeople(index, 'IOI gold').length, 0)
  assert.equal(findPeople(index, 'informatics olympiad 2016').length, 0)
  assert.equal(findPeople(index, 'IOI silver 2017')[0].p.org, 'Example')
  assert.equal(findPeople(index, 'IOI silver 2017')[0].work.result?.team, 'Canada')
  assert.equal(findPeople(index, 'olympiad geometry')[0].p.name, 'Rye Example')
  assert.equal(findPeople(index, 'Olympiad', 'robotics').length, 1)
  assert.equal(findPeople(index, 'Olympiad', '', 'Example').length, 1)
  assert.equal(findPeople(index, 'chemistry olympiad')[0].work.url, chemistryURL(2014))
  assert.equal(findPeople(index, 'IChO')[0].p.org, undefined)
})
test('Unreviewed identity assignments and duplicate awards fail closed', () => {
  const people = [person('a', 'Cedar Example')]
  const captured = '2026-12-14'
  assert.throws(() =>
    addOlympiads(people, {
      captured,
      biology: {},
      people: [['a', 'Different Name', [['IMO', 2018, 'Gold', 'Canada', '12']]]],
    })
  )
  assert.throws(() =>
    addOlympiads(people, {
      captured,
      biology: {},
      people: [
        [
          'a',
          'Cedar Example',
          [
            ['IMO', 2018, 'Gold', 'Canada', '12'],
            ['IMO', 2018, 'Gold', 'Canada', '12'],
          ],
        ],
      ],
    })
  )
  people[0].claims.push({
    ...work,
    kind: 'Achievement',
    date: '2014',
    result: { event: 'IChO', team: 'Canada', medal: 'Gold' },
    url: chemistryURL(2014) + '&token=PRIVATE_TOKEN',
  })
  assert.doesNotMatch(JSON.stringify(directory(project(people))), /PRIVATE_TOKEN/)
})

test('A thumbnail needs the reviewed ID, name and credit and never takes an arbitrary image URL', () => {
  const key = publicId('example')
  const entry = {
    name: 'Cedar',
    credit: work.url,
    file: '0011223344556677.webp',
    src: 'https://example.org/team',
  }
  const pictures = { [key]: entry }
  assert.deepEqual(profilePhoto(key, 'Cedar', [work], pictures), {
    path: '/pfp/' + entry.file,
    src: entry.src,
  })
  assert.equal(profilePhoto('other', 'Cedar', [work], pictures), undefined)
  assert.equal(profilePhoto(key, 'Another', [work], pictures), undefined)
  assert.equal(profilePhoto(key, 'Cedar', [], pictures), undefined)
  for (const change of [
    { file: '../secret.webp' },
    { file: 'https://example.org/photo' },
    { src: 'https://example.org/secret?token=KEY' },
    { src: 'javascript:alert(1)' },
    { license: 'https://example.org/' },
  ])
    assert.equal(profilePhoto(key, 'Cedar', [work], { [key]: { ...entry, ...change } }), undefined)
})

test('A missing photo uses a neutral placeholder and a sourced thumbnail loads lazily', () => {
  const placeholder = renderToStaticMarkup(createElement(ProfilePicture, { size: 64 }))
  assert.match(placeholder, /Photo unavailable/)
  assert.doesNotMatch(placeholder, /<img/)
  const photo = renderToStaticMarkup(
    createElement(ProfilePicture, { src: '/pfp/0011223344556677.webp' })
  )
  assert.doesNotMatch(photo, /Photo unavailable/)
  assert.match(photo, /<img.*loading="lazy"/)
  assert.match(photo, /src="\/pfp\/0011223344556677.webp"/)
})

test('Company and text searches include people with and without photos', () => {
  const data = directory(project([person('one', 'Cedar Example'), person('two', 'Maple Example')]))
  const cedar = data.people.find((p) => p.name === 'Cedar Example')!
  cedar.photo = { path: '/pfp/0011223344556677.webp', src: work.url }
  const index = indexDirectory(data)
  const results = (q: string) => searchDirectory(index, q, '', 'Example').rows.map((r) => r.p.name)
  assert.deepEqual(results(''), ['Cedar Example', 'Maple Example'])
  assert.deepEqual(results('Maple'), ['Maple Example'])
})

test('Company rankings distinguish active founders, previous founders and reviewed presenters', () => {
  const current = person('current', 'Current Example')
  const org: Claim = {
    ...work,
    kind: 'Organization',
    title: 'Example',
    role: 'CEO',
    evidence: 'Reviewed',
  }
  current.claims = [
    { ...org, title: 'Earlier', role: 'Founder', url: 'https://example.org/earlier' },
    org,
  ]
  const past = person('past', 'Past Example')
  past.org = 'Example · past'
  past.claims = [{ ...org, role: 'Co-founder' }]
  const author = person('writer', 'Author Example')
  author.claims = [{ ...work, evidence: 'Reviewed', role: 'Author' }]
  const data = directory(
    project([current, past, author, person('unknown', 'Unknown Example')]),
    [],
    {},
    {
      reviewed: '2026-01-01',
      talks: [
        {
          company: 'Example',
          title: 'Robotics demo',
          video: 'abcdef12345',
          date: '2025-12-01',
          speakers: ['New Example', 'New Example', 'Current Example'],
        },
      ],
      founders: [
        {
          name: current.name,
          company: 'Example',
          anchor: 'Example',
          url: 'https://example.org/founding',
          role: 'Co-founder',
        },
      ],
    }
  )
  const index = indexDirectory(data)
  const founder = searchDirectory(index, current.name).rows[0].p
  assert.equal(founder.activeFounder, true)
  assert.equal(founder.role, 'Co-founder · CEO')
  assert.equal(founder.credits[founder.readiness!.founding!].title, 'Example')
  assert.equal(searchDirectory(index, past.name).rows[0].p.activeFounder, undefined)
  const speakers = searchDirectory(index, '', '', 'Example', undefined, 'talk').rows
  assert.equal(speakers.length, 2)
  const emerging = searchDirectory(index, '', '', 'Example', undefined, undefined, 'meet').rows
  assert.deepEqual(emerging.map((r) => r.p.name).sort(), ['Author Example', 'New Example'])
  const speaker = emerging.find((r) => r.p.name === 'New Example')!.p
  assert.equal(speaker.credits.length, 1)
  assert.equal(speaker.basis?.execution, 'talk')
  assert.equal(speaker.basis?.sources[0].published, '2025-12-01')
  assert.equal(speaker.basis?.repeat, undefined)
})

import { applyCreditBatch, type CreditBatch } from '../server/credited-work'

test('Reviewed credits preserve roles sharing a source and reject stale batches atomically', () => {
  const p = person('one', 'A Example')
  p.claims = [{ ...work, kind: 'Organization', title: 'Example' }]
  const people = [p]
  const companies = project(people).companies!
  const batch: CreditBatch = {
    reviewed: '2026-12-22',
    profiles: [{
      id: publicId(p.id), name: p.name, company: 'Example', anchor: work.url,
      credits: [{ title: 'Robot', role: 'Author', date: '2026-01-01', url: 'https://example.org/robot' }],
      founder: { company: 'Other', url: work.url },
    }],
  }
  const stale = { ...batch.profiles[0], id: publicId('missing') }
  assert.throws(() => applyCreditBatch(people, companies, { ...batch, profiles: [...batch.profiles, stale] }))
  assert.equal(p.claims.length, 1)
  applyCreditBatch(people, companies, batch)
  applyCreditBatch(people, companies, batch)
  assert.equal(p.claims.length, 3)
  assert.equal(p.claims[2].role, 'Founder')
})

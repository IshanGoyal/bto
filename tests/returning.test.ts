import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eligible, founderScore, readinessAssessment, type FounderBasis } from '../src/priority'
import { hasFoundingRole } from '../src/founders'
import { guestIndex } from '../server/guest-search'
import { indexDirectory, type Directory } from '../src/directory'

test('only explicitly reviewed returners with distinct sources can reenter scoring', () => {
  const basis: FounderBasis = {
    emerging: true, prior: true, execution: 'project', role: 'Co-creator',
    summary: 'Previous founder', repeat: 'independent',
    sources: ['a', 'b'].map(text => ({ text, url: 'https://example.org/' + text })),
  }
  const date = '2026-12-24'
  assert.equal(readinessAssessment({ basis }, date), 'N/A')
  basis.returning = true
  assert(hasFoundingRole({ basis }))
  assert(eligible({ basis }, 'meet'))
  assert.equal(founderScore(basis, date).value, 3)
  assert.deepEqual(readinessAssessment({ basis }, date), founderScore(basis, date))
  assert.equal(readinessAssessment({ basis, activeFounder: true }, date), 'N/A')
  assert.equal(eligible({ basis, activeFounder: true }, 'meet'), false)
  basis.sources[1] = basis.sources[0]
  assert.equal(founderScore(basis, date).value, 'N/A')
})

test('pending program checks are owner-only and do not confer membership', () => {
  const data: Directory = { sectors: [], companies: [], sources: [], people: ['a', 'b'].map(id => ({
    id, name: id, programCheck: 'Paradigm Fellowship', fields: [], tags: [], teams: [],
    credits: [{ title: 'Sample product', url: 'https://example.org', kind: 'Project', role: 'Product' }]
  })) }
  assert.equal(indexDirectory(data).groups.get('paradigm-review')?.ids.length, 2)
  const { query } = guestIndex(data)
  assert.equal(query(new URLSearchParams('view=People&group=paradigm-review')).total, 0)
  assert(!query(new URLSearchParams('view=Profile&id=a')).profile?.programCheck)
})

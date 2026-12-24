import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { directoryLink, hostedPath } from '../src/routes'

const route = (s: string) => hostedPath(new URL(s, 'https://p99.fyi'))
test('legacy bookmarks migrate once, preserving search, profiles and rosters', () => {
  for (const [old, path] of [
    ['/#explore', '/'],
    ['/#explore?view=People', '/people'],
    ['/#explore?view=Companies&q=A%26B', '/companies?q=A%26B'],
    ['/#explore?view=Networks', '/networks'],
    ['/#explore?id=abc', '/people?id=abc'],
    ['/#explore?team=A+B&sort=meet', '/people?team=A+B&sort=meet'],
    ['/#explore?view=Home&sort=rising&id=abc', '/?sort=rising&id=abc'],
    ['/?workspace=1#brief', '/workspace#brief'],
    ['/#brief/formation', '/workspace#brief/formation'],
    ['/workspace#explore', '/workspace#explore'],
  ]) {
    assert.equal(route(old), path)
    assert.equal(route(path), path)
  }
  assert.equal(directoryLink(new URLSearchParams({ id: 'a+b' })), '/people?id=a%2Bb')
})

test('direct hosted links serve the app shell without capturing API or photo routes', () => {
  const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const paths = rewrites.filter((r: { destination: string }) => r.destination === '/index.html')
  assert.deepEqual(paths.map((r: { source: string }) => r.source).sort(), [
    '/companies',
    '/networks',
    '/people',
    '/workspace',
  ])
})

test('installing the directory opens Home and owner notifications open the workspace', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.equal(manifest.start_url, '/')
  assert.match(readFileSync('public/sw.js', 'utf8'), /openWindow\(['"]\/workspace['"]\)/)
})

test('deep links preserve punctuation and multiple filters without duplicating the path', () => {
  const query = new URLSearchParams({
    view: 'People',
    q: 'C++ & ML? #1',
    team: 'Research / Development',
    field: 'ai',
    id: 'user-1',
  })
  const path = directoryLink(query)
  assert.equal(route(path), path)
  assert.equal(route('/#explore?' + query), path)
  assert.equal(query.get('view'), 'People')
  assert.equal(new URL(path, 'https://p99.fyi').searchParams.get('q'), 'C++ & ML? #1')
  assert.equal(route('/companies?view=People&q=AI'), '/companies?q=AI')
})

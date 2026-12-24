import { createServer } from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fork } from 'node:child_process'
import { Store } from './store'
import { seedDiscovery } from './seed'
import { programAccounts } from './accounts'
import { dispatch } from './api'
const port = Number(process.env.PORT || 4317)
const dev = process.argv.includes('--dev')
const vite = dev
  ? await (await import('vite')).createServer({ server: { middlewareMode: true }, appType: 'spa' })
  : null
fs.mkdirSync('.local', { recursive: true })
const fixtureMode = process.argv.includes('--fixture')
const isolated = process.argv.includes('--isolated')
const store = fixtureMode
  ? new Store((await import('../scripts/fixture')).fixture(), ':memory:')
  : new Store(undefined, isolated ? ':memory:' : undefined, true)
if (!fixtureMode) {
  seedDiscovery(store)
  store.rebuild()
}
if (fixtureMode) console.log('Synthetic index starting', store.people.length)
let busy = false
function schedule(force = false) {
  const refresh = store.get<any>('refresh', null)
  const last = Date.parse(refresh?.started || '')
  if (
    busy ||
    (!force && Number.isFinite(last) && Date.now() - last < (refresh.checked ? 864e5 : 3600e3))
  )
    return
  busy = true
  const job = fork('scripts/refresh.ts', [], { execArgv: ['--import', 'tsx'] })
  job.once('exit', () => {
    busy = false
    const r = store.get<any>('refresh', null)
    if (r?.added || r?.updated || r?.signalCheck) store.rebuild()
  })
}
const types: Record<string, string> = {
  '.webmanifest': 'application/manifest+json',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
}
const server = createServer(async (req, res) => {
  const host = req.headers.host || ''
  if (
    !['localhost:' + port, '127.0.0.1:' + port, '[::1]:' + port].includes(host) ||
    (req.headers.origin && req.headers.origin !== 'http://' + host)
  ) {
    res.writeHead(403).end()
    return
  }
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  const url = new URL(req.url || '/', 'http://localhost')
  if (!url.pathname.startsWith('/api/')) {
    if (vite) {
      vite.middlewares(req, res)
      return
    }
    const file = path.resolve('dist', '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    if (
      !file.startsWith(path.resolve('dist') + path.sep) ||
      !fs.statSync(file, { throwIfNoEntry: false })?.isFile()
    ) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream')
    if (url.pathname.startsWith('/assets/'))
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable')
    fs.createReadStream(file).pipe(res)
    return
  }
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  const send = (v: unknown) => res.end(JSON.stringify(v))
  try {
    const chunks: Buffer[] = []
    let size = 0
    for await (const buf of req) {
      size += buf.length
      if (size > 2100000) throw Error('Request too large')
      chunks.push(buf)
    }
    const raw = Buffer.concat(chunks)
    const route = url.pathname.slice(8)
    if (req.method === 'POST' && !req.headers['x-bto']) throw Error('Expected local request')
    const input = raw.length && route !== 'voice' ? JSON.parse(raw.toString()) : {}
    if (
      route === 'program-lists/import' &&
      req.method === 'POST' &&
      process.env.BTO_CONTAINER !== '1' &&
      req.headers.origin === 'http://' + host
    )
      return send(programAccounts(store, input.accounts))
    if (route === 'session') return send({ authenticated: true, cloud: false })
    send(
      await dispatch(
        store,
        route,
        url,
        req.method || 'GET',
        input,
        raw,
        fixtureMode || isolated ? undefined : () => schedule(true)
      )
    )
  } catch (err) {
    res.statusCode = 400
    send({ error: err instanceof Error ? err.message : 'Invalid request' })
  }
})
server.listen(port, process.env.BTO_CONTAINER === '1' ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('p99.fyi · http://127.0.0.1:' + port)
  void store.warm()
  if (!fixtureMode && !isolated && !process.env.BTO_NO_REFRESH) {
    setTimeout(schedule, 10000).unref()
    setInterval(schedule, 900000).unref()
  }
})

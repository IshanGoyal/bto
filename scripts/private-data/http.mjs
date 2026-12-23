import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { check, root } from './safety.mjs'

const get = new Set([
  'brief',
  'companies',
  'program-lists',
  'builders',
  'stats',
  'saved',
  'profile',
  'audit',
])
const post = new Set(['facets', 'neighborhood', 'search', 'change'])
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
}
export async function serve(store, photos, port) {
  const { dispatch } = await import('../../server/api.ts')
  const dist = path.join(root, 'dist')
  check(
    fs.existsSync(path.join(dist, 'index.html')),
    'Build the local demo UI before using data:dev'
  )
  const server = http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port
    const origin = 'http://' + host
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
    )
    const deny = (code) => {
      res.writeHead(code)
      res.end()
    }
    try {
      const h = req.headers
      if (
        h.host !== host ||
        (h.origin && h.origin !== origin) ||
        Object.keys(h).some((k) => /^(?:forwarded|x-forwarded-|x-real-ip|via$)/.test(k)) ||
        !['same-origin', 'none', undefined].includes(h['sec-fetch-site'])
      )
        return deny(403)
      const url = new URL(req.url, origin)
      if (url.origin !== origin) return deny(403)
      const name = url.pathname
      if (req.method === 'GET') {
        if (/^\/pfp\/[a-f\d]{16}\.(?:webp|jpg|png)$/.test(name) && photos[name.slice(5)]) {
          res.setHeader('Content-Type', mime[path.extname(name)])
          return res.end(Buffer.from(photos[name.slice(5)], 'base64'))
        }
        // Never serve the working directory, a public directory export, or a service worker.
        if (name === '/' || /^\/(?:assets\/[\w.-]+|wave\.svg|icon-\d+\.png)$/.test(name)) {
          const file = path.join(dist, name === '/' ? 'index.html' : name)
          const type = mime[path.extname(file)]
          if (!type || !fs.existsSync(file) || fs.realpathSync(file) !== file) return deny(404)
          res.setHeader('Content-Type', type)
          return res.end(fs.readFileSync(file))
        }
      }
      const route = /^\/api\/v1\/([a-z-]+)$/.exec(name)?.[1]
      if (!route) return deny(404)
      res.setHeader('Content-Type', 'application/json')
      if (req.method === 'GET' && route === 'session')
        return res.end(
          JSON.stringify({ authenticated: true, cloud: false, privateDevelopment: true })
        )
      let input
      if (req.method === 'POST' && post.has(route)) {
        if (h.origin !== origin || h['x-bto'] !== '1' || h['content-type'] !== 'application/json')
          return deny(403)
        let size = 0
        const parts = []
        for await (const chunk of req) {
          size += chunk.length
          if (size > 1024 * 1024) return deny(413)
          parts.push(chunk)
        }
        input = JSON.parse(Buffer.concat(parts).toString())
      } else if (req.method !== 'GET' || !get.has(route)) return deny(404)
      const result = await dispatch(store, route, url, req.method, input, Buffer.alloc(0))
      res.end(JSON.stringify(result))
    } catch {
      deny(400)
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  process.stdout.write(
    JSON.stringify({ loopback: server.address().port, mode: 'private development' }) + '\n'
  )
  await new Promise((resolve) => {
    const stop = () => {
      server.close(resolve)
      server.closeAllConnections()
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
}

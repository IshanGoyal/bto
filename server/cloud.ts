import { guestSearch, guestPortrait } from './guest-search'
import { privateCatalog, privatePhoto } from './private-catalog'
import { ownerReviews } from './owner-reviews'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { gzipSync, gunzipSync } from 'node:zlib'
import { BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { sendNotification, type PushSubscription } from 'web-push'
import { Store } from './store'
import { snapshot, initialState, hydrate, type Snapshot } from './snapshot'
import { dispatch } from './api'
import { refresh } from './refresh'
import { authorized, login, sessionCookie, same } from './auth'
import { dateInLA } from '../src/daily'
import { publicFeed } from './public-work'

const stateKey = 'workspace/state-v1.gz'
export type Persistence = {
  load: (previous?: string) => Promise<{ state: Snapshot; etag: string } | null | undefined>
  save: (state: Snapshot, etag?: string) => Promise<string>
  backup: (state: Snapshot) => Promise<void>
}
const encode = (s: Snapshot) => gzipSync(JSON.stringify(s))
const blob: Persistence = {
  async load(previous) {
    const res = await get(stateKey, { access: 'private', useCache: false, ifNoneMatch: previous })
    if (!res) return null
    if (res.statusCode === 304) return
    return {
      state: JSON.parse(
        gunzipSync(Buffer.from(await new Response(res.stream).arrayBuffer())).toString()
      ),
      etag: res.blob.etag,
    }
  },
  async save(state, etag) {
    const result = await put(stateKey, encode(state), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ifMatch: etag,
      contentType: 'application/gzip',
      cacheControlMaxAge: 60,
    })
    return result.etag
  },
  async backup(state) {
    const bytes = encode(state)
    const saved = await put('backups/' + dateInLA() + '.json.gz', bytes, {
      access: 'private',
      addRandomSuffix: true,
      ttlDays: 30,
      contentType: 'application/gzip',
    })
    const copy = await get(saved.pathname, { access: 'private', useCache: false })
    if (
      !copy?.stream ||
      !bytes.equals(Buffer.from(await new Response(copy.stream).arrayBuffer()))
    ) {
      throw Error('Backup could not be read back')
    }
  },
}
const allowedPush = (value: string) => {
  try {
    const u = new URL(value)
    return (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/.test(
        u.hostname
      )
    )
  } catch {
    return false
  }
}
const subscriptions = (store: Store) => store.get<PushSubscription[]>('devices', [])
async function notify(devices: PushSubscription[]) {
  const { BTO_OWNER: owner, BTO_PUSH_PUBLIC: publicKey, BTO_PUSH_PRIVATE: privateKey } = process.env
  if (!owner || !publicKey || !privateKey) return
  await Promise.allSettled(
    devices
      .filter((d) => allowedPush(d.endpoint))
      .map((d) =>
        sendNotification(
          d,
          JSON.stringify({ title: 'p99.fyi · Daily brief', body: 'Your research update is ready.' }),
          {
            TTL: 21600,
            timeout: 8000,
            vapidDetails: { subject: 'mailto:' + owner, publicKey, privateKey },
          }
        )
      )
  )
}
export class Workspace {
  private current?: Store
  private etag?: string
  private checked = 0
  private queue: Promise<unknown> = Promise.resolve()
  constructor(
    private db: Persistence = blob,
    private createStore = () => new Store(undefined, ':memory:', true)
  ) {}
  async access<T>(action: (store: Store) => T | Promise<T>, write = false) {
    const task = this.queue.then(async () => {
      if (write || !this.current || Date.now() - this.checked > 10000) {
        const remote = await this.db.load(this.etag)
        if (remote !== undefined) {
          if (!remote && this.etag) throw Error('Missing workspace')
          const instance = this.createStore()
          try {
            hydrate(instance, remote?.state || initialState())
          } catch (e) {
            instance.db.close()
            throw e
          }
          this.current?.db.close()
          this.current = instance
          this.etag = remote?.etag
          void instance.warm()
        }
        this.checked = Date.now()
      }
      const store = this.current!
      try {
        const result = await action(store)
        if (write) this.etag = await this.db.save(snapshot(store), this.etag)
        return result
      } catch (e) {
        if (write) {
          this.current = undefined
          this.etag = undefined
          store.db.close()
        }
        throw e
      }
    })
    this.queue = task.catch(() => {})
    return task
  }
  async runDaily(): Promise<
    | { running: true }
    | { checked: number; added: number; tips: number; verifiedAt: string; errors: number }
  > {
    const state = await this.access((s) => {
      const old = s.get<any>('refresh', null)
      if (old?.running && Date.now() - Date.parse(old.started) < 600000) return null
      const before = snapshot(s)
      s.put('refresh', {
        running: true,
        started: new Date().toISOString(),
        checked: 0,
        errors: [],
        lastSuccess: old?.lastSuccess ?? (old?.checked ? old.finished : undefined),
        sourceSuccess: old?.sourceSuccess,
      })
      return before
    }, true)
    if (!state) return { running: true }
    const job = this.createStore()
    try {
      hydrate(job, state)
      // The cloud lock above has been acquired. Don't let a stale local
      // refresh flag on this isolated copy cause the worker to skip the run.
      job.put('refresh', { ...job.get('refresh', {}), running: false })
      const report = await refresh(job, undefined, 150)
      const changes = snapshot(job)
      const oldEvents = new Map(state.events.map((l) => [l.id, JSON.stringify(l)]))
      const devices = await this.access((s) => {
        // Carry over only research changes. Saves and dismissals can arrive while we poll.
        for (const key of ['fresh', 'signal-feed', 'cursors', 'role-checks', 'yc-ids', 'formation'])
          if (key in changes.personal) s.put(key, changes.personal[key])
        for (const l of changes.events) {
          if (JSON.stringify(l) === oldEvents.get(l.id)) continue
          const current = s.db.prepare('SELECT value FROM events WHERE id=?').get(l.id) as
            { value: string } | undefined
          if (current?.value === oldEvents.get(l.id)) s.event(l)
        }
        s.put('refresh', report)
        s.rebuild()
        return subscriptions(s)
      }, true)
      const updated = await this.access((s) => snapshot(s))
      await this.db.backup(updated)
      const verifiedAt = new Date().toISOString()
      await this.access((s) => s.put('last-backup', verifiedAt), true)
      if (report.checked) await notify(devices)
      return {
        checked: report.checked,
        added: report.added,
        tips: report.tips,
        verifiedAt,
        errors: report.errors.length,
      }
    } catch (e) {
      await this.access(
        (s) =>
          s.put('refresh', {
            ...s.get<any>('refresh', {}),
            finished: new Date().toISOString(),
            running: false,
            errors: [
              ...(s.get<any>('refresh', {}).errors || []),
              'Refresh or backup failed. Review server logs.',
            ],
          }),
        true
      )
      throw e
    } finally {
      job.db.close()
    }
  }
}
const shared = new Workspace()
export function handler(workspace = shared, feed = publicFeed) {
  return async function handle(req: IncomingMessage & { body?: any }, res: ServerResponse) {
    const reply = (code: number, body: unknown) => {
      res.statusCode = code
      res.end(JSON.stringify(body))
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Vary', 'Cookie')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const host = req.headers.host || ''
    const url = new URL(req.url || '/', 'https://bto.invalid')
    const route = url.searchParams.get('route') || url.pathname.replace(/^\/api\/v1\//, '')
    const post = req.method === 'POST'
    try {
      if ((route === 'cron' || route === 'public-refresh') && req.method === 'GET') {
        const key = process.env.CRON_SECRET
        if (!key || !same(req.headers.authorization || '', 'Bearer ' + key))
          return reply(401, { error: 'Private schedule' })
        return reply(
          200,
          route === 'public-refresh' ? await feed.refresh() : await workspace.runDaily()
        )
      }
      if (post && (req.headers.origin !== 'https://' + host || req.headers['x-bto'] !== '1'))
        return reply(403, { error: 'Check origin' })
      if (!post && req.method !== 'GET') return reply(405, { error: 'Unsupported request' })
      if (!post && route === 'browse') {
        if (url.search.length > 4096) return reply(400,{error:'Search too long'})
        return reply(200, (await guestSearch()).query(url.searchParams))
      }
      if (!post && route === 'portrait') {
        const image=await guestPortrait(url.searchParams.get('file') || '')
        if (!image) return reply(404,{error:'Photo unavailable'})
        res.setHeader('Content-Type','image/webp')
        return res.end(image)
      }
      const signed = await authorized(req.headers.cookie || '', host)
      if (route === 'session' && !post)
        return reply(200, {
          authenticated: signed,
          cloud: true,
          google: process.env.BTO_GOOGLE_CLIENT_ID,
          push: signed ? process.env.BTO_PUSH_PUBLIC : undefined,
        })
      if (route === 'logout' && post) {
        res.setHeader('Set-Cookie', sessionCookie())
        return reply(200, {})
      }
      if (!signed && !(route === 'login' && post)) return reply(401, { error: 'Sign in to p99.fyi' })
      if (route === 'public-work' && !post) return reply(200, await feed.load())
      if (route === 'directory' || route === 'photo') {
        if (post) return reply(405, { error: 'Use GET' })
        if (route === 'directory') {
          const { body, version } = await privateCatalog()
          res.setHeader('X-Catalog-Version', version)
          res.setHeader('Content-Encoding', 'gzip')
          return res.end(body)
        }
        const file = url.searchParams.get('file') || ''
        if (!/^[a-f0-9]{16}\.webp$/.test(file)) return reply(404, { error: 'Unknown photo' })
        const photo = await privatePhoto(file)
        if (!photo) return reply(404, { error: 'Unknown photo' })
        res.setHeader('Content-Type', 'image/webp')
        return res.end(photo)
      }
      if (route === 'owner-reviews') {
        if (post) return reply(405, { error: 'Use GET' })
        const body = await ownerReviews()
        res.setHeader('Content-Encoding', 'gzip')
        return res.end(body)
      }
      let raw = Buffer.alloc(0) as Buffer,
        input: any = {}
      if (post) {
        if (req.body === undefined) {
          const chunks: Buffer[] = []
          let total = 0
          for await (const chunk of req) {
            total += chunk.length
            if (total > 2100000) return reply(413, { error: 'Request too large' })
            chunks.push(chunk)
          }
          raw = Buffer.concat(chunks)
        } else if (Buffer.isBuffer(req.body) || typeof req.body === 'string')
          raw = Buffer.from(req.body)
        else input = req.body
        if (raw.length > 2100000) return reply(413, { error: 'Request too large' })
        if (raw.length && route !== 'voice') input = JSON.parse(raw.toString())
      }
      if (route === 'login' && post) {
        const token = await login(input, host)
        if (!token) return reply(401, { error: 'Use the Google account linked to this workspace.' })
        res.setHeader('Set-Cookie', sessionCookie(token))
        return reply(200, { authenticated: true })
      }
      if (route === 'refresh' && post) return reply(200, await workspace.runDaily())
      if (route === 'devices' && post) {
        if (
          !allowedPush(input.endpoint) ||
          (!input.remove && (!input.keys?.auth || !input.keys?.p256dh))
        )
          return reply(400, { error: 'Invalid push subscription' })
        await workspace.access((s) => {
          const devices = subscriptions(s).filter((d) => d.endpoint !== input.endpoint)
          if (!input.remove) devices.push({ endpoint: input.endpoint, keys: input.keys })
          s.put('devices', devices.slice(-12))
        }, true)
        return reply(200, { ok: true })
      }
      if (route === 'change' && !post) return reply(405, { error: 'Use POST' })
      if (route === 'voice' && input?.type === 'Buffer' && Array.isArray(input.data))
        raw = Buffer.from(input.data)
      const result = await workspace.access(
        (s) => dispatch(s, route, url, req.method || 'GET', input, raw),
        post && route === 'change'
      )
      return reply(200, result)
    } catch (e) {
      const conflict =
        e instanceof BlobPreconditionFailedError ||
        (e instanceof Error && /Precondition|AlreadyExists/.test(e.name))
      console.error('p99.fyi request', route.slice(0, 24), e instanceof Error ? e.name : 'Error')
      return reply(conflict ? 409 : 500, {
        error: conflict
          ? 'Workspace changed. Reload and retry.'
          : 'Unable to complete that request. Please retry.',
      })
    }
  }
}
export default handler()

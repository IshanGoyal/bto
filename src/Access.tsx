import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Bell, LogOut, RefreshCw } from 'lucide-react'
import { api } from './shared'
import { WaveMark } from './WaveMark'

type Session = { authenticated: boolean; cloud: boolean; google?: string; push?: string }
export let session: Session = { authenticated: false, cloud: false }
export function Access({ children }: { children: ReactNode }) {
  const [status, set] = useState('checking')
  const google = useRef<HTMLDivElement>(null)
  const [msg, show] = useState('')
  const [busy, working] = useState(false)
  function load() {
    set('checking')
    api<Session>('session')
      .then((s) => {
        session = s
        set(s.authenticated ? 'in' : 'out')
      })
      .catch(() => set('offline'))
  }
  const enter = async (body: unknown) => {
    working(true)
    show('')
    try {
      await api('login', body)
      load()
    } catch (e) {
      show((e as Error).message)
    } finally {
      working(false)
    }
  }
  useEffect(() => {
    load()
    const signOut = () => set('out')
    window.addEventListener('bto:expired', signOut)
    if ('serviceWorker' in navigator && import.meta.env.PROD)
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => window.removeEventListener('bto:expired', signOut)
  }, [])
  useEffect(() => {
    if (status !== 'out' || !session.google) return
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.onload = () => {
      const g = (window as any).google.accounts.id
      g.initialize({
        client_id: session.google,
        callback: ({ credential }: { credential: string }) => enter({ credential }),
      })
      if (google.current)
        g.renderButton(google.current, { theme: 'outline', size: 'large', width: 284 })
    }
    document.head.appendChild(script)
    return () => script.remove()
  }, [status])
  if (status === 'in') return children
  return (
    <section className="access">
      <div>
        <div className="brand">
          <WaveMark />
          <span>BTO</span>
        </div>
        {status === 'checking' ? (
          <p>Opening workspace…</p>
        ) : status === 'offline' ? (
          <>
            <h1>Can’t reach BTO</h1>
            <p>Reconnect to open your private workspace.</p>
            <button className="outline" onClick={load}>
              <RefreshCw />
              Retry
            </button>
          </>
        ) : (
          <>
            <h1>Welcome back</h1>
            <p>Sign in to your private research workspace.</p>
            <div ref={google} />
            <form
              onSubmit={(e) => {
                e.preventDefault()
                enter({ key: new FormData(e.currentTarget).get('key') })
              }}
            >
              <label>
                Workspace key
                <input
                  type="password"
                  autoComplete="current-password"
                  name="key"
                  required
                  placeholder="Enter your access key"
                />
              </label>
              {msg && <p role="alert">{msg}</p>}
              <button className="primary" disabled={busy}>
                {busy ? 'Signing in…' : 'Open BTO'}
                <ArrowRight />
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  )
}
export function Alerts() {
  const [active, set] = useState(false),
    [note, say] = useState('')
  const supported =
    'PushManager' in window &&
    'serviceWorker' in navigator &&
    'Notification' in window &&
    !!session.push
  useEffect(() => {
    if (supported)
      navigator.serviceWorker.ready
        .then((sw) => sw.pushManager.getSubscription())
        .then((sub) => set(!!sub))
        .catch(() => {})
  }, [supported])
  if (!session.cloud) return null
  async function toggle() {
    try {
      if (!active && (await Notification.requestPermission()) !== 'granted') {
        say('Allow notifications in your browser settings to receive a brief.')
        return
      }
      const sw = await navigator.serviceWorker.ready
      const sub = await sw.pushManager.getSubscription()
      if (sub && active) {
        await api('devices', { endpoint: sub.endpoint, remove: true })
        await sub.unsubscribe()
        set(false)
        say('Notifications disabled on this device.')
      } else {
        const key = session.push!.replace(/-/g, '+').replace(/_/g, '/')
        const next =
          sub ||
          (await sw.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: Uint8Array.from(atob(key), (c) => c.charCodeAt(0)),
          }))
        try {
          await api('devices', next.toJSON())
        } catch (e) {
          await next.unsubscribe()
          throw e
        }
        set(true)
        say('You’ll get a notification when the daily brief is ready.')
      }
    } catch {
      say('Could not update notifications. Check browser permissions and retry.')
    }
  }
  return (
    <div className="brief-alerts">
      {supported ? (
        <button className="outline" aria-pressed={active} onClick={toggle}>
          <Bell />
          {active ? 'Turn off alerts' : 'Notify me daily'}
        </button>
      ) : (
        <small>For alerts on iPhone, add BTO to your Home Screen and open it there.</small>
      )}
      {note && <small role="status">{note}</small>}
    </div>
  )
}
export function SignOut() {
  return session.cloud ? (
    <button
      className="outline"
      onClick={async () => {
        await api('logout', {})
        location.replace('/')
      }}
    >
      <LogOut />
      Sign out
    </button>
  ) : null
}

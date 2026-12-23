import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Bell, ExternalLink, LockKeyhole, LogOut, RefreshCw } from 'lucide-react'
import { api } from './shared'
import { Explorer } from './Explorer'
import { WaveMark } from './WaveMark'

type Session = { authenticated: boolean; cloud: boolean; google?: string; push?: string }
export let session: Session = { authenticated: false, cloud: false }
const cloud = !!import.meta.env.BTO_PUBLIC
function remember(value: boolean) {
  try {
    if (value) localStorage.setItem('bto.owner', '1')
    else localStorage.removeItem('bto.owner')
  } catch {}
}
function returning() {
  try {
    return localStorage.getItem('bto.owner') === '1'
  } catch {
    return false
  }
}

function GoogleDialog({ dismiss }: { dismiss: () => void }) {
  const modal = useRef<HTMLDialogElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const [msg, say] = useState('Connecting to Google…')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const d = modal.current!
    d.showModal()
    d.querySelector('h2')?.focus({ preventScroll: true })
    return () => d.close()
  }, [])
  useEffect(() => {
    let active = true
    const script = document.createElement('script')
    const unavailable = () => {
      if (active) say('Google sign-in is unavailable. Please retry.')
    }
    async function enter({ credential }: { credential: string }) {
      if (!active) return
      say('Signing in…')
      try {
        await api('login', { credential })
        remember(true)
        location.replace(
          location.hash === '#brief/formation'
            ? '/?workspace=1#brief/formation'
            : '/?workspace=1#brief'
        )
      } catch (e) {
        if (active) say((e as Error).message)
      }
    }
    const start = async () => {
      const info = await api<Session>('session')
      if (!active) return
      if (info.authenticated) {
        remember(true)
        location.replace(
          location.hash === '#brief/formation'
            ? '/?workspace=1#brief/formation'
            : '/?workspace=1#brief'
        )
        return
      }
      if (!info.google) return unavailable()
      script.src = 'https://accounts.google.com/gsi/client'
      script.onerror = unavailable
      script.onload = () => {
        if (!active || !slot.current) return
        const g = (window as any).google?.accounts?.id
        if (!g) return unavailable()
        g.initialize({ client_id: info.google, callback: enter, auto_select: false })
        g.renderButton(slot.current, {
          theme: 'outline',
          size: 'large',
          width: Math.min(slot.current.clientWidth, 300),
        })
        say('')
      }
      document.head.appendChild(script)
    }
    void start().catch(unavailable)
    return () => {
      active = false
      script.remove()
    }
  }, [attempt])
  return (
    <dialog ref={modal} className="explorer-login" onCancel={dismiss} aria-labelledby="owner-title">
      <div className="welcome">
        <svg
          className="welcome-sea"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {Array.from({ length: 26 }, (_, i) => (
            <path
              key={i}
              d={`M -80 ${62 + i * 6.4} C 230 ${-80 + i * 10.2} 415 ${230 - i * 4.5} 732 ${149 + i * 2.1} S 1180 ${-22 + i * 9} 1520 ${74 + i * 3.3}`}
            />
          ))}
        </svg>
        <header>
          <button className="brand ex-brand" onClick={dismiss} aria-label="BTO home">
            <WaveMark />
            <strong>BTO</strong>
            <span>Boil the Ocean</span>
          </button>
          <button className="welcome-back" aria-label="Close sign in" onClick={dismiss}>
            <ArrowLeft /> Back to directory
          </button>
        </header>
        <div className="welcome-content">
          <div className="welcome-label">
            <LockKeyhole />
            Private workspace
          </div>
          <h2 id="owner-title" tabIndex={-1}>
            Welcome back
          </h2>
          <div className="welcome-google" ref={slot} />
          {msg && <p role="status">{msg}</p>}
          {msg.includes('unavailable') && (
            <button
              className="outline"
              onClick={() => {
                say('Connecting to Google…')
                retry((a) => a + 1)
              }}
            >
              Try again
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}

export function Access({ children }: { children: ReactNode }) {
  // A local hint only avoids a public-page flash. The server always verifies the session.
  const [checkOwner] = useState(
    () =>
      !cloud ||
      location.search === '?workspace=1' ||
      (!location.hash.startsWith('#explore') && returning())
  )
  const [status, set] = useState(() => (checkOwner ? 'checking' : 'out'))
  const [login, show] = useState(
    () => location.hash === '#welcome' || location.hash === '#brief/formation'
  )
  function closeLogin() {
    if (location.hash === '#welcome' || location.hash === '#brief/formation')
      history.replaceState(null, '', location.pathname + location.search)
    show(false)
  }
  useEffect(() => {
    const sync = () => show(location.hash === '#welcome')
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    let active = true
    const expired = () => {
      active = false
      session = { authenticated: false, cloud }
      remember(false)
      set(cloud ? 'out' : 'offline')
    }
    const storage = (e: StorageEvent) => {
      if (e.key === 'bto.owner' && !e.newValue) expired()
    }
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted && cloud) location.reload()
    }
    const load = async () => {
      try {
        const s = await api<Session>('session')
        if (!active) return
        session = s
        if (s.cloud) remember(s.authenticated)
        set(s.authenticated ? 'in' : 'out')
      } catch {
        if (active) set(cloud ? 'out' : 'offline')
      }
    }
    if (location.search === '?workspace=1')
      history.replaceState(null, '', location.pathname + location.hash)
    if (checkOwner) void load()
    window.addEventListener('bto:expired', expired)
    window.addEventListener('storage', storage)
    window.addEventListener('pageshow', restore)
    if ('serviceWorker' in navigator && import.meta.env.PROD)
      void navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => {
      active = false
      window.removeEventListener('bto:expired', expired)
      window.removeEventListener('storage', storage)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  if (status === 'in') return children
  if (status === 'out')
    return (
      <>
        <Explorer signIn={() => show(true)} />
        {login && <GoogleDialog dismiss={closeLogin} />}
      </>
    )
  return (
    <section className="access">
      <div>
        {status === 'offline' ? (
          <>
            <h1>Can’t reach BTO</h1>
            <button className="outline" onClick={() => location.reload()}>
              <RefreshCw /> Retry
            </button>
          </>
        ) : (
          <p>Opening workspace…</p>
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
    <>
      <a className="outline" href="/#explore" target="_blank" rel="noreferrer">
        <ExternalLink />
        Public directory
      </a>
      <button
        className="outline"
        onClick={async () => {
          await api('logout', {})
          session = { authenticated: false, cloud: true }
          remember(false)
          location.replace('/')
        }}
      >
        <LogOut />
        Sign out
      </button>
    </>
  ) : null
}

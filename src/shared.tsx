import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, Plus, Minus, Maximize, FileText, Building2, Medal, GitFork } from 'lucide-react'
import type { Filters, Row, Branch, ViewMode } from './types'
export const initial: Filters = {
  q: '',
  kind: '',
  org: '',
  skill: '',
  mode: 'Depth',
  sector: 'ai',
  only: false,
  outside: false,
  focus: '',
  branch: '',
  sort: 'Relevance',
  group: 'None',
  cols: ['Organization', 'Role', 'Evidence', 'Contribution'],
}
export const count = (n: number) => n.toLocaleString('en-US')
export const when = (s: string) =>
  !s
    ? '—'
    : s.length < 10
      ? s
      : new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('en-US', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
export async function api<T = any>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch('/api/v1/' + path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: {
            'X-BTO': '1',
            'Content-Type':
              body instanceof ArrayBuffer ? 'application/octet-stream' : 'application/json',
          },
          body: body instanceof ArrayBuffer ? body : JSON.stringify(body),
        }),
  })
  if (r.status === 401 && path !== 'login') window.dispatchEvent(new Event('bto:expired'))
  const result = await r.json()
  if (!r.ok) throw Error(result.error || 'Request failed')
  return result
}
export function Avatar({
  p,
  size = 36,
  portrait,
}: {
  p: Pick<Row, 'name' | 'photo'>
  size?: number
  portrait?: string
}) {
  const [failed, setFailed] = useState('')
  const src = p.photo?.path || portrait
  const words = p.name.split(' ')
  const letters = (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
  return (
    <span
      className={'avatar tone' + (p.name.charCodeAt(0) % 5)}
      style={{ height: size, width: size, fontSize: size * 0.345 }}
    >
      {letters}
      {src && src !== failed && (
        <img
          src={src}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
          alt=""
        />
      )}
    </span>
  )
}
export function Glyph({ b }: { b: Pick<Branch, 'title' | 'kind'> }) {
  const Icon =
    b.kind === 'Organization'
      ? Building2
      : b.kind === 'Paper'
        ? FileText
        : b.kind === 'Achievement'
          ? Medal
          : GitFork
  return (
    <span className={'glyph ' + b.kind}>
      {b.title === 'OpenAI' ? (
        <svg viewBox="0 0 40 40" className="knot">
          {Array.from({ length: 6 }, (_, i) => (
            <path
              key={i}
              strokeWidth={2.1}
              fill="none"
              stroke="currentColor"
              transform={'rotate(' + 60 * i + ' 20 20)'}
              d="M20 13.6L29.6 19.1V28a8 8 0 0 1-13.5 5.9"
            />
          ))}
        </svg>
      ) : (
        <Icon size={19} />
      )}
    </span>
  )
}
export function Modal({
  title,
  children,
  close,
  drawer = false,
  tools,
}: {
  title: string
  children: ReactNode
  close: () => void
  drawer?: boolean
  tools?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={drawer ? 'drawer' : ''}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="dialog-box">
        <header className="dialog-top">
          <h2>{title}</h2>
          {tools}
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Zoom({
  change,
  reset,
  label,
}: {
  change: (d: number) => void
  reset: () => void
  label?: string
}) {
  return (
    <div className="zoom">
      <button onClick={() => change(-1)} aria-label="Zoom out">
        <Minus />
      </button>
      {label && (
        <button className="zoom-label" onClick={reset}>
          {label}
        </button>
      )}
      <button onClick={() => change(1)} aria-label="Zoom in">
        <Plus />
      </button>
      <i />
      <button onClick={reset} aria-label="Reset view">
        <Maximize />
      </button>
    </div>
  )
}
export function interpret(raw: string, base: Filters) {
  let q = raw.trim().replace(/[.!?]+$/, '')
  const state = { ...base }
  q = q.replace(
    /(?:switch to|as|in|use|view as|show in) (?:the )?(depth|atlas|index|table|map|network)(?: view)?/gi,
    (_, m: string) => {
      state.mode = {
        depth: 'Depth',
        atlas: 'Atlas',
        index: 'Index',
        table: 'Index',
        network: 'Atlas',
        map: 'Atlas',
      }[m.toLowerCase()] as ViewMode
      return ''
    }
  )
  q = q.replace(
    /(sort|group)(?:ed)? by (company|organization|name|role|evidence|newest|type)/gi,
    (_, op: string, c: string) => {
      const key =
        c.toLowerCase() === 'company'
          ? 'Organization'
          : c[0].toUpperCase() + c.toLowerCase().slice(1)
      if (op.toLowerCase() === 'sort') state.sort = key
      else state.group = key
      state.mode = 'Index'
      return ''
    }
  )
  q = q.replace(
    /(add|show|hide|remove) (?:the )?(skills|contribution|evidence|organization|role|latest)(?: column)?/gi,
    (_, op: string, c: string) => {
      const key = c[0].toUpperCase() + c.toLowerCase().slice(1)
      state.cols = state.cols.filter((v) => v !== key)
      if (/add|show/i.test(op)) state.cols.push(key)
      state.mode = 'Index'
      return ''
    }
  )
  if (q !== raw.trim().replace(/[.!?]+$/, '') && /^[\s,]*(and|then|please|show me|,|\s)*$/i.test(q))
    return state
  return { ...state, q: q.replace(/[, ]+(and|then)?\s*$/i, '').trim(), focus: '', branch: '' }
}

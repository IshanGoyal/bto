import { useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  ChevronRight,
  CircleCheck,
  CornerDownRight,
  RotateCcw,
} from 'lucide-react'
import { citationUrl, dateInLA } from './daily'
import type { Coverage, Formation, Signal, SignalKind } from './formation'
import type { Change } from './Panels'
import type { Saved } from './types'
import './founder-signals.css'

const labels: Record<SignalKind, string> = {
  company: 'Company',
  product: 'Product launch',
  adoption: 'Commercial use',
  listing: 'YC listing',
  team: 'Founding team',
  spinout: 'Spinout',
  hiring: 'Hiring',
  project: 'Project',
  attention: 'Project activity',
  departure: 'Departure',
}

type Controls = {
  open: (id: string) => void
  change: Change
  leads: Saved['leads']
  marks: Saved['marks']
  read: Set<string>
}

export function isReport(item: Signal) {
  return !!item.unconfirmed
}

const watching = (person: Signal['people'][number], marks: Saved['marks']) =>
  !!person.id && !!marks[person.id]?.watch

function calendar(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return
  return value.length === 10 ? value : dateInLA(new Date(value))
}

function stamp(value?: string) {
  const day = calendar(value)
  if (!day) return 'Unknown'
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function Checks({ sources, day, manual }: { sources: Coverage[]; day: string; manual: Signal[] }) {
  if (!sources.length) return <p className="signal-warning">Source check dates unavailable.</p>
  const incomplete = sources.filter((c) => c.failed || !calendar(c.checked)).length
  const late = sources.filter((c) => {
    const checked = calendar(c.checked)
    return !c.failed && checked && Date.parse(day) - Date.parse(checked) > 86400000
  })
  return (
    <details className="signal-checks">
      <summary>
        Source checks · {sources.length}
        {!!incomplete && <span className="signal-warning"> · {incomplete} incomplete</span>}
        {!!late.length && (
          <span className="signal-warning">
            {' '}
            ·{' '}
            {late.length === 1
              ? (late[0].name === 'Departure reports' ? 'Departures' : late[0].name) +
                ' last checked ' +
                stamp(late[0].checked)
              : late.length + ' overdue'}
          </span>
        )}
      </summary>
      {!!manual.length && (
        <div>
          <b>One-time reviews · {manual.length}</b>
          <p>
            Last reviewed{' '}
            {stamp(
              manual
                .map((i) => i.observed)
                .sort()
                .at(-1)
            )}
            . Individual announcements marked “Reviewed” are not rechecked automatically.
          </p>
        </div>
      )}
      {sources.map((c) => (
        <div key={c.name}>
          <b>{c.name}</b>
          <span className={c.failed ? 'signal-warning' : ''}>
            {c.failed ? 'Incomplete' : 'Checked'} {stamp(c.checked)}
            {c.failed &&
              (c.lastSuccess
                ? ' · Last success ' + stamp(c.lastSuccess)
                : ' · No recorded success')}
          </span>
          <p>{c.detail}</p>
        </div>
      ))}
    </details>
  )
}

export function ReadToggle({ id, read, change }: { id: string; read: boolean; change: Change }) {
  const [busy, setBusy] = useState(false)
  const mark = async () => {
    setBusy(true)
    await change({ action: 'read', id, read: !read })
    setBusy(false)
  }
  return (
    <button className="read-toggle" disabled={busy} onClick={mark} aria-pressed={read}>
      {read ? <RotateCcw /> : <CircleCheck />} {read ? 'Mark unread' : 'Mark read'}
    </button>
  )
}

function SignalRow({ item, marks, read, open, change, leads }: Controls & { item: Signal }) {
  const [busy, setBusy] = useState(false)
  const seen = read.has(item.id)
  const report = isReport(item)
  const clip = leads.find((l) => l.id === 'signal-' + item.id && l.source === 'Private')
  const save = async () => {
    const text = [
      item.title,
      item.source.label,
      item.published ? 'Dated ' + stamp(item.published) : 'Observed ' + stamp(item.observed),
      item.people.map((p) => p.name).join(', '),
      item.detail,
    ]
      .filter(Boolean)
      .join(' · ')
    setBusy(true)
    await change({ action: 'tip', text, url: item.source.url, signalId: item.id })
    setBusy(false)
  }
  const others = item.people.filter((p) => !p.id)
  return (
    <article
      className={
        'founder-signal development' + (report ? ' kind-report' : '') + (seen ? ' seen' : '')
      }
    >
      <div className="development-type">
        <strong>
          {report
            ? item.kind === 'departure'
              ? 'Unconfirmed departure'
              : 'Unconfirmed report'
            : labels[item.kind]}
        </strong>
        <span>{item.source.label}</span>
      </div>
      <div className="development-item">
        <a href={citationUrl(item.source.url)} target="_blank" rel="noreferrer">
          {item.title.slice(0, item.title.lastIndexOf(' ') + 1)}
          <span style={{ whiteSpace: 'nowrap' }}>
            {item.title.slice(item.title.lastIndexOf(' ') + 1)}
            {'\u00a0'}
            <ArrowUpRight />
          </span>
        </a>
        <div className="development-dates">
          <span>
            {item.published
              ? (item.source.label === 'YC directory' ? 'Listed ' : 'Source dated ') +
                stamp(item.published)
              : 'Source undated'}
          </span>
          <span>
            {item.reviewed ? 'Reviewed' : 'First seen'} {stamp(item.observed)}
          </span>
        </div>
      </div>
      <p>{item.detail}</p>
      {!!item.related?.length && (
        <div className="signal-links">
          {item.related.map((link) => (
            <a key={link.url} href={citationUrl(link.url)} target="_blank" rel="noreferrer">
              {link.label}
              {'\u00a0'}
              <ArrowUpRight />
            </a>
          ))}
        </div>
      )}
      {item.people.map((person) => {
        const id = person.id
        if (!id) return null
        const watch = watching(person, marks)
        return (
          <div className="signal-person" key={id}>
            <button onClick={() => open(id)}>
              <CornerDownRight /> {person.name}
              {report && <small>Reported only</small>}
            </button>
            <button
              aria-label={(watch ? 'Stop watching ' : 'Watch ') + person.name}
              aria-pressed={watch}
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                await change({ action: 'mark', id, watch: !watch })
                setBusy(false)
              }}
            >
              <Bell fill={watch ? 'currentColor' : 'none'} /> {watch ? 'Watching' : 'Watch'}
            </button>
          </div>
        )
      })}
      {!!others.length && (
        <div className="signal-others">
          Named in source ·{' '}
          {others.map(({ name, external }, i) => (
            <span key={name}>
              {i ? ', ' : ''}
              {external ? (
                <a href={external} title={name + ' on LinkedIn'} target="_blank" rel="noreferrer">
                  {name}
                  {'\u00a0'}
                  <ArrowUpRight />
                </a>
              ) : (
                name
              )}
            </span>
          ))}
        </div>
      )}
      <div className="development-bottom">
        {item.kind === 'departure' ? (
          <span />
        ) : clip?.status === 'open' ? (
          <a className="read-toggle" href={'#whispers/' + clip.id}>
            <Bookmark fill="currentColor" />
            In Whispers
            <ChevronRight />
          </a>
        ) : (
          <button className="read-toggle" disabled={busy} onClick={save}>
            <Bookmark /> {clip ? 'Restore to Whispers' : 'Save to Whispers'}
          </button>
        )}
        <ReadToggle id={item.id} read={seen} change={change} />
      </div>
    </article>
  )
}

const batch = 8

export function FounderSignals({
  formation,
  day,
  departures,
  ...controls
}: Controls & { formation: Formation; day: string; departures: () => void }) {
  const [kind, select] = useState('all')
  const [unreadOnly, filter] = useState(false)
  const [limit, more] = useState(batch)
  const items = formation.items.filter((item) => !isReport(item))
  const reports = formation.items.filter(isReport)
  const followed = (item: Signal) => item.people.some((p) => watching(p, controls.marks))
  const kinds = Object.keys(labels) as SignalKind[]
  const available = unreadOnly ? items.filter((item) => !controls.read.has(item.id)) : items
  const categories = kinds.filter((k) => items.some((item) => item.kind === k) || k === kind)
  const linked = (item: Signal) => item.people.some((p) => p.id)
  const watched = available.filter(followed).length
  const rows = available.filter(
    (item) =>
      kind === 'all' ||
      (kind === 'watched'
        ? followed(item)
        : kind === 'profiles'
          ? linked(item)
          : item.kind === kind)
  )
  const row = (item: Signal) => <SignalRow key={item.id} item={item} {...controls} />
  return (
    <section className="founder-signals" aria-label="Founder signals">
      <p>
        Last 90 days · People you watch come first, followed by p99.fyi profiles with news in the last
        seven days.
      </p>
      <Checks sources={formation.coverage} day={day} manual={items.filter((i) => i.reviewed)} />
      {reports.length > 0 && (
        <details className="signal-reports">
          <summary>
            {reports.every((item) => item.kind === 'departure')
              ? 'Unconfirmed departures'
              : 'Unconfirmed reports'}{' '}
            · {reports.length}
          </summary>
          <p>Check these reports separately. A departure says nothing about someone’s next move.</p>
          <button className="text to-whispers" onClick={departures}>
            Review in Whispers <ChevronRight />
          </button>
          {reports.map(row)}
        </details>
      )}
      {items.length > 0 && (
        <div className="signal-filters">
          {categories.length > 1 || items.some(linked) || kind !== 'all' ? (
            <select
              aria-label="Filter founder signals"
              value={kind}
              onChange={(e) => {
                select(e.target.value)
                more(batch)
              }}
            >
              <option value="all">
                {unreadOnly ? 'All unread' : 'All signals'} · {available.length}
              </option>
              {(items.some(linked) || kind === 'profiles') && (
                <option value="profiles">
                  With p99.fyi profiles · {available.filter(linked).length}
                </option>
              )}
              {(watched > 0 || kind === 'watched') && (
                <option value="watched">Watching · {watched}</option>
              )}
              {categories.map((k) => (
                <option key={k} value={k}>
                  {labels[k]} · {available.filter((item) => item.kind === k).length}
                </option>
              ))}
            </select>
          ) : (
            <span>
              {available.length} {available.length === 1 ? 'signal' : 'signals'}
            </span>
          )}
          <button
            className="unread-filter"
            aria-pressed={unreadOnly}
            onClick={() => {
              filter(!unreadOnly)
              more(batch)
            }}
          >
            {unreadOnly ? 'Show all' : 'Unread only'}
          </button>
        </div>
      )}
      {!items.length ? (
        <p>No founder signals in the available sources for this period.</p>
      ) : (
        !rows.length && (
          <p role="status">
            {unreadOnly ? 'No unread signals in this view.' : 'No signals in this view.'}
          </p>
        )
      )}
      {rows.slice(0, limit).map(row)}
      {rows.length > limit && (
        <button className="text signal-more" onClick={() => more(limit + batch)}>
          Show more signals · {rows.length - limit} remaining
        </button>
      )}
    </section>
  )
}

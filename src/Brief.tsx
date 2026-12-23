import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  Check,
  ChevronRight,
  CornerDownRight,
  CalendarClock,
  RotateCcw,
  X,
} from 'lucide-react'
import type { Brief as Report } from '../server/brief'
import type { Formation } from './formation'
import type { Change } from './Panels'
import { api, Avatar, when } from './shared'
import { Alerts } from './Access'
import { WorkPaths } from './WorkPaths'
import { roleLabel, type Mark, type Saved, type Stats } from './types'
import { citationUrl, dateInLA, type Suggestion, type Development } from './daily'
import './brief.css'
import { FounderSignals, isReport, ReadToggle } from './FounderSignals'

type Open = (id: string, ids?: string[]) => void
const short = (s: string) => {
  const date = s.length === 10 ? s : dateInLA(new Date(s))
  return new Date(date + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

function Sources({ stats, coverage }: { stats: Stats; coverage: () => void }) {
  const r = stats.refresh
  const last = r?.lastSuccess || (r?.checked ? r.finished : undefined)
  const partial = !!r?.errors?.length
  const label = r?.running
    ? 'Checking sources…'
    : !r?.finished
      ? 'Catalog · Coverage'
      : !r.checked
        ? 'Source check failed' + (last ? ' · Last success ' + short(last) : '')
        : (partial ? 'Partial check' : 'Sources checked') + ' · ' + short(last)
  return (
    <button className={'edition-status' + (partial ? ' warning' : '')} onClick={coverage}>
      {label} <ChevronRight />
    </button>
  )
}

function Citation({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <a href={citationUrl(url)} target="_blank" rel="noreferrer">
      {children}
      {'\u00a0'}
      <ArrowUpRight />
    </a>
  )
}

function Candidate({
  p,
  mark,
  open,
  ids,
  change,
}: {
  p: Suggestion
  mark: Mark
  open: Open
  ids: string[]
  change: Change
}) {
  const [busy, setBusy] = useState(false)
  const update = async (values: Mark) => {
    setBusy(true)
    await change({ action: 'mark', id: p.id, ...values })
    setBusy(false)
  }
  const hasWork = !!p.works?.length
  const same = p.proof === p.url
  const status = p.status && roleLabel[p.status]
  return (
    <article className="candidate">
      <button className="brief-person" onClick={() => open(p.id, ids)}>
        <Avatar p={p} size={40} />
        <span className="candidate-identity">
          <b>{p.name}</b>
          <span>{[p.role, p.company].filter(Boolean).join(' · ') || 'Work credits only'}</span>
        </span>
        <ChevronRight />
      </button>
      {mark.passed ? (
        <div className="decision-row">
          Passed{' '}
          <button disabled={busy} onClick={() => update({ passed: false })}>
            <RotateCcw /> Undo pass
          </button>
        </div>
      ) : (
        <>
          <div className="candidate-reason">{p.reason}</div>
          {hasWork ? (
            <ul className="candidate-works">
              {p.works!.map((w) => (
                <li key={w.url}>
                  <span>{w.role} ·</span> <Citation url={w.url}>{w.title}</Citation>
                  {w.date && <span> · {when(w.date)}</span>}
                  {w.detail && <> {w.detail}</>}
                </li>
              ))}
            </ul>
          ) : (
            <p>{p.built}</p>
          )}
          <div className="candidate-links">
            {!hasWork && !same && <Citation url={p.url}>Work</Citation>}
            {!hasWork && p.otherUrl && p.otherUrl !== p.url && p.otherUrl !== p.proof && (
              <Citation url={p.otherUrl}>Second work</Citation>
            )}
            {p.byline && (
              <span>
                Author {p.byline.position} of {p.byline.authors.toLocaleString('en-US')}
              </span>
            )}
            {p.proof && (
              <Citation url={p.proof}>
                {same && !hasWork ? 'Work & role' : 'Role'} · {status}
              </Citation>
            )}
          </div>
          <WorkPaths paths={p.paths} name={p.name} open={open} />
          <div className="decision-row">
            <button
              disabled={busy}
              aria-pressed={!!mark.pinned}
              onClick={() => update({ pinned: !mark.pinned })}
            >
              <Bookmark fill={mark.pinned ? 'currentColor' : 'none'} />{' '}
              {mark.pinned ? 'Saved' : 'Save'}
            </button>
            <button
              disabled={busy}
              aria-pressed={!!mark.watch}
              onClick={() => update({ watch: !mark.watch })}
            >
              <Bell fill={mark.watch ? 'currentColor' : 'none'} />{' '}
              {mark.watch ? 'Watching' : 'Watch'}
            </button>
            {mark.followUp ? (
              <button onClick={() => open(p.id, ids)}>
                <CalendarClock />
                {short(mark.followUp)}
              </button>
            ) : (
              !mark.watch &&
              !mark.pinned && (
                <button disabled={busy} onClick={() => update({ passed: true })}>
                  <X /> Pass
                </button>
              )
            )}
          </div>
        </>
      )}
    </article>
  )
}

const kindLabel = {
  work: 'Recent work',
  report: 'Unconfirmed',
  verified: 'Verified by you',
  notice: 'Source notice',
  news: 'Headline',
  launch: 'Launch lead',
  roster: 'Roster change',
}

function UpdateRow({
  item,
  read,
  open,
  change,
}: {
  item: Development
  read: boolean
  open: Open
  change: Change
}) {
  const { kind, people, items } = item
  const [expanded, expand] = useState(false)
  const preview = kind === 'work' && item.source === 'OpenAlex' ? 2 : 4
  return (
    <article className={'development kind-' + kind + (read ? ' seen' : '')}>
      <div className="development-type">
        <strong>{kindLabel[kind]}</strong>
        <span>{item.source}</span>
        {item.watched && (
          <span className="following">
            <Bell /> Watching
          </span>
        )}
      </div>
      {items.map((i) => (
        <div className="development-item" key={i.url + (i.leadId || '')}>
          <Citation url={i.url}>{i.text}</Citation>
          <div className="development-dates">
            {i.published && (
              <span>
                {item.reason?.startsWith('arXiv preprint') ? 'Posted' : 'Published'}{' '}
                {short(i.published)}
              </span>
            )}
            {i.observed && (
              <span>
                Indexed {short(i.observed)}
                {kind === 'work' && item.source === 'OpenAlex' && i.observed.length === 10
                  ? ' UTC'
                  : ''}
              </span>
            )}
            {i.proof && (
              <Citation url={i.proof}>Confirmed{i.date && ' for ' + when(i.date)}</Citation>
            )}
          </div>
        </div>
      ))}
      {item.reason && <p>{item.reason}</p>}
      <div className="development-bottom">
        <div className="development-people">
          {(expanded ? people : people.slice(0, preview)).map((p) => (
            <button key={p.id} onClick={() => open(p.id)}>
              <CornerDownRight /> {p.name}
              {p.role && <span>{p.role}</span>}
            </button>
          ))}
          {people.length > preview && (
            <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded
                ? 'Show fewer'
                : `+ ${people.length - preview} more indexed ${people.length - preview === 1 ? 'credit' : 'credits'}`}
            </button>
          )}
        </div>
        <ReadToggle id={item.id} read={read} change={change} />
      </div>
    </article>
  )
}

function Due({
  due,
  saved,
  open,
  change,
}: {
  due: Report['due']
  saved: Saved
  open: Open
  change: Change
}) {
  const [all, expand] = useState(false)
  if (!due.length) return null
  return (
    <section className="follow-today">
      <h2>
        <CalendarClock /> Follow up <small>{due.length}</small>
      </h2>
      {due.slice(0, all ? undefined : 2).map(({ id, name, day }) => (
        <div key={id}>
          <button
            onClick={() =>
              open(
                id,
                due.map((p) => p.id)
              )
            }
          >
            <span>{short(day)}</span>
            <b>{name}</b>
            <span>{saved.marks[id]?.note}</span>
          </button>
          <button
            className="text"
            aria-label={'Complete follow-up with ' + name}
            onClick={() =>
              change({ action: 'mark', id, followUp: '', expected: { followUp: day } })
            }
          >
            <Check /> Done
          </button>
        </div>
      ))}
      {due.length > 2 && (
        <button className="text" onClick={() => expand(!all)}>
          {all ? 'Show less' : 'Show all ' + due.length}
        </button>
      )}
    </section>
  )
}

type Edition = 'people' | 'updates' | 'formation'
function activeEdition(): Edition {
  if (location.hash === '#brief/formation') return 'formation'
  return history.state?.edition === 'updates' ? 'updates' : 'people'
}

function Count({ value }: { value: number }) {
  return (
    <span className="edition-count" title={value + ' unread'}>
      {value}
      <span> unread</span>
    </span>
  )
}

export function Brief({
  open,
  whispers,
  departures,
  coverage,
  stats,
  saved,
  change,
  day,
}: {
  open: Open
  whispers: () => void
  departures: () => void
  coverage: () => void
  stats: Stats
  saved: Saved
  change: Change
  day: string
}) {
  const [data, show] = useState<Report>()
  const [failed, error] = useState(false)
  const [editionView, setView] = useState(activeEdition)
  useEffect(() => {
    const sync = () => setView(activeEdition())
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])
  const switchTo = (next: Edition) => {
    if (next === editionView) return
    const hash = next === 'formation' ? '#brief/formation' : '#brief'
    history.pushState({ edition: next }, '', hash)
    setView(next)
  }
  const [unreadOnly, filter] = useState(false)
  const [edition, reroll] = useState(0)
  const [busy, loading] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const anchors = JSON.stringify(
    Object.entries(saved.marks).map(([id, m]) => [id, m.watch, m.pinned, m.passed, m.followUp])
  )
  const reports = JSON.stringify(
    saved.leads.map((l) => [l.id, l.status, l.proof, l.text, l.person])
  )
  const version = JSON.stringify([day, stats.version, edition])
  const last = useRef('')
  useEffect(() => {
    const ac = new AbortController()
    loading(true)
    api<Report>('brief', undefined, ac.signal)
      .then((next) => {
        if (ac.signal.aborted) return
        // A decision updates the watch feed and due list immediately. Freeze the
        // current people until the reader explicitly asks for a new selection.
        const stable = last.current === version
        last.current = version
        show((previous) => (stable && previous ? { ...next, picks: previous.picks } : next))
        error(false)
      })
      .catch(() => {
        if (!ac.signal.aborted) error(true)
      })
      .finally(() => {
        if (!ac.signal.aborted) loading(false)
      })
    return () => ac.abort()
  }, [version, anchors, reports, stats.refresh?.finished])
  const next = () => {
    reroll((n) => n + 1)
    body.current?.scrollTo(0, 0)
  }
  const retry = (
    <button className="text" onClick={next}>
      Try again
    </button>
  )
  if (!data)
    return (
      <div className="blank">
        {failed ? <>Couldn’t load the brief. {retry}</> : 'Preparing your brief…'}
      </div>
    )
  const read = new Set(saved.readUpdates)
  const unread = data.updates.filter((u) => !read.has(u.id))
  const formation: Formation = data.formation ?? { items: [], coverage: [] }
  const signals = formation.items.filter((item) => !isReport(item) && !read.has(item.id)).length
  const founderView = editionView === 'formation'
  const ids = data.picks.map((p) => p.id)
  const changed = ids.some((id) => {
    const m = saved.marks[id]
    return m && (m.pinned || m.watch || m.passed || m.followUp)
  })
  return (
    <div ref={body} className={'page daily show-' + editionView}>
      <div className="edition-head">
        <div>
          <div className="eyebrow">{when(data.date)} · Pacific time</div>
          <h1>Daily brief</h1>
        </div>
        <Sources stats={stats} coverage={coverage} />
      </div>
      {failed && (
        <p className="edition-error" role="alert">
          Showing an earlier brief. {retry}
        </p>
      )}
      <Due due={data.due} saved={saved} open={open} change={change} />
      <div className="edition-switch" role="group" aria-label="Brief sections">
        <button aria-pressed={editionView === 'people'} onClick={() => switchTo('people')}>
          People
        </button>
        <button aria-pressed={editionView === 'updates'} onClick={() => switchTo('updates')}>
          Updates <Count value={unread.length} />
        </button>
        <button aria-pressed={founderView} onClick={() => switchTo('formation')}>
          Founder signals <Count value={signals} />
        </button>
      </div>
      <div className="edition-columns">
        <section className="suggestions">
          <div className="edition-section">
            <h2>People to explore</h2>
            {changed && (
              <button className="text" disabled={busy} onClick={next}>
                Update picks <ChevronRight />
              </button>
            )}
          </div>
          {!data.picks.length && <p>No further suggestions. You can undo passes in Saved.</p>}
          {data.picks.map((p) => (
            <Candidate
              key={p.id}
              p={p}
              mark={saved.marks[p.id] || {}}
              open={open}
              change={change}
              ids={ids}
            />
          ))}
          {changed && data.picks.length > 1 && (
            <button className="outline" disabled={busy} onClick={next}>
              Update picks <ChevronRight />
            </button>
          )}
        </section>
        <section className="developments">
          <div className="edition-section edition-feeds" role="group" aria-label="Update feeds">
            <button aria-pressed={!founderView} onClick={() => switchTo('updates')}>
              Weekly updates <Count value={unread.length} />
            </button>
            <button aria-pressed={founderView} onClick={() => switchTo('formation')}>
              Founder signals <Count value={signals} />
            </button>
          </div>
          {founderView ? (
            <FounderSignals
              formation={formation}
              leads={saved.leads}
              day={day}
              marks={saved.marks}
              read={read}
              open={open}
              change={change}
              departures={departures}
            />
          ) : (
            <>
              <div className="edition-section edition-period">
                <h2>Last seven days</h2>
                <button
                  aria-pressed={unreadOnly}
                  onClick={() => filter(!unreadOnly)}
                  className="unread-filter"
                >
                  {unreadOnly ? 'Show all' : 'Unread only'}
                </button>
              </div>
              {(unreadOnly ? unread : data.updates).map((item) => (
                <UpdateRow
                  key={item.id}
                  item={item}
                  read={read.has(item.id)}
                  open={open}
                  change={change}
                />
              ))}
              {unreadOnly && !unread.length ? (
                <p>No unread updates.</p>
              ) : (
                !data.updates.length && <p>No updates this week.</p>
              )}
              <button className="text to-whispers" onClick={whispers}>
                Review reports in Whispers <ChevronRight />
              </button>
            </>
          )}
        </section>
      </div>
      {data.checks.length > 0 && (
        <details className="source-inspection">
          <summary>Role checks · {data.checks.length}</summary>
          {data.checks.map((c) => (
            <div key={c.id + c.company}>
              <small>{c.company}</small>
              <button onClick={() => open(c.id)}>{c.name}</button>
              <Citation url={c.url}>{c.status}</Citation>
            </div>
          ))}
        </details>
      )}
      <Alerts />
    </div>
  )
}

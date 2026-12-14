import { useState, useEffect } from 'react'
import { ArrowUpRight, ChevronRight, ExternalLink } from 'lucide-react'
import type { Brief as Report } from '../server/brief'
import { api, when } from './shared'
import { Alerts } from './Access'
import type { Lead } from './types'
export function Brief({
  open,
  whispers,
  version,
}: {
  open: (id: string, ids?: string[]) => void
  whispers: () => void
  version: string
}) {
  const [data, show] = useState<Report>(),
    [failed, error] = useState(false)
  useEffect(() => {
    const ac = new AbortController()
    api<Report>('brief', undefined, ac.signal)
      .then(show)
      .catch(() => {
        if (!ac.signal.aborted) error(true)
      })
    return () => ac.abort()
  }, [version])
  if (!data)
    return (
      <div className="blank">
        {failed ? 'The brief could not load. Reopen it to retry.' : 'Preparing your brief…'}
      </div>
    )
  const signals = (title: string, leads: Lead[]) => (
    <section>
      <h2>{title}</h2>
      {leads.length === 0 ? (
        <p>No public reports this week.</p>
      ) : (
        leads.map((l) => (
          <div className="brief-item" key={l.id}>
            <small>{when(l.published || l.observed)}</small>
            {l.person ? (
              <button onClick={() => open(l.person!)}>{l.text}</button>
            ) : (
              <span>{l.text}</span>
            )}
            <a href={l.url} target="_blank" rel="noreferrer" aria-label="View original report">
              <ExternalLink />
            </a>
          </div>
        ))
      )}
    </section>
  )
  return (
    <div className="page daily">
      <div className="eyebrow">{when(data.date)} · Pacific time</div>
      <div className="page-title">
        <h1>Daily brief</h1>
        <Alerts />
      </div>
      <p>
        Last source check {when(data.asOf || '')}. Career reports from the past seven days still
        need confirmation.
      </p>
      <div className="brief-grid">
        <div>
          {data.watching.length > 0 && signals('On your watchlist', data.watching)}
          <section>
            <h2>Who to meet</h2>
            <p>
              {data.personalized
                ? 'Shared work and sectors from your saved profiles guide these picks.'
                : 'Four daily picks from distinct companies. Save or watch people to personalize this list.'}
            </p>
            {data.picks.map((p) => (
              <article key={p.id}>
                <button
                  className="brief-person"
                  onClick={() =>
                    open(
                      p.id,
                      data.picks.map((x) => x.id)
                    )
                  }
                >
                  <b>{p.name}</b>
                  <span>{p.company}</span>
                  <ChevronRight />
                </button>
                <p>{p.built}</p>
                <p>
                  <strong>Why meet </strong>
                  {p.why}
                </p>
                {p.paths.map((path) => (
                  <div key={path.id} className="intro-line">
                    Shared credit with <button onClick={() => open(path.id)}>{path.name}</button> on{' '}
                    <a target="_blank" rel="noreferrer" href={path.url}>
                      {path.work}
                    </a>
                  </div>
                ))}
                {p.paths.length === 0 && p.shared.length > 0 && (
                  <small>Shared interest · {p.shared.slice(0, 2).join(' · ')}</small>
                )}
                <div className="brief-links">
                  <a href={p.url} target="_blank" rel="noreferrer">
                    Work <ArrowUpRight />
                  </a>
                  <a href={p.proof} target="_blank" rel="noreferrer">
                    Role source <ArrowUpRight />
                  </a>
                </div>
              </article>
            ))}
          </section>
        </div>
        <div>
          {data.clusters.length > 0 && (
            <section>
              <h2>Hiring signals</h2>
              {data.clusters.map((c) => (
                <p key={c.company}>
                  <b>{c.company}</b> · {c.names.join(', ')}
                </p>
              ))}
            </section>
          )}
          {signals('Reported departures', data.departures)}
          {signals('Reported arrivals', data.arrivals)}
          {signals('New ventures', data.starts)}
          <button className="text" onClick={whispers}>
            All Whispers <ChevronRight />
          </button>
        </div>
      </div>
      {data.checks.length > 0 && (
        <details>
          <summary>Role sources checked · {data.checks.length}</summary>
          <p>
            Page text alone cannot establish employment. Check the evidence before reaching out.
          </p>
          {data.checks.map((c) => (
            <div key={c.id + c.company} className="brief-item">
              <small>{c.company}</small>
              <button onClick={() => open(c.id)}>{c.name}</button>
              <a href={c.url} target="_blank" rel="noreferrer">
                {c.status} ↗
              </a>
            </div>
          ))}
        </details>
      )}
    </div>
  )
}

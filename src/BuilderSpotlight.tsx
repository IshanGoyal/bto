import {
  ArrowRight,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronRight,
  RefreshCw,
  TrendingUp,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { builderBatch, creditDate, type dailyBuilders, type PublicPerson } from './directory'
import { comparisonDays, risingBuilders } from './rising'
import { ProfileLinks } from './ProfileLinks'
import { ProfilePicture } from './ProfilePicture'
import './founders.css'

type ProfileLink = (id: string) => void

function Movement({ change }: { change: number | null }) {
  if (change === null) return <span className="fp-new">New</span>
  if (!change)
    return (
      <span className="fp-level" aria-label="Rank unchanged">
        —
      </span>
    )
  const up = change > 0
  const places = Math.abs(change)
  const label =
    (up ? 'Up ' : 'Down ') +
    places +
    (places === 1 ? ' place' : ' places') +
    ' in ' +
    comparisonDays +
    ' days'
  return (
    <span className={up ? 'fp-up' : 'fp-down'} aria-label={label} title={label}>
      {up ? <ArrowUp /> : <ArrowDown />}
      {places}
    </span>
  )
}

function Rising({ rows, open }: { rows: ReturnType<typeof risingBuilders>; open: ProfileLink }) {
  return (
    <div className="fp-rising">
      <div className="fp-columns" aria-hidden="true">
        <span>Rank</span>
        <span>Builder</span>
        <span>Latest public work</span>
        <span>{comparisonDays}d rank change</span>
      </div>
      {rows.map(({ rank, tied, change, latest, p }) => (
        <div className="fp-entry" key={p.id}>
          <span className="fp-rank">
            #{rank}
            {tied && <small>Tied</small>}
          </span>
          <div className="fp-names">
            <div className="fp-builder">
              <button onClick={() => open(p.id)}>{p.name}</button>
              <ProfileLinks links={p.socialLinks} name={p.name} />
            </div>
            <small>
              {p.role?.includes('affiliation') || p.role === 'Project credit'
                ? [p.org, p.role].filter(Boolean).join(' · ')
                : p.org}
            </small>
          </div>
          <div className="fp-credit">
            <a href={latest.url} target="_blank" rel="noreferrer">
              {latest.title} <ArrowUpRight />
            </a>
            <time dateTime={latest.published}>{creditDate(latest)}</time>
          </div>
          <div className="fp-move">
            <Movement change={change} />
            <small>{comparisonDays}d</small>
          </div>
        </div>
      ))}
    </div>
  )
}

export function BuilderSpotlight({
  people,
  reviewed,
  date,
  mode,
  change,
  meet,
  open,
}: {
  people: PublicPerson[]
  reviewed: ReturnType<typeof dailyBuilders>
  date: string
  mode: string | null
  meet: () => void
  change: (sort: 'rising' | 'daily') => void
  open: ProfileLink
}) {
  const { rows, today } = reviewed
  const [rounds, setRounds] = useState({ rising: 0, daily: 0 })
  const candidates = useMemo(() => risingBuilders(people, date), [people, date])
  const rising = candidates.length > 0 && mode !== 'daily'
  const active = rising ? 'rising' : 'daily'
  const standings = builderBatch(candidates, rounds.rising)
  const picks = builderBatch(rows, rounds.daily, today)
  const canRegenerate = rising ? candidates.length > standings.length : rows.length > picks.length
  const refreshes = rounds.rising + rounds.daily

  function regenerate() {
    setRounds((prev) => ({ ...prev, [active]: prev[active] + 1 }))
  }

  return (
    <section className="ex-width home-section fp-spotlight" aria-label="Builders to watch">
      <div className="home-heading">
        <h2>Builders to watch</h2>
        <div className="fp-tabs" role="group" aria-label="Builder lists">
          {candidates.length > 0 && (
            <button aria-pressed={rising} onClick={() => change('rising')}>
              <TrendingUp /> Rising talent
            </button>
          )}
          <button aria-pressed={!rising} onClick={() => change('daily')}>
            Daily picks
          </button>
          <button onClick={meet}>
            All people <ArrowRight />
          </button>
        </div>
        {canRegenerate && (
          <button type="button" className="fp-regenerate" onClick={regenerate}>
            <RefreshCw key={refreshes} className={refreshes ? 'fp-spin' : undefined} aria-hidden />
            Regenerate
          </button>
        )}
      </div>
      <span className="sr-only" role="status">
        {rising
          ? standings.map(({ p }) => p.name).join(', ')
          : picks.map(({ p }) => p.name).join(', ')}
      </span>
      {rising ? (
        <Rising rows={standings} open={open} />
      ) : (
        <div className="fp-picks">
          <div className="fp-columns" aria-hidden="true">
            <span>Today’s picks</span>
            <span>Why they stand out</span>
          </div>
          {picks.map(({ p }) => (
            <button key={p.id} className="fp-person" onClick={() => open(p.id)}>
              <span className="ex-name">
                <ProfilePicture src={p.photo?.path} />
                <span>
                  {p.name}
                  <small>{[p.org, p.role].filter(Boolean).join(' · ')}</small>
                </span>
              </span>
              <span className="ex-work">
                <span>{p.founder!.summary}</span>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

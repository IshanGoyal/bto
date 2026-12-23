import { companyTopic } from './investor'
import { useEffect, useState } from 'react'
import { ArrowUpRight, ArrowLeft, Bookmark, ChevronRight, Search, X, Table2 } from 'lucide-react'
import { api, Avatar, count, when } from './shared'
import { directRole, roleLabel } from './types'
import type { CompanyList, CompanyPerson, Connection, Saved, Stats } from './types'
import './companies.css'

const changes: Record<string, [string, string]> = {
  Cursor: ['Cursor joined SpaceX.', 'https://cursor.com/blog/joining-spacex'],
  xAI: ['SpaceX acquired xAI.', 'https://new.spacex.com/updates'],
  'World Labs': [
    'AMD acquired World Labs on November 16, 2026.',
    'https://newsroom.amd.com/news/amd-completes-acquisition-world-labs/',
  ],
  Groq: [
    'Part of the team moved to NVIDIA.',
    'https://groq.com/newsroom/groq-and-nvidia-enter-non-exclusive-inference-technology-licensing-agreement-to-accelerate-ai-inference-at-global-scale',
  ],
}
const labels: Record<Connection, string> = {
  Team: 'Team role',
  Affiliation: 'Paper affiliation',
  Credit: 'Work credit',
  Directory: 'Directory',
}
const normalize = (s: string) => s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').trim()

export function Companies({
  stats,
  open,
  change,
  saved,
  explore,
  company,
  select,
}: {
  stats: Stats
  open: (id: string, ids?: string[]) => void
  change: (body: unknown) => Promise<boolean>
  saved: Saved
  explore: (name: string) => void
  company: string
  select: (name: string) => void
}) {
  const [info, setInfo] = useState<CompanyList>()
  const [filter, setFilter] = useState('')
  const [sector, setSector] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const ac = new AbortController()
    api<CompanyList>('companies', undefined, ac.signal)
      .then(setInfo)
      .catch((e) => {
        if (!ac.signal.aborted) setError(e.message)
      })
    return () => ac.abort()
  }, [stats.version])
  if (!info) return <p className="blank">{error || 'Loading companies…'}</p>
  const matches = info.companies.filter(
    (c) =>
      (!sector || c.sector === sector) &&
      (companyTopic(filter, c) ??
        normalize([c.name, c.focus, ...c.aliases].join(' ')).includes(normalize(filter)))
  )
  const active = matches.find((c) => c.name === company) || matches[0]
  const sectors = stats.sectors.filter((s) => info.companies.some((c) => c.sector === s.id))
  const expand = (name: string) => {
    setFilter('')
    setSector('')
    select(name)
  }
  return (
    <div className={'companies ' + (company ? 'is-focused' : '')}>
      <div className="company-list">
        <div className="company-list-head">
          <h1>Companies</h1>
          <div className="company-summary">
            {count(info.total)} profiles across {info.companies.length} teams
          </div>
          <label className="company-search">
            <Search />
            <input
              type="search"
              aria-label="Find a company"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Find a company…"
            />
          </label>
          <select
            aria-label="Company frontier"
            value={sector}
            onChange={(e) => setSector(e.target.value)}
          >
            <option value="">All frontiers</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="company-options">
          {matches.map((c) => (
            <button
              key={c.name}
              className={active === c ? 'picked' : ''}
              onClick={() => select(c.name)}
              aria-pressed={active === c}
            >
              <span>{c.name}</span>
              <small>{c.total}</small>
              <ChevronRight />
            </button>
          ))}
          {!matches.length && (
            <button className="text" onClick={() => expand('')}>
              Clear filters <X />
            </button>
          )}
        </div>
      </div>
      {active ? (
        <CompanyDetail
          key={active.name + stats.version}
          active={active}
          frontier={sectors.find((s) => s.id === active.sector)?.name || ''}
          captured={info.captured}
          open={open}
          change={change}
          saved={saved}
          expand={expand}
          explore={explore}
          back={() => select('')}
        />
      ) : (
        <p className="blank">No companies match these filters.</p>
      )}
    </div>
  )
}

function CompanyDetail({
  active,
  frontier,
  captured,
  open,
  change,
  saved,
  expand,
  explore,
  back,
}: {
  active: CompanyList['companies'][number]
  frontier: string
  captured: string
  open: (id: string, ids?: string[]) => void
  change: (body: unknown) => Promise<boolean>
  saved: Saved
  expand: (name: string) => void
  explore: (name: string) => void
  back: () => void
}) {
  const [people, setPeople] = useState<CompanyPerson[]>()
  const [tab, choose] = useState<'Meet' | 'Check' | 'Current' | 'All'>('Meet')
  const [evidence, setEvidence] = useState<Connection | 'All'>('All')
  const [basis, setBasis] = useState('')
  const [query, setQuery] = useState('')
  const [contributors, setContributors] = useState(false)
  const [short, setShort] = useState(false)
  const [multi, setMulti] = useState(false)
  const [error, setError] = useState('')
  const [limit, more] = useState(20)
  useEffect(() => {
    const ac = new AbortController()
    api<CompanyPerson[]>('companies?name=' + encodeURIComponent(active.name), undefined, ac.signal)
      .then(setPeople)
      .catch((e) => {
        if (!ac.signal.aborted) setError(e.message)
      })
    return () => ac.abort()
  }, [active.name])
  const reasons = new Map<string, number>()
  if (tab === 'Check')
    for (const { meeting } of people ?? []) {
      if (!meeting?.rank || directRole(meeting)) continue
      const label = roleLabel[meeting.status]
      reasons.set(label, (reasons.get(label) ?? 0) + 1)
    }
  const rows = people?.filter(
    (p) =>
      (tab === 'Meet'
        ? !!p.meeting?.rank && directRole(p.meeting)
        : tab === 'Check'
          ? !!p.meeting?.rank && !directRole(p.meeting)
          : tab === 'Current'
            ? directRole(p.meeting)
            : evidence === 'All' || p.connection === evidence) &&
      (tab !== 'Check' || !basis || (p.meeting && roleLabel[p.meeting.status] === basis)) &&
      (tab !== 'Check' || !short || p.meeting?.custom) &&
      (!query ||
        normalize(
          [
            p.name,
            p.meeting?.role,
            p.meeting?.built,
            p.meeting?.custom ? p.meeting.why : undefined,
            p.evidence.role,
            p.evidence.title,
            p.meeting && roleLabel[p.meeting.status],
          ].join(' ')
        ).includes(normalize(query))) &&
      (!contributors || !['Founder', 'Leader'].includes(p.kind)) &&
      (!multi || p.sources > 1)
  )
  if (tab !== 'All') rows?.sort((a, b) => (a.meeting?.rank ?? 99) - (b.meeting?.rank ?? 99))
  const changeTab = (to: typeof tab) => {
    choose(to)
    more(20)
    setEvidence('All')
    setBasis('')
  }
  const update = changes[active.name]
  return (
    <section className="company-detail">
      <button className="company-back text" onClick={back}>
        <ArrowLeft /> Companies
      </button>
      <div className="eyebrow">
        {frontier} · As of {when(captured)}
      </div>
      <div className="company-heading">
        <h1>{active.name}</h1>
        <button className="outline" onClick={() => explore(active.name)}>
          <Table2 /> Open in Index
        </button>
      </div>
      <p className="company-focus">{active.focus}</p>
      {update && (
        <a className="company-notice" target="_blank" rel="noreferrer" href={update[1]}>
          {update[0]} <ArrowUpRight />
        </a>
      )}
      <div className="tabs company-tabs">
        <button className={tab === 'Meet' ? 'chosen' : ''} onClick={() => changeTab('Meet')}>
          Who to meet <span>{active.shortlist}</span>
        </button>
        <button className={tab === 'Check' ? 'chosen' : ''} onClick={() => changeTab('Check')}>
          Verify first <span>{active.meetings - active.shortlist}</span>
        </button>
        <button className={tab === 'Current' ? 'chosen' : ''} onClick={() => changeTab('Current')}>
          Direct roles <span>{active.current}</span>
        </button>
        <button className={tab === 'All' ? 'chosen' : ''} onClick={() => changeTab('All')}>
          All profiles <span>{active.total}</span>
        </button>
      </div>
      <div className="company-filters">
        <label className="company-search">
          <Search />
          <input
            type="search"
            aria-label="Find people or work"
            placeholder="Find people or work…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              more(20)
            }}
          />
        </label>
        {tab === 'Check' && reasons.size > 1 && (
          <select
            aria-label="Affiliation evidence"
            value={basis}
            onChange={(e) => {
              setBasis(e.target.value)
              more(20)
            }}
          >
            <option value="">All evidence</option>
            {[...reasons].map(([label, total]) => (
              <option key={label} value={label}>
                {label} ({total})
              </option>
            ))}
          </select>
        )}
        {tab === 'All' && (
          <select
            aria-label="Connection type"
            value={evidence}
            onChange={(e) => {
              setEvidence(e.target.value as Connection | 'All')
              more(20)
            }}
          >
            <option value="All">All connections</option>
            {(Object.keys(labels) as Connection[])
              .filter((k) => active.counts[k])
              .map((k) => (
                <option key={k} value={k}>
                  {labels[k]} ({active.counts[k]})
                </option>
              ))}
          </select>
        )}
        <label>
          <input
            type="checkbox"
            checked={contributors}
            onChange={() => {
              setContributors(!contributors)
              more(20)
            }}
          />{' '}
          Hide founders &amp; leaders
        </label>
        <label>
          <input
            type="checkbox"
            checked={multi}
            onChange={() => {
              setMulti(!multi)
              more(20)
            }}
          />{' '}
          2+ sources
        </label>
        {tab === 'Check' && (
          <label>
            <input type="checkbox" checked={short} onChange={(e) => setShort(e.target.checked)} />{' '}
            Individual notes
          </label>
        )}
        <small>{rows ? count(rows.length) + ' matching' : ''}</small>
      </div>
      {error ? (
        <p className="blank">{error}</p>
      ) : !rows ? (
        <p className="blank">Loading profiles…</p>
      ) : (tab === 'Current' && !active.current) || (tab === 'Meet' && !active.shortlist) ? (
        <p className="blank">
          {tab === 'Meet' ? 'No shortlisted profiles with confirmed roles.' : 'No confirmed roles.'}{' '}
          <button className="text" onClick={() => changeTab('Check')}>
            See leads to verify
          </button>
        </p>
      ) : tab === 'Check' && active.meetings === active.shortlist ? (
        <p className="blank">
          No roles to verify.{' '}
          <button className="text" onClick={() => changeTab('Meet')}>
            See who to meet
          </button>
        </p>
      ) : !rows.length ? (
        <p className="blank">
          No matches.{' '}
          <button
            className="text"
            onClick={() => {
              setMulti(false)
              setShort(false)
              setContributors(false)
              setQuery('')
              changeTab('All')
            }}
          >
            Clear filters
          </button>
        </p>
      ) : (
        <>
          {tab === 'Check' && (
            <p className="meeting-caption">
              {active.name === 'World Labs'
                ? 'Select “Now at AMD” for confirmed moves.'
                : 'Current roles for these people are unconfirmed.'}
            </p>
          )}
          {rows.slice(0, limit).map((p) => {
            const c = p.evidence,
              m = p.meeting,
              expanded = m && tab !== 'All',
              pinned = !!saved.marks[p.id]?.pinned
            return (
              <div key={p.id}>
                <article className={'company-person' + (expanded ? ' has-meeting' : '')}>
                  <button
                    className="company-identity"
                    onClick={() =>
                      open(
                        p.id,
                        rows.map((r) => r.id)
                      )
                    }
                  >
                    <Avatar p={p} size={34} />
                    <span>
                      <b>{p.name}</b>
                      <small>{m ? m.role : c.role}</small>
                      {m && (
                        <small className={'role-proof ' + (directRole(m) ? 'direct' : '')}>
                          {roleLabel[m.status]}
                        </small>
                      )}
                    </span>
                  </button>
                  <div className="company-work">
                    {expanded && m ? (
                      <>
                        {m.built && <p className="work-note">{m.built}</p>}
                        {m.custom && m.why && (
                          <details className="meeting-note">
                            <summary>Individual note</summary>
                            <p>{m.why}</p>
                          </details>
                        )}
                        <div>
                          <a href={m.proof} target="_blank" rel="noreferrer">
                            {m.status === 'Work'
                              ? m.workUrl !== m.proof
                                ? 'Credit record'
                                : 'View work'
                              : m.workUrl === m.proof
                                ? 'Source'
                                : 'Role source'}{' '}
                            <ArrowUpRight />
                          </a>
                          {m.workUrl && m.workUrl !== m.proof && (
                            <a href={m.workUrl} target="_blank" rel="noreferrer">
                              View work <ArrowUpRight />
                            </a>
                          )}
                          {m.otherUrl && (
                            <a href={m.otherUrl} target="_blank" rel="noreferrer">
                              Second work <ArrowUpRight />
                            </a>
                          )}
                          {m.byline && (
                            <span>
                              Author {m.byline.position} of {m.byline.authors}
                            </span>
                          )}
                          {m.date && <span>{when(m.date)}</span>}
                          <button
                            onClick={() =>
                              open(
                                p.id,
                                rows.map((r) => r.id)
                              )
                            }
                          >
                            Full profile →
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() =>
                            open(
                              p.id,
                              rows.map((r) => r.id)
                            )
                          }
                        >
                          {c.kind === 'Organization'
                            ? c.detail.startsWith(c.role + ' at ') || p.connection === 'Directory'
                              ? labels[p.connection] + ' · ' + active.name
                              : c.detail
                            : c.title}
                        </button>
                        <div>
                          <a href={c.record || c.url} target="_blank" rel="noreferrer">
                            {c.source}
                            <ArrowUpRight />
                          </a>
                          {c.date && <span>{when(c.date)}</span>}
                          {c.kind !== 'Organization' && <span>{labels[p.connection]}</span>}
                          {p.sources > 1 && (
                            <button
                              onClick={() =>
                                open(
                                  p.id,
                                  rows.map((r) => r.id)
                                )
                              }
                            >
                              {p.sources} sources
                            </button>
                          )}
                          {p.related.map((name) => (
                            <button key={name} onClick={() => expand(name)}>
                              Also {name} →
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                  <button
                    className={'icon ' + (pinned ? 'bookmarked' : '')}
                    aria-label={(pinned ? 'Unsave ' : 'Save ') + p.name}
                    aria-pressed={pinned}
                    onClick={() => void change({ action: 'mark', id: p.id, pinned: !pinned })}
                  >
                    <Bookmark fill={pinned ? 'currentColor' : 'none'} />
                  </button>
                </article>
              </div>
            )
          })}
          {rows.length > limit && (
            <button className="outline more-people" onClick={() => more(limit + 20)}>
              Show {Math.min(20, rows.length - limit)} more
            </button>
          )}
        </>
      )}
    </section>
  )
}

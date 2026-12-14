import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  ArrowDownLeft,
  Bookmark,
  ChevronDown,
  Radio,
  Search,
  X,
  Mail,
  Waves,
  BookOpen,
  Network,
  ChevronsUpDown,
  FileCheck2,
} from 'lucide-react'
import type { Row, BuilderLink, Saved, Stats, Lead } from './types'
import type { Change } from './Panels'
import { api, Avatar, when } from './shared'
import './networks.css'

const tabs = {
  all: 'All networks',
  jmail: 'Jmail',
  macro: 'Macrogrants',
  shared: 'Collaborators',
  recommended: 'Recommendations',
}
export type NetworkTab = keyof typeof tabs
export function networkTab() {
  const hash = location.hash.split('/')[1]
  return Object.hasOwn(tabs, hash) ? (hash as NetworkTab) : 'all'
}
const details = {
  all: 'People behind the projects, their collaborators and public recommendations.',
  jmail: 'Creators and contributors credited by Jmail, with each person’s work.',
  macro: 'The director and review board listed by the Macrogrants Foundation.',
  shared: 'People who worked with a Jmail contributor on another named project.',
  recommended:
    'People and sites recommended by Luke Igel. A recommendation alone doesn’t establish collaboration.',
}
export function Label({ link }: { link: BuilderLink }) {
  const Icon = { jmail: Mail, macro: Waves, shared: Network, recommended: BookOpen }[link.key]
  return (
    <span className={'work-tag ' + link.key}>
      <Icon />
      {link.key === 'recommended' ? 'Luke’s list' : link.work}
    </span>
  )
}
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
const connections = (r: Row) => r.builder!.links
export function sharedWork(p: Pick<Row, 'builder'>, peer: Row) {
  const work: string[] = []
  for (const link of p.builder?.links || []) {
    const other = peer.builder?.links.find((l) => l.url === link.url)
    if (!other) continue
    if (link.key === 'shared') work.push(link.work)
    if (link.key === 'jmail')
      work.push(...(link.components || []).filter((c) => other.components?.includes(c)))
  }
  return work.join(' · ')
}
function belongs(p: Row, tab: NetworkTab) {
  return (
    tab === 'all' ||
    (tab === 'shared'
      ? !connections(p).some((l) => l.key === 'jmail') &&
        connections(p).some((l) => l.key === 'shared')
      : connections(p).some((l) => l.key === tab))
  )
}
export function MoveLine({ lead }: { lead: Lead }) {
  const m = lead.move
  if (!m) return <span>{lead.text}</span>
  return (
    <span className="move-line">
      {m.from && <span>{m.to ? m.from : 'Left ' + m.from}</span>}
      {m.from && m.to && <ArrowRight />}
      {m.to && <span>{m.from ? m.to : 'Joined ' + m.to}</span>}
    </span>
  )
}
export function Networks({
  tab,
  switchTo,
  saved,
  change,
  open,
  signals,
  stats,
}: {
  tab: NetworkTab
  switchTo: (t: NetworkTab) => void
  saved: Saved
  change: Change
  open: (id: string, ids?: string[]) => void
  signals: () => void
  stats: Stats
}) {
  const [network, load] = useState<Row[]>([]),
    [error, fail] = useState(false)
  const [q, setQ] = useState(''),
    [savedOnly, restrict] = useState(false),
    [sort, order] = useState('Featured')
  const [expanded, expand] = useState('')
  useEffect(() => {
    const ac = new AbortController()
    api<Row[]>('builders', undefined, ac.signal)
      .then(load)
      .catch(() => {
        if (!ac.signal.aborted) fail(true)
      })
    return () => ac.abort()
  }, [stats.version])
  const featured = (r: Row) => {
    const links = connections(r)
    if (tab === 'macro' && links.some((l) => l.role === 'Director')) return -1
    if (links.some((l) => l.role === 'Co-creator')) return 0
    if (belongs(r, 'jmail') && belongs(r, 'macro')) return 1
    if (belongs(r, 'jmail')) return 2
    if (belongs(r, 'macro')) return 3
    if (belongs(r, 'shared')) return 4
    return 5
  }
  const roster = network.filter((p) => belongs(p, tab)).sort((a, b) => featured(a) - featured(b))
  const terms = norm(q).split(/\s+/).filter(Boolean)
  const rows = roster.filter(
    (p) =>
      (!savedOnly || saved.marks[p.id]?.pinned) &&
      terms.every((t) =>
        norm(
          [
            p.name,
            p.org,
            p.role,
            ...(p.builder?.orgAliases || []),
            p.builder?.site,
            p.builder?.bio,
            p.builder?.why,
            ...connections(p).map((l) =>
              [l.work, l.role, l.detail, ...(l.components || [])].join(' ')
            ),
          ].join(' ')
        ).includes(t)
      )
  )
  if (sort === 'Name') rows.sort((a, b) => a.name.localeCompare(b.name))
  if (sort === 'Most links') rows.sort((a, b) => connections(b).length - connections(a).length)
  const chooseNetwork = (next: NetworkTab) => {
    setQ('')
    expand('')
    restrict(false)
    switchTo(next)
  }
  const latest = saved.leads
    .filter((l) => l.move && l.person && l.status === 'open')
    .sort((a, b) => b.published!.localeCompare(a.published!))
    .slice(0, 5)
  return (
    <section className="net-page">
      <div className="net-wrap">
        <div className="net-title">
          <div>
            <div className="eyebrow">
              <Network /> People directory
            </div>
            <h1>Builder networks</h1>
            <p>{details[tab]}</p>
          </div>
          <svg aria-hidden="true" className="net-swell" viewBox="0 0 334 90" fill="none">
            {Array.from({ length: 23 }, (_, i) => (
              <path
                key={i}
                d={
                  'M0 ' +
                  (50 + i * 1.35) +
                  ' C72 ' +
                  (55 - i * 1.9) +
                  ' 76 ' +
                  (15 + i * 3.9) +
                  ' 154 ' +
                  (45 + i * 1.55) +
                  ' S260 ' +
                  (-39 + i * 5.8) +
                  ' 334 ' +
                  (32 + i * 1.5)
                }
              />
            ))}
          </svg>
        </div>
        <div className="net-mobile">
          <select
            value={tab}
            aria-label="Select network"
            onChange={(e) => chooseNetwork(e.target.value as NetworkTab)}
          >
            {(Object.keys(tabs) as NetworkTab[]).map((t) => (
              <option value={t} key={t}>
                {tabs[t]} · {network.filter((p) => belongs(p, t)).length}
              </option>
            ))}
          </select>
          <button className="text" onClick={signals}>
            <Radio />
            Whispers
          </button>
        </div>
        <div className="tabs net-tabs">
          {(Object.keys(tabs) as NetworkTab[]).map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              className={tab === t ? 'chosen' : ''}
              onClick={() => chooseNetwork(t)}
            >
              {tabs[t]} <span>{network.filter((p) => belongs(p, t)).length}</span>
            </button>
          ))}
        </div>
        <div className="net-grid">
          <div className="net-list">
            <div className="net-tools">
              <label className="net-find">
                <Search />
                <input
                  aria-label="Filter this network"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Filter by name, employer or work…"
                />
                {q && (
                  <button aria-label="Clear network filter" onClick={() => setQ('')}>
                    <X />
                  </button>
                )}
              </label>
              <label className="net-sort">
                <ChevronsUpDown />
                <select
                  aria-label="Sort network"
                  value={sort}
                  onChange={(e) => order(e.target.value)}
                >
                  <option>Featured</option>
                  <option>Name</option>
                  <option>Most links</option>
                </select>
              </label>
              <button
                className="net-saved"
                aria-pressed={savedOnly}
                onClick={() => restrict(!savedOnly)}
              >
                <Bookmark fill={savedOnly ? 'currentColor' : 'none'} />
                Saved only
              </button>
            </div>
            <p className="list-caption">
              {rows.length === roster.length ? rows.length : rows.length + ' of ' + roster.length}{' '}
              people <span>Work & connections</span>
            </p>
            {error ? (
              <p className="blank">Unable to load networks.</p>
            ) : !network.length ? (
              <p className="blank">Loading directory…</p>
            ) : (
              !rows.length && (
                <p className="blank">
                  No matches.{' '}
                  <button
                    className="text"
                    onClick={() => {
                      setQ('')
                      restrict(false)
                    }}
                  >
                    Clear filters
                  </button>
                </p>
              )
            )}
            {rows.map((p) => {
              const links = connections(p),
                main = links.find((l) => l.key === tab) || links[0]
              const pinned = !!saved.marks[p.id]?.pinned,
                active = expanded === p.id
              const peers = network.filter((other) => other.id !== p.id && sharedWork(p, other))
              const cross = peers.filter((other) => belongs(other, 'jmail'))
              const desc =
                tab === 'all' && p.org !== 'Affiliation unlisted'
                  ? p.reason
                  : main.key === 'recommended'
                    ? p.builder?.bio || main.detail
                    : main.detail
              return (
                <article className={'person-entry' + (active ? ' expanded' : '')} key={p.id}>
                  <div className="person-body">
                    <button
                      className="net-identity"
                      onClick={() =>
                        open(
                          p.id,
                          rows.map((r) => r.id)
                        )
                      }
                    >
                      <Avatar p={p} size={43} portrait={p.builder?.portrait} />
                      <span>
                        <b>{p.name}</b>
                        <small>
                          {p.org === 'Affiliation unlisted' ? p.role : p.org + ' · ' + p.role}
                        </small>
                      </span>
                    </button>
                    <button
                      className={'icon pin' + (pinned ? ' pinned' : '')}
                      aria-label={(pinned ? 'Unsave ' : 'Save ') + p.name}
                      aria-pressed={pinned}
                      onClick={() => change({ action: 'mark', id: p.id, pinned: !pinned })}
                    >
                      <Bookmark fill={pinned ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="person-copy">
                    <p>{desc}</p>
                    <div className="net-chips">
                      {links.map((l) => (
                        <a
                          key={l.url}
                          title={l.work + ' · ' + l.role}
                          href={l.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Label link={l} />
                        </a>
                      ))}
                      <button
                        className="connection-toggle"
                        aria-expanded={active}
                        onClick={() => expand(active ? '' : p.id)}
                      >
                        {!belongs(p, 'jmail') && cross.length
                          ? 'With ' + cross[0].name
                          : peers.length
                            ? peers.length +
                              (peers.length === 1 ? ' collaborator' : ' collaborators')
                            : 'Details'}
                        <ChevronDown />
                      </button>
                    </div>
                    {active && (
                      <div className="net-detail">
                        {p.builder?.why && (
                          <p>
                            <strong>Why meet</strong> {p.builder.why}
                          </p>
                        )}
                        {peers.length > 0 && (
                          <div className="net-peers">
                            {peers.map((peer) => (
                              <button key={peer.id} onClick={() => open(peer.id)}>
                                <Avatar p={peer} size={22} />
                                {peer.name}
                                <small>{sharedWork(p, peer)}</small>
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="actions">
                          <button className="text" onClick={() => open(p.id)}>
                            Full profile <ArrowRight />
                          </button>
                          {p.builder?.site && (
                            <a target="_blank" rel="noreferrer" href={p.builder.site}>
                              Personal page <ArrowUpRight />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
          <aside className="net-rail">
            <div className="rail-head">
              <Radio />
              <h2>Whispers</h2>
              <button onClick={signals} aria-label="Open ArfurGrok feed">
                <ArrowUpRight />
              </button>
            </div>
            <div className="rail-intro">
              Unverified moves from{' '}
              <a href="https://x.com/ArfurGrok" target="_blank" rel="noreferrer">
                @ArfurGrok
              </a>
            </div>
            {latest.map((l) => (
              <button
                className="move-item"
                key={l.id}
                onClick={() => open(l.person!, [...new Set(latest.map((x) => x.person!))])}
              >
                <span className={l.move!.to ? 'moving-in' : 'moving-out'}>
                  {l.move!.to ? <ArrowDownLeft /> : <ArrowUpRight />}
                </span>
                <span>
                  <b>{l.move!.name}</b>
                  <MoveLine lead={l} />
                </span>
                <time>{when(l.published!).split(',')[0]}</time>
              </button>
            ))}
            <button onClick={signals} className="all-signals">
              View all {stats.signals?.count} posts <ArrowRight />
            </button>
            <div className="rail-note">
              <FileCheck2 />{' '}
              <div>
                <b>How people are connected</b>
                <p>
                  Shared work links named collaborators. Recommendations come from Luke Igel’s
                  public list. Neither establishes personal trust.
                </p>
                <a href="https://jmail.world/about#built-by" target="_blank" rel="noreferrer">
                  Jmail credits <ArrowUpRight />
                </a>
                <a href="https://macrogrants.com/#people" target="_blank" rel="noreferrer">
                  Macrogrants board <ArrowUpRight />
                </a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}

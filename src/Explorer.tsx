import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Boxes,
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Link2,
  Medal,
  Network,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import {
  creditTitleUrl,
  searchDirectory,
  fold,
  groupKey,
  indexDirectory,
  matches,
  terms,
  type Directory,
  type PublicIndex,
  type PublicPerson,
} from './directory'
import { events, medals, olympiads, olympiadIntent, type OlympiadFilter } from './olympiads'
import { ProfilePicture, PhotoCredit } from './ProfilePicture'
import { WaveMark } from './WaveMark'
import './explorer.css'

const count = (n: number) => n.toLocaleString('en-US')
const views = ['People', 'Companies', 'Networks']
const read = () => new URLSearchParams(location.hash.split('?')[1] || '')
const link = (params: URLSearchParams) => '#explore' + (params.size ? '?' + params.toString() : '')
const kindIcon = { Paper: FileText, Project: Boxes, Organization: Building2, Achievement: BookOpen }
function CompanyBadge({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/)
  const hue = [214, 162, 263, 19, 192, 340, 239][(name.codePointAt(0)! + name.length) % 7]
  return (
    <span
      className="ex-avatar"
      aria-hidden
      style={{ background: 'hsl(' + hue + ' 50% 95%)', color: 'hsl(' + hue + ' 40% 36%)' }}
    >
      {(parts[0].slice(0, 1) + (parts.length > 1 ? parts.at(-1)!.slice(0, 1) : '')).toUpperCase()}
    </span>
  )
}

// The crests trace slow ellipses. Each line follows the one above it, with
// less lift at depth. The first and last frames meet at the same phase.
function swell(depth: number, phase: number) {
  const t = phase - depth * 0.7
  const lift = 1 - 0.48 * depth
  const level = 48 + 32 * depth
  const points = [
    [0, level + 8],
    [97 + 16 * Math.sin(t), level - (9 + 6 * Math.cos(t)) * lift],
    [198 + 20 * Math.sin(t - 1.5), level + (15 + 6 * Math.cos(t - 1.5)) * lift],
    [322 + 26 * Math.sin(t - 3), level - (27 + 8 * Math.cos(t - 3)) * lift],
    [460, level + 8],
  ]
  // Horizontal tangents keep the crests rounded even as their spacing changes.
  let path = `M0 ${points[0][1]}`
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i]
    const [prevX, prevY] = points[i - 1]
    const handle = (x - prevX) * 0.43
    const curve = [prevX + handle, prevY, x - handle, y, x, y].map((n) => n.toFixed(2))
    path += ' C' + curve.join(' ')
  }
  return path
}

const swells = Array.from({ length: 9 }, (_, i) => {
  const depth = i / 8
  const cycle = Array.from({ length: 32 }, (_, frame) =>
    swell(depth, (2 * Math.PI * frame) / 32 + 2.3)
  )
  return { still: cycle[0], frames: [...cycle, cycle[0]].join(';') }
})

function Tide() {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const svg = ref.current!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    // Start the timeline once the SVG has been attached and is in view.
    svg.pauseAnimations()
    let visible = false
    const sync = () => {
      if (reduced.matches || !visible) svg.pauseAnimations()
      else svg.unpauseAnimations()
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(svg)
    reduced.addEventListener('change', sync)
    return () => {
      observer.disconnect()
      reduced.removeEventListener('change', sync)
    }
  }, [])
  return (
    <svg
      ref={ref}
      className="ex-tide"
      viewBox="0 0 460 112"
      aria-hidden="true"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <linearGradient id="tide-color">
          <stop stopColor="#6699ea" stopOpacity="0" />
          <stop offset=".3" stopColor="#6092df" stopOpacity=".68" />
          <stop offset=".68" stopColor="#215fd7" />
          <stop offset=".82" stopColor="#3678d9" stopOpacity=".86" />
          <stop offset="1" stopColor="#6699ea" stopOpacity="0" />
        </linearGradient>
      </defs>
      {swells.map(({ still, frames }, i) => (
        <path
          key={i}
          d={still}
          stroke="url(#tide-color)"
          strokeOpacity={0.9 - i * 0.076}
          vectorEffect="non-scaling-stroke"
        >
          <animate attributeName="d" values={frames} dur="16s" repeatCount="indefinite" />
        </path>
      ))}
    </svg>
  )
}

function CompetitionFilters({
  intent,
  results,
  change,
}: {
  intent: NonNullable<ReturnType<typeof olympiadIntent>>
  results: ReturnType<typeof searchDirectory>
  change: (q: string) => void
}) {
  const { filter, rest } = intent
  function set(values: Partial<OlympiadFilter>) {
    const { event, year, medal } = { ...filter, ...values }
    change([event || 'Olympiad', medal, year, rest].filter(Boolean).join(' '))
  }
  return (
    <section className="ex-olympiads" aria-label="Olympiad results">
      <div className="ex-events" role="group" aria-label="Subject">
        <button aria-pressed={!filter.event} onClick={() => set({ event: undefined })}>
          All <span>{count(results.total)}</span>
        </button>
        {events.map((code) => (
          <button
            key={code}
            aria-pressed={filter.event === code}
            onClick={() => set({ event: code })}
          >
            {olympiads[code][0]} <span>{count(results.counts.get(code) || 0)}</span>
          </button>
        ))}
      </div>
      <div className="ex-options">
        <label>
          <select
            aria-label="Medal"
            value={filter.medal || ''}
            onChange={(e) => set({ medal: medals.find((m) => m === e.target.value) })}
          >
            <option value="">All medals</option>
            {medals.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label>
          <select
            aria-label="Competition year"
            value={filter.year || ''}
            onChange={(e) => set({ year: e.target.value })}
          >
            <option value="">All years</option>
            {Array.from({ length: 11 }, (_, i) => (
              <option key={i}>{2018 - i}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <details>
          <summary>Coverage</summary>
          <p>
            Individual international medals, 2008–2018. Biology excludes 2009 and 2012. Physics and
            chemistry use independent results archives. Unresolved identities are held for review. A
            person may appear in multiple subjects.
          </p>
        </details>
      </div>
    </section>
  )
}

function PublicProfile({
  p,
  index,
  close,
  go,
  open,
}: {
  p: PublicPerson
  index: PublicIndex
  close: () => void
  go: (params: Record<string, string>) => void
  open: (id: string) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const profileURL = location.origin + location.pathname + link(new URLSearchParams({ id: p.id }))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(profileURL)
      setCopied(true)
    } catch {
      setManual(true)
    }
  }
  const related = new Set<string>()
  for (const c of p.credits) {
    const g = index.groups.get(groupKey(c))
    if (g && (g.kind === 'Project' || g.kind === 'Paper'))
      for (const id of g.ids) if (id !== p.id) related.add(id)
  }
  return (
    <dialog
      ref={modal}
      className="ex-profile"
      aria-labelledby="profile-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === modal.current) close()
      }}
    >
      <div className="ex-profile-inner">
        <div className="ex-actions">
          <button onClick={copy}>
            {copied ? <Check /> : <Link2 />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <button className="ex-icon" aria-label="Close profile" onClick={close}>
            <X />
          </button>
        </div>
        {manual && (
          <input
            aria-label="Profile link"
            readOnly
            value={profileURL}
            onFocus={(e) => e.target.select()}
          />
        )}
        <div className="ex-identity">
          <ProfilePicture src={p.photo?.path} />
          <div>
            <h2 id="profile-title">{p.name}</h2>
            <p>{[p.role, p.org].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="ex-tags">
          {p.fields.map((f) => (
            <button key={f} onClick={() => go({ field: f })}>
              {index.sectors.get(f)}
            </button>
          ))}
          {p.tags
            .filter((t) => !p.fields.some((f) => index.sectors.get(f) === t))
            .slice(0, 5)
            .map((t) => (
              <button key={t} onClick={() => go({ q: t })}>
                {t}
              </button>
            ))}
        </div>
        {p.credits.some((c) => c.result) && (
          <>
            <h3>Olympiad medals</h3>
            {p.credits
              .filter((c) => c.result)
              .map((c) => {
                const { event, medal, team } = c.result!
                return (
                  <div className="ex-source" key={event + c.year}>
                    <Medal data-medal={medal} />
                    <div>
                      <a href={c.url} target="_blank" rel="noreferrer">
                        {olympiads[event][0]} · {event} {c.year} <ArrowUpRight />
                      </a>
                      <small>
                        {medal} · {team} · {new URL(c.url).hostname.replace(/^www\./, '')}
                      </small>
                    </div>
                  </div>
                )
              })}
          </>
        )}
        {p.credits.some((c) => !c.result) && <h3>Work and sources</h3>}
        {p.credits
          .filter((c) => !c.result)
          .map((c, i) => {
            const Icon = kindIcon[c.kind]
            const group = index.groups.get(groupKey(c))
            const href = creditTitleUrl(c)
            const host = new URL(c.url).hostname.replace(/^www\./, '')
            const detail = [c.role, c.year].filter(Boolean).join(' · ')
            return (
              <div className="ex-source" key={i}>
                <Icon />
                <div>
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer">
                      {c.title} <ArrowUpRight />
                    </a>
                  ) : (
                    <span>{c.title}</span>
                  )}
                  <small>
                    {detail && detail + ' · '}
                    {href === c.url ? (
                      host
                    ) : (
                      <a href={c.url} target="_blank" rel="noreferrer">
                        Source on {host} <ArrowUpRight />
                      </a>
                    )}
                  </small>
                  {group && (
                    <button onClick={() => go({ group: group.id })}>
                      Explore {count(group.ids.length)} people <ArrowRight />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        {!!p.teams.length && (
          <>
            <h3>Companies linked to this work</h3>
            <div className="ex-tags">
              {p.teams.map((t) => (
                <button key={t} onClick={() => go({ team: t })}>
                  {t} <ChevronRight />
                </button>
              ))}
            </div>
          </>
        )}
        {!!related.size && (
          <>
            <h3>Also credited</h3>
            <div className="ex-related">
              {[...related].slice(0, 10).map((id) => {
                const other = index.byId.get(id)!
                return (
                  <button key={id} onClick={() => open(id)}>
                    <ProfilePicture src={other.photo?.path} />
                    {other.name}
                  </button>
                )
              })}
            </div>
          </>
        )}
        {p.photo && (
          <small className="ex-photo-credit">
            <PhotoCredit photo={p.photo} />
          </small>
        )}
      </div>
    </dialog>
  )
}

export function Explorer({ signIn }: { signIn: () => void }) {
  const [params, set] = useState(read)
  const [directory, loaded] = useState<Directory>()
  const [failure, fail] = useState(false)
  const [cap, limit] = useState(35)
  const [copied, copy] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const index = useMemo(() => directory && indexDirectory(directory), [directory])
  const view = views.find((v) => v === params.get('view')) || 'People'
  const q = params.get('q') || '',
    field = params.get('field') || ''
  const photos = view === 'People' && params.get('photos') === '1'
  const team = index?.companies.get(params.get('team') || '')
  const group = index?.groups.get(params.get('group') || '')
  const person = index?.byId.get(params.get('id') || '')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/directory.json', { signal: controller.signal, credentials: 'omit' })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then(loaded)
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    const onBack = () => {
      set(read())
      copy(false)
    }
    const focus = (e: KeyboardEvent) => {
      if (
        !document.querySelector('dialog[open]') &&
        ((e.key === '/' && e.target !== input.current) ||
          ((e.metaKey || e.ctrlKey) && e.key === 'k'))
      ) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    addEventListener('popstate', onBack)
    addEventListener('hashchange', onBack)
    addEventListener('keydown', focus)
    return () => {
      controller.abort()
      removeEventListener('popstate', onBack)
      removeEventListener('hashchange', onBack)
      removeEventListener('keydown', focus)
    }
  }, [])
  function navigate(
    values: Record<string, string>,
    mode: 'page' | 'filter' | 'person' | 'close' = 'page'
  ) {
    const next = mode === 'page' ? new URLSearchParams() : new URLSearchParams(params)
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (mode === 'filter' || mode === 'close') history.replaceState(null, '', link(next))
    else history.pushState({ profile: mode === 'person' }, '', link(next))
    if (mode === 'page' || mode === 'filter') {
      limit(35)
      page.current?.scrollTo(0, 0)
    }
    copy(false)
    set(next)
  }
  const open = (id: string) => navigate({ id }, 'person')
  const go = (values: Record<string, string>) => navigate(values)
  const words = useMemo(() => terms(q), [q])
  const competition = view === 'People' ? olympiadIntent(fold(q)) : undefined
  const results = useMemo(
    () =>
      view === 'People' && index
        ? searchDirectory(index, q, field, team?.name, group?.id, photos)
        : undefined,
    [index, q, field, team, group, view, photos]
  )
  const rows = results?.rows || []
  const companies =
    directory?.companies.filter(
      (c) =>
        (!field || c.sector === field) &&
        matches(
          fold([c.name, c.focus, ...c.aliases, index?.sectors.get(c.sector)].join(' ')),
          words
        )
    ) || []
  const networks = index?.networks.filter((g) => matches(fold(g.name + ' ' + g.kind), words)) || []
  const sources = directory?.sources.filter((s) => matches(fold(s.name), words)) || []
  const size =
    view === 'People' ? rows.length : view === 'Companies' ? companies.length : networks.length
  const title = team?.name || group?.name || view
  const samples =
    view === 'People'
      ? ['Reinforcement learning', 'Robotics', 'AI coding agents', 'Olympiad', 'Jmail']
      : view === 'Companies'
        ? ['Anthropic', 'Cursor', 'SpaceX', 'Figure']
        : ['Jmail', 'Macrogrants', 'Paradigm', 'Composer']
  const subtitle = team
    ? 'Public roles, past affiliations and work credits. A credit alone doesn’t establish employment.'
    : group
      ? group.kind === 'X list'
        ? 'Public list membership alone doesn’t confirm participation in the program.'
        : group.kind === 'Directory'
          ? 'People listed in the same public directory.'
          : 'People credited on the same work.'
      : view === 'People'
        ? 'Search by name, company, field or what someone has built.'
        : view === 'Companies'
          ? 'Explore the people and published work connected to each company.'
          : 'Follow the credits on shared projects, papers and public lists.'
  return (
    <div className="ex-page" ref={page}>
      <header className="ex-head">
        <div className="ex-width">
          <button className="brand ex-brand" onClick={() => go({})} aria-label="BTO home">
            <WaveMark />
            <strong>BTO</strong>
            <span>Boil the Ocean</span>
          </button>
          <nav aria-label="Browse">
            {views.map((v) => (
              <button
                key={v}
                aria-current={v === view ? 'page' : undefined}
                onClick={() => go({ view: v })}
              >
                {v}
              </button>
            ))}
          </nav>
          <button className="ex-login" onClick={signIn}>
            <UserRound /> Sign in
          </button>
        </div>
      </header>
      <main className="ex-width">
        <div className="ex-intro">
          {!group && !team && <Tide />}
          {(team || group) && (
            <button
              className="ex-back"
              onClick={() => go({ view: team ? 'Companies' : 'Networks' })}
            >
              <ArrowLeft /> All {team ? 'companies' : 'networks'}
            </button>
          )}
          <h1>{title}</h1>
          <p>
            {subtitle}{' '}
            {group && (
              <a href={group.url} target="_blank" rel="noreferrer">
                Source <ArrowUpRight />
              </a>
            )}
          </p>
        </div>
        <div className="ex-box">
          <Search />
          <input
            ref={input}
            type="text"
            aria-label={'Search ' + view.toLowerCase()}
            placeholder={
              view === 'People'
                ? 'Search people or skills…'
                : view === 'Companies'
                  ? 'Search companies…'
                  : 'Search networks…'
            }
            value={q}
            onChange={(e) => navigate({ q: e.target.value }, 'filter')}
          />
          {q ? (
            <button
              className="ex-icon"
              aria-label="Clear search"
              onClick={() => {
                navigate({ q: '' }, 'filter')
                input.current?.focus()
              }}
            >
              <X />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
          {view !== 'Networks' && (
            <label className={'ex-select' + (field ? ' selected' : '')}>
              <select
                value={field}
                aria-label="Field"
                onChange={(e) => navigate({ field: e.target.value }, 'filter')}
              >
                <option value="">All fields</option>
                {directory?.sectors
                  .filter((s) =>
                    view === 'Companies'
                      ? directory.companies.some((c) => c.sector === s.id)
                      : (!team && !group) ||
                        index?.rows.some(
                          (r) =>
                            r.p.fields.includes(s.id) &&
                            (team ? r.p.teams.includes(team.name) : group?.ids.includes(r.p.id))
                        )
                  )
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
              <ChevronDown />
            </label>
          )}
        </div>
        <div className={'ex-filters' + (competition ? ' ex-has-events' : '')}>
          {competition && <span className="ex-coverage">International medalists · 2008–2018</span>}
          {view === 'People' && (
            <button
              aria-pressed={photos}
              onClick={() => navigate({ photos: photos ? '' : '1' }, 'filter')}
            >
              {photos ? <Check /> : <Camera />} Photos only
            </button>
          )}
          {q || field || team || group || photos ? (
            <>
              <button className="ex-clear" onClick={() => go({ view })}>
                Clear filters <X />
              </button>
              <button
                className="ex-share"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href)
                    copy(true)
                  } catch {
                    window.prompt('Share this link', location.href)
                  }
                }}
              >
                {copied ? <Check /> : <Link2 />}
                {copied ? 'Copied' : 'Share view'}
              </button>
            </>
          ) : (
            samples.map((s) => (
              <button key={s} onClick={() => navigate({ q: s }, 'filter')}>
                {s}
              </button>
            ))
          )}
        </div>
        {competition && results && (
          <CompetitionFilters
            intent={competition}
            results={results}
            change={(q) => navigate({ q }, 'filter')}
          />
        )}
        {!index ? (
          <div role="status" className="ex-empty">
            {failure ? (
              <>
                <p>Couldn’t load the directory.</p>
                <button onClick={() => location.reload()}>Try again</button>
              </>
            ) : (
              'Loading directory…'
            )}
          </div>
        ) : (
          <>
            <div className="ex-section">
              <h2 aria-live="polite">
                {count(size)}{' '}
                {size === 1
                  ? view === 'People'
                    ? 'person'
                    : view === 'Companies'
                      ? 'company'
                      : 'network'
                  : view.toLowerCase()}
              </h2>
              {view === 'People' && (
                <>
                  <span>{competition ? 'Delegation' : 'Affiliation'}</span>
                  <span>{competition ? 'Olympiad medals' : 'Selected work & sources'}</span>
                </>
              )}
            </div>
            {!size && (
              <div className="ex-empty">
                <p>No matches in this view.</p>
                <button onClick={() => go({ view })}>See all {view.toLowerCase()}</button>
              </div>
            )}
            {view === 'People' && (
              <div className="ex-rows">
                {rows.slice(0, cap).map(({ p, work, awards }) => {
                  const award = work.result
                  const Icon = award ? Medal : kindIcon[work.kind]
                  const first =
                    award &&
                    awards.filter(
                      (c) => c.result.event === award.event && c.result.medal === award.medal
                    )
                  const years = first?.map((c) => c.year).join(', ')
                  const extra = first ? awards.length - first.length : 0
                  return (
                    <button key={p.id} className="ex-person" onClick={() => open(p.id)}>
                      <span className="ex-name">
                        <ProfilePicture src={p.photo?.path} />
                        <span>
                          {p.name}
                          <small>
                            {competition
                              ? p.org
                              : p.fields
                                  .map((id) => index.sectors.get(id))
                                  .slice(0, 2)
                                  .join(' · ') || 'Public profile'}
                          </small>
                        </span>
                      </span>
                      <span className="ex-org">
                        {competition
                          ? award?.team
                          : p.org || (award ? 'Team · ' + award.team : '—')}
                        {!competition && <small>{p.role}</small>}
                      </span>
                      <span className="ex-work">
                        <Icon data-medal={award?.medal} />
                        <span>
                          {award ? (
                            <>
                              {olympiads[award.event][0]} · {award.event}
                              <small>
                                {award.medal} · {years}
                                {extra > 0 ? ' · +' + extra + ' more' : ''}
                              </small>
                            </>
                          ) : work.kind === 'Organization' ? (
                            [work.role, work.title].join(' · ')
                          ) : (
                            work.title
                          )}
                        </span>
                      </span>
                      <ChevronRight />
                    </button>
                  )
                })}
              </div>
            )}
            {view === 'Companies' && (
              <div className="ex-companies">
                {companies.map((c) => (
                  <button key={c.name} onClick={() => go({ team: c.name })}>
                    <span>
                      <CompanyBadge name={c.name} />
                      <b>{c.name}</b>
                    </span>
                    <small>{c.focus}</small>
                    <span>
                      {count(index.roster.get(c.name)!.length)} people <ArrowRight />
                    </span>
                  </button>
                ))}
              </div>
            )}
            {view === 'Networks' &&
              networks.slice(0, cap).map((g) => (
                <button key={g.id} className="ex-network" onClick={() => go({ group: g.id })}>
                  {g.kind === 'Paper' ? (
                    <FileText />
                  ) : g.kind === 'Project' ? (
                    <Network />
                  ) : (
                    <Users />
                  )}
                  <span>
                    {g.name}
                    <small>{g.kind}</small>
                  </span>
                  <span>{count(g.ids.length)} people</span>
                  <ChevronRight />
                </button>
              ))}
            {view !== 'Companies' && size > cap && (
              <button className="outline ex-more" onClick={() => limit(cap + 35)}>
                Show more <ChevronDown />
              </button>
            )}
            {view === 'Networks' && !!sources.length && (
              <section className="ex-directories">
                <h2>Program directories</h2>
                {sources.map((s) => (
                  <a key={s.url} target="_blank" rel="noreferrer" href={s.url}>
                    {s.name} <ArrowUpRight />
                  </a>
                ))}
              </section>
            )}
            {view === 'People' && (
              <footer>Affiliations reflect the linked sources and may be historical.</footer>
            )}
            {person && (
              <PublicProfile
                p={person}
                key={person.id}
                index={index}
                open={open}
                go={go}
                close={() =>
                  history.state?.profile ? history.back() : navigate({ id: '' }, 'close')
                }
              />
            )}
          </>
        )}
      </main>
    </div>
  )
}

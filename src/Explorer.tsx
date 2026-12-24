import { YCBadge } from './YCBadge'
import { creditRole, displayRole } from './directory'
import { networkPage, networkType } from './networkPage'
import { NetworkList, RepeatFilter, RustLinks } from './NetworkList'
import { directoryLink as link, directoryParams, directoryView, views } from './routes'
import { normalizeDirectory, reviewedDirectory } from './reviewed-directory'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Boxes,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Link2,
  Medal,
  UserRound,
  X,
} from 'lucide-react'
import {
  creditDate,
  creditTitleUrl,
  dailyBuilders,
  searchDirectory,
  fold,
  groupKey,
  indexDirectory,
  matches,
  terms,
  type Directory,
  type PublicCredit,
  type PublicIndex,
  type PublicPerson,
} from './directory'
import { events, medals, olympiads, olympiadIntent, type OlympiadFilter } from './olympiads'
import { ProfilePicture, PhotoCredit } from './ProfilePicture'
import { CompanyLogo } from './CompanyLogo'
import { ProfileLinks } from './ProfileLinks'
import { eligible, readinessAssessment, rankPeople, scoreLabel } from './priority'
import { FounderEvidence } from './FounderEvidence'
import { evidenceFor, evidenceLabel, facets } from './founders'
import { BuilderSpotlight } from './BuilderSpotlight'
import { dateInLA } from './daily'
import { publicUpdate, withPublicWork, type PublicUpdate } from './public-work'
import { liveSocialLinks } from './social'
import { similarPeople } from './similar'
import { Home } from './Home'
import { SearchAlternatives, SearchMenu } from './SearchMenu'
import type { Scope } from './guidance'
import { sourcedTitle } from './types'
import { resolveQuery } from './resolve'
import { companyTopic, investorIntent } from './investor'
import { WaveMark } from './WaveMark'
import './explorer.css'

const sameRoleSource = (c: PublicCredit) =>
  c.kind === 'Organization' && c.roleProof?.url.replace(/\/$/, '') === c.url.replace(/\/$/, '')
function sourceRole(c: PublicCredit) {
  const proof = c.roleProof
  if (!proof) return
  const prior =
    sameRoleSource(c) &&
    c.role !== proof.title &&
    /^(earlier|past|former|previous|prior)\b/i.test(c.role)
      ? c.role
      : undefined
  return [sourcedTitle(c), prior, proof.year ? proof.year + ' source' : 'Undated source']
    .filter(Boolean)
    .join(' · ')
}
const sourceName = (url: string) => new URL(url).hostname.replace(/^www\./, '')
const count = (n: number) => n.toLocaleString('en-US')
const read = () => directoryParams(new URL(location.href))
const kindIcon = { Paper: FileText, Project: Boxes, Organization: Building2, Achievement: BookOpen }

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
  ranked,
  toggleRanked,
}: {
  intent: NonNullable<ReturnType<typeof olympiadIntent>>
  results: ReturnType<typeof searchDirectory>
  change: (q: string) => void
  ranked: boolean
  toggleRanked: () => void
}) {
  const { filter, rest } = intent
  const rankedCount = ranked ? 0 : results.rows.filter(({ p }) => eligible(p, 'ranked')).length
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
        <label className="ex-mobile-subject">
          <select
            aria-label="Competition subject"
            value={filter.event || ''}
            onChange={(e) => set({ event: events.find((code) => code === e.target.value) })}
          >
            <option value="">All subjects · {count(results.total)}</option>
            {events.map((code) => (
              <option key={code} value={code}>
                {olympiads[code][0]} · {count(results.counts.get(code) || 0)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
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
            Biology excludes 2009 and 2012. Medalists can appear in multiple subjects. Work field
            filters by later work.
          </p>
        </details>
      </div>
      <div className="ex-alumni">
        {ranked ? (
          <button onClick={toggleRanked}>
            <ArrowLeft /> Back to directory
          </button>
        ) : rankedCount ? (
          <button onClick={toggleRanked}>
            View {count(rankedCount)} reviewed <ArrowRight />
          </button>
        ) : (
          <span>No reviewed matches.</span>
        )}
      </div>
    </section>
  )
}

export function PublicProfile({
  guest = false,
  p,
  rising,
  match,
  index,
  close,
  go,
  open,
}: {
  guest?: boolean
  p: PublicPerson
  rising: boolean
  match?: PublicCredit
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
  const profileURL = location.origin + link(new URLSearchParams({ id: p.id }))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(profileURL)
      setCopied(true)
    } catch {
      setManual(true)
    }
  }
  // A result can point to a specific role among many historical credits.
  // Keep that citation first without changing the order in the shared index.
  const credits = p.credits.filter((c) => !c.result)
  const primary =
    p.activeFounder && p.readiness?.founding !== undefined
      ? p.credits[p.readiness.founding]
      : undefined
  const firstCredit = match || primary
  const matched = firstCredit ? credits.indexOf(firstCredit) : -1
  if (matched > 0) credits.unshift(...credits.splice(matched, 1))
  const similar = useMemo(() => similarPeople(index, p), [index, p])
  const related = new Set<string>()
  for (const c of p.credits) {
    const g = index.groups.get(groupKey(c))
    if (g && (g.kind === 'Project' || g.kind === 'Paper'))
      for (const id of g.ids) if (id !== p.id) related.add(id)
  }
  for (const match of similar) related.delete(match.p.id)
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
            <div className="profile-name">
              <h2 id="profile-title">{p.name}</h2>
              <ProfileLinks
                name={p.name}
                links={rising ? liveSocialLinks(p, dateInLA()) : p.socialLinks}
              />
            </div>
            <p>
              {[
                match?.org && match.org !== p.org
                  ? creditRole(match)
                  : displayRole(p, firstCredit || credits[0] || p.credits[0]),
                match?.org || p.org,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        {p.ycBatches?.length ? (
          <button type="button" className="yc-link" onClick={() => go({ group: 'yc' })}>
            <YCBadge batches={p.ycBatches} /> Y Combinator · {p.ycBatches.join(' · ')}{' '}
            <ArrowUpRight size={13} />
          </button>
        ) : null}
        {!guest && p.ycReview && (
          <section className="yc-private" aria-label="Private YC research">
            {p.ycReview.research ? (
              <>
                <strong>Private · #{p.ycReview.research.position} · {p.ycReview.research.status}</strong>
                <p>{p.ycReview.research.evidence}</p>
                <p>{p.ycReview.research.next}</p>
                <small>
                  {p.ycReview.date}
                  {p.ycReview.research.links.map((url, i) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer"> · Source {i + 1}</a>
                  ))}
                </small>
                <details>
                  <summary>Earlier research</summary>
                  <strong>Private · {p.ycReview.stage}</strong>
                  <p>{p.ycReview.history}</p>
                  <p>{p.ycReview.note}</p>
                  {p.ycReview.acquired && <small>Companies acquired · {p.ycReview.acquired}</small>}
                  {p.ycReview.ended && <small>Last recorded role end · {p.ycReview.ended}</small>}
                  <small>
                    {p.ycReview.active} active YC founder roles recorded · {p.ycReview.date}
                  </small>
                </details>
              </>
            ) : (
              <>
                <strong>Private · {p.ycReview.stage}</strong>
                <p>{p.ycReview.history}</p>
                <p>{p.ycReview.note}</p>
                {p.ycReview.acquired && <small>Companies acquired · {p.ycReview.acquired}</small>}
                {p.ycReview.ended && <small>Last recorded role end · {p.ycReview.ended}</small>}
                <small>
                  {p.ycReview.active} active YC founder roles recorded · {p.ycReview.date}
                </small>
              </>
            )}
          </section>
        )}
        <div className="ex-tags">
          {p.fields.map((f) => (
            <button key={f} onClick={() => go({ field: f })}>
              {index.sectors.get(f)}
            </button>
          ))}
          {p.tags
            .filter(
              (t, i, tags) =>
                !p.fields.some((f) => fold(index.sectors.get(f) || '') === fold(t)) &&
                tags.findIndex((other) => fold(t) === fold(other)) === i
            )
            .slice(0, 5)
            .map((t) => (
              <button key={t} onClick={() => go({ q: t })}>
                {t}
              </button>
            ))}
        </div>
        {!guest && (
          <FounderEvidence
            activeFounder={p.activeFounder}
            foundingSource={p.foundingSource}
            basis={p.basis}
            credits={p.credits}
            readiness={p.readiness}
            review={p.founder}
          />
        )}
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
        {credits.length > 0 && <h3>Work and evidence</h3>}
        {credits.map((c, i) => {
          const Icon = kindIcon[c.kind]
          const group = index.groups.get(groupKey(c))
          const href = creditTitleUrl(c)
          const host = sourceName(c.url)
          const proof = c.roleProof
          const linkedRole =
            proof && href && proof.url.replace(/\/$/, '') === href.replace(/\/$/, '')
          const detail = [c.org !== p.org ? c.org : '', c.specialty, creditRole(c), creditDate(c)]
            .filter(Boolean)
            .join(' · ')
          return (
            <div className="ex-source" key={i}>
              <Icon />
              <div>
                {href ? (
                  <a
                    className={linkedRole ? 'ex-role-source' : undefined}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {c.title} <ArrowUpRight />
                  </a>
                ) : (
                  <span>{c.title}</span>
                )}
                {!sameRoleSource(c) && (
                  <small>
                    {c.kind === 'Organization' ? (
                      <a className="ex-role-source" href={c.url} target="_blank" rel="noreferrer">
                        {detail} · Source on {host} <ArrowUpRight />
                      </a>
                    ) : (
                      [detail, host].filter(Boolean).join(' · ')
                    )}
                  </small>
                )}
                {linkedRole ? (
                  <small>{[sourceRole(c), c.org].filter(Boolean).join(' · ')}</small>
                ) : (
                  proof && (
                    <small>
                      <a
                        className="ex-role-source"
                        href={proof.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {[sourceRole(c), c.org, sourceName(proof.url)].filter(Boolean).join(' · ')}{' '}
                        <ArrowUpRight />
                      </a>
                    </small>
                  )
                )}
                {(group ||
                  (guest &&
                    /^https:\/\/github\.com\/[^/]+\/[^/]+\/commits\?author=/.test(c.url))) && (
                  <button onClick={() => go({ group: group?.id || groupKey(c) })}>
                    {group
                      ? 'Explore ' + count(group.ids.length) + ' people'
                      : 'Explore ' + c.title + ' contributors'}{' '}
                    <ArrowRight />
                  </button>
                )}
              </div>
            </div>
          )
        })}
        {!!p.teams.length && (
          <>
            <h3>Companies</h3>
            <div className="ex-tags">
              {p.teams.map((t) => (
                <button key={t} onClick={() => go({ team: t })}>
                  {t} <ChevronRight />
                </button>
              ))}
            </div>
          </>
        )}
        {similar.length > 0 && (
          <>
            <h3>Similar people</h3>
            <div className="ex-similar">
              {similar.map(({ p: other, reason }) => (
                <button key={other.id} onClick={() => open(other.id)}>
                  <ProfilePicture src={other.photo?.path} />
                  <span>
                    {other.name}
                    <small title={reason}>{reason}</small>
                  </span>
                  <ChevronRight aria-hidden />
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
        <PhotoCredit photo={p.photo} />
      </div>
    </dialog>
  )
}

export function Explorer() {
  const [params, set] = useState(read)
  const [directory, loaded] = useState<Directory>()
  const [failure, fail] = useState(false)
  const [cap, limit] = useState(35)
  const page = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const index = useMemo(() => directory && indexDirectory(directory), [directory])
  const view = directoryView(params)
  const q = params.get('q') || '',
    field = params.get('field') || ''
  const team = index?.companies.get(params.get('team') || '')
  const competition = view === 'People' ? olympiadIntent(fold(q)) : undefined
  const canRank = view === 'People'
  const sort = params.get('sort')
  const order = canRank && (sort === 'meet' || sort === 'ranked') ? sort : undefined
  const readiness = canRank ? facets.find((k) => k === params.get('readiness')) : undefined
  const group = index?.groups.get(params.get('group') || '')
  const person = index?.byId.get(params.get('id') || '')
  useEffect(() => {
    const controller = new AbortController()
    const options = {
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
    } as const
    let base: Directory | undefined
    let latest: PublicUpdate | undefined
    // A delayed or unavailable feed must never block the static directory.
    async function refresh() {
      try {
        const response = await fetch('/api/v1/public-work', options)
        if (!response.ok) return
        const update = publicUpdate(await response.json(), dateInLA())
        if (
          controller.signal.aborted ||
          (!update.works.length && !update.checks?.length) ||
          (latest && latest.asOf >= update.asOf)
        )
          return
        latest = update
        if (base) loaded(withPublicWork(base, update))
      } catch {
        // Keep the last successful edition, including on static-only hosts.
      }
    }
    void refresh()
    const timer = setInterval(refresh, 3600000)
    async function edition() {
      const r = await fetch('/api/v1/directory', options)
      if (r.status === 401 && !controller.signal.aborted)
        window.dispatchEvent(new Event('bto:expired'))
      if (!r.ok) throw Error()
      const data = normalizeDirectory(await r.json())
      if (r.headers.get('X-Catalog-Version') !== 'packaged') return data
      // A failed supplementary review must not take the base edition offline.
      try {
        const reviews = await fetch('/api/v1/owner-reviews', options)
        if (reviews.status === 401 && !controller.signal.aborted) {
          window.dispatchEvent(new Event('bto:expired'))
          throw Error('Session expired')
        }
        if (reviews.ok) return reviewedDirectory(data, await reviews.json())
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.message === 'Session expired')
        )
          throw err
      }
      return data
    }
    edition()
      .then((data: Directory) => {
        base = data
        if (!controller.signal.aborted) loaded(latest ? withPublicWork(data, latest) : data)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    const onBack = () => {
      const restored = read()
      if (location.hash.startsWith('#explore'))
        history.replaceState(history.state, '', link(restored))
      set(restored)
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
      clearInterval(timer)
      removeEventListener('popstate', onBack)
      removeEventListener('hashchange', onBack)
      removeEventListener('keydown', focus)
    }
  }, [])
  function navigate(
    values: Record<string, string>,
    mode: 'page' | 'filter' | 'person' | 'close' | 'toggle' = 'page'
  ) {
    const next = mode === 'page' ? new URLSearchParams() : new URLSearchParams(params)
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if ('q' in values && values.q !== q) {
      next.delete('literal')
      next.delete('page')
    }
    if (!next.size && mode !== 'page') next.set('view', view)
    if (mode === 'filter' || mode === 'close') history.replaceState(null, '', link(next))
    else history.pushState({ profile: mode === 'person' }, '', link(next))
    if (mode === 'page' || mode === 'filter') {
      limit(35)
      if (!('q' in values && document.activeElement === input.current)) page.current?.scrollTo(0, 0)
    }
    set(next)
  }
  const open = (id: string) => navigate(view === 'Home' ? { view, id } : { id }, 'person')
  const go = (values: Record<string, string>) => navigate(values)
  const literal = params.get('literal') === '1'
  const repeat = !!group && params.get('repeat') === '1'
  const scope = useMemo<Scope>(
    () => ({ field, team: team?.name, group: group?.id, readiness, order, repeat }),
    [field, team, group, readiness, order, repeat]
  )
  const chooseSearch = (values: Record<string, string>) =>
    navigate(values, values.id ? 'person' : 'filter')
  const results = useMemo(
    () =>
      view === 'People' && index
        ? searchDirectory(index, q, field, team?.name, group?.id, readiness, order, literal, repeat)
        : undefined,
    [index, q, field, team, group, view, readiness, order, literal, repeat]
  )
  const resolved =
    results?.resolved ?? (view === 'Companies' && index && !literal ? resolveQuery(index, q) : q)
  const words = useMemo(() => terms(resolved), [resolved])
  const queryIntent = useMemo(
    () =>
      index &&
      !competition &&
      !(fold(resolved).includes(' ') && index.exactNames.has(fold(resolved))) &&
      investorIntent(resolved || team?.name || '', index.firms, team?.name),
    [index, competition, resolved, team]
  )
  const date = dateInLA()
  const reviewed = useMemo(() => index && dailyBuilders(index, date), [index, date])
  const ranking = useMemo(
    () => (order && results ? rankPeople(results.rows, date) : undefined),
    [order, results, date]
  )
  const rows = useMemo(() => {
    if (ranking) return ranking.rows
    const hits = results?.rows || []
    if (!reviewed?.today || q || field || team || group || readiness) return hits
    const first = reviewed.rows.slice(0, reviewed.today)
    const seen = new Set(first.map((r) => r.p.id))
    return first.concat(hits.filter((r) => !seen.has(r.p.id)))
  }, [results, reviewed, q, field, team, group, readiness, ranking])
  const showScore = view === 'People' && (!competition || !!order)
  const companies =
    (view === 'Companies' &&
      directory?.companies.filter(
        (c) =>
          (!field || c.sector === field) &&
          (companyTopic(resolved, c) ??
            matches(
              fold([c.name, c.focus, ...c.aliases, index?.sectors.get(c.sector)].join(' ')),
              words,
              true
            ))
      )) ||
    []
  const sources =
    (view === 'Networks' &&
      ['all', 'communities'].includes(networkType(params)) &&
      params.get('repeat') !== '1' &&
      directory?.sources.filter((s) => matches(fold(s.name), words, true))) ||
    []
  const size = view === 'People' ? rows.length : companies.length
  const title =
    team?.name || group?.name || (order === 'meet' ? 'Meet first' : order ? 'All reviewed' : view)
  const filtered = !!(q || field || repeat || readiness)
  const samples =
    view === 'People'
      ? ['Reinforcement learning', 'Robotics', 'AI coding agents', 'Olympiad', 'Jmail']
      : view === 'Companies'
        ? ['Anthropic', 'Cursor', 'SpaceX', 'Figure']
        : ['Jmail', 'Macrogrants', 'Paradigm', 'Composer']
  const status = (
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
  )
  const content =
    view === 'Home' ? (
      <Home index={index} go={go} input={input} status={failure ? status : null}>
        {directory && reviewed && reviewed.today > 0 && (
          <BuilderSpotlight
            people={directory.people}
            meet={() => go({ view: 'People', sort: 'meet' })}
            key={date}
            reviewed={reviewed}
            date={date}
            mode={params.get('sort')}
            change={(sort) => navigate({ view: 'Home', sort, list: '' }, 'toggle')}
            open={(id) =>
              navigate({ view: 'Home', sort: sort === 'daily' ? 'daily' : 'rising', id }, 'person')
            }
          />
        )}
      </Home>
    ) : (
      <main className="ex-width">
        <div className="ex-intro">
          {!group && !team && <Tide />}
          {(team || group) && (
            <div className="ex-crumbs">
              <button
                className="ex-back"
                onClick={() =>
                  go(
                    team
                      ? { view: 'Companies' }
                      : {
                          view: 'Networks',
                          type: params.get('type') || '',
                          repeat: repeat ? '1' : '',
                          page: params.get('fromPage') || '',
                          q: params.get('fromQuery') || '',
                        }
                  )
                }
              >
                <ArrowLeft /> All {team ? 'companies' : 'networks'}
              </button>
              {group && (
                <a href={group.url} target="_blank" rel="noreferrer">
                  {group.kind === 'X list' ? 'X list · Participation unconfirmed' : 'Source'}
                  <ArrowUpRight />
                </a>
              )}
            </div>
          )}
          <h1>{title}</h1>
          {group && <RustLinks name={group.name} go={go} repeat={repeat} />}
        </div>
        {canRank && (
          <div className="ex-order">
            <div className="fp-tabs" role="group" aria-label="People order">
              {(
                [
                  ['', 'Directory'],
                  ['meet', team ? 'Future founders' : 'Meet first'],
                  ['ranked', 'All reviewed'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  aria-pressed={(order || '') === k}
                  onClick={() => navigate({ sort: k }, 'filter')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <SearchMenu
          key={view}
          view={view}
          input={input}
          index={index}
          value={q}
          change={(q) => navigate({ q }, 'filter')}
          go={chooseSearch}
          scope={scope}
        >
          {view !== 'Networks' && (
            <label className={'ex-select' + (field ? ' selected' : '')}>
              <select
                value={field}
                aria-label="Field"
                onChange={(e) => navigate({ field: e.target.value }, 'filter')}
              >
                <option value="">{competition ? 'Work field' : 'All fields'}</option>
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
        </SearchMenu>
        {group && (
          <div className="network-types">
            <RepeatFilter
              active={repeat}
              toggle={() => navigate({ repeat: repeat ? '' : '1' }, 'filter')}
            />
          </div>
        )}
        {view === 'Networks' ? (
          <>
            <NetworkList params={params} result={index && networkPage(index, params)} go={go} />
            {!index && status}
            {!!sources.length && (
              <section className="ex-directories">
                <h2>Program directories</h2>
                {sources.map((s) => (
                  <a key={s.url} target="_blank" rel="noreferrer" href={s.url}>
                    {s.name} <ArrowUpRight />
                  </a>
                ))}
              </section>
            )}
          </>
        ) : (
          <>
            <div className={'ex-filters' + (competition ? ' ex-has-events' : '')}>
              {competition && (
                <span className="ex-coverage">International medalists · 2008–2018</span>
              )}
              {canRank && (
                <label className={'ex-readiness' + (readiness ? ' selected' : '')}>
                  <span>{readiness ? evidenceLabel[readiness] : 'Evidence'}</span>
                  <ChevronDown />
                  <select
                    aria-label="Evidence"
                    value={readiness || ''}
                    onChange={(e) => navigate({ readiness: e.target.value }, 'filter')}
                  >
                    <option value="">All evidence</option>
                    {facets.map((key) => (
                      <option key={key} value={key}>
                        {evidenceLabel[key]} · {count(results?.evidenceCounts.get(key) || 0)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {filtered ? (
                <button
                  className="ex-clear"
                  onClick={() =>
                    group
                      ? navigate({ q: '', field: '', repeat: '', readiness: '' }, 'filter')
                      : go({ view, sort: order || '', team: team?.name || '' })
                  }
                >
                  Clear filters <X />
                </button>
              ) : (
                !order &&
                !team &&
                samples.map((s) => (
                  <button key={s} onClick={() => navigate({ q: s }, 'filter')}>
                    {s}
                  </button>
                ))
              )}
            </div>
            {resolved !== q && (
              <div role="status" className="ex-correction">
                <span>
                  Showing results for <b>{resolved}</b>
                </span>
                <button onClick={() => navigate({ literal: '1' }, 'filter')}>
                  Search instead for “{q}”
                </button>
              </div>
            )}
            {(results || view === 'Companies') && literal && q && (
              <div className="ex-correction">
                <span>Searching as typed</span>
                <button onClick={() => navigate({ literal: '' }, 'filter')}>
                  Allow spelling corrections
                </button>
              </div>
            )}
            {view === 'People' &&
              queryIntent &&
              queryIntent.role &&
              rows.some(({ work }) => work.roleProof) && (
                <p className="ex-source-note">
                  {queryIntent.role === 'engineer'
                    ? 'Includes cited engineering work and titles. '
                    : ''}
                  Source dates don’t confirm current employment.
                </p>
              )}
            {competition && results && (
              <CompetitionFilters
                intent={competition}
                results={results}
                change={(q) => navigate({ q }, 'filter')}
                ranked={!!order}
                toggleRanked={() => navigate({ sort: order ? '' : 'ranked' }, 'filter')}
              />
            )}
            {!index ? (
              status
            ) : (
              <>
                <div className={'ex-section' + (showScore ? ' ex-evidence-grid' : '')}>
                {team?.name === 'Ithaca' && <small>Contributions alone do not establish employment.</small>}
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
                      <span>
                        {competition
                          ? order
                            ? 'Later work'
                            : 'Olympiad medals'
                          : order
                            ? queryIntent
                              ? 'Matching work'
                              : 'Why meet'
                            : 'Selected work & sources'}
                      </span>
                      {showScore && <span>Founder readiness</span>}
                    </>
                  )}
                </div>
                {!size &&
                  (group && repeat ? (
                    <div className="ex-empty">
                      <p>No repeat contributors match these filters.</p>
                      <button
                        onClick={() =>
                          navigate(
                            { q: '', repeat: '', field: '', readiness: '', sort: '' },
                            'filter'
                          )
                        }
                      >
                        Show everyone in this network
                      </button>
                    </div>
                  ) : view === 'People' && q.trim() && !competition ? (
                    <SearchAlternatives
                      index={index}
                      q={resolved}
                      scope={scope}
                      go={chooseSearch}
                    />
                  ) : (
                    <div className="ex-empty">
                      {team && order ? (
                        <>
                          <p>
                            No {order === 'meet' ? 'future founders' : 'reviewed profiles'} match
                            these filters.
                          </p>
                          <button onClick={() => go({ team: team.name })}>
                            See everyone at {team.name}
                          </button>
                        </>
                      ) : competition && order ? (
                        <p>No ranked alumni match these filters.</p>
                      ) : (
                        <>
                          <p>No matches in this view.</p>
                          <button onClick={() => go({ view })}>See all {view.toLowerCase()}</button>
                        </>
                      )}
                    </div>
                  ))}
                {view === 'People' && (
                  <div className="ex-rows">
                    {rows.slice(0, cap).map(({ p, work: defaultWork, awards }) => {
                      const place = rows.length > 1 ? ranking?.places.get(p.id) : undefined
                      const score = showScore ? readinessAssessment(p, date) : undefined
                      const facet = readiness || evidenceFor(p)[0]
                      const i =
                        facet === 'range' || facet === 'unknown' ? undefined : p.readiness?.[facet]
                      const work =
                        !competition && !queryIntent && i !== undefined ? p.credits[i] : defaultWork
                      const matched =
                        (!!queryIntent ||
                          !!work.specialty ||
                          (!!group && group.id !== 'yc' && work.kind === 'Project')) &&
                        !competition
                      const affiliation = matched
                        ? work.kind === 'Organization'
                          ? work.title
                          : work.org
                        : p.org
                      const proof = matched ? work.roleProof : undefined
                      const attribution = matched
                        ? sourceRole(work) ||
                          [work.specialty, creditRole(work), work.year].filter(Boolean).join(' · ')
                        : displayRole(p, work)
                      const award = work.result
                      const Icon = award ? Medal : kindIcon[work.kind]
                      const first =
                        award &&
                        awards.filter(
                          (c) =>
                            c.result.event === award.event &&
                            c.result.medal === award.medal &&
                            c.result.team === award.team
                        )
                      const years = first?.map((c) => c.year).join(', ')
                      const extra = first ? awards.length - first.length : 0
                      const more = extra > 0 ? ' · +' + extra + ' more' : ''
                      return (
                        <button
                          key={p.id}
                          className={'ex-person' + (showScore ? ' ex-evidence-grid' : '')}
                          onClick={() => open(p.id)}
                        >
                          <span className="ex-name">
                            {place && (
                              <span className="ex-place">
                                #{place.rank}
                                {place.tied && <small>Tied</small>}
                              </span>
                            )}
                            <ProfilePicture src={p.photo?.path} />
                            <span>
                              {p.name}
                              {p.ycBatches?.length ? <YCBadge batches={p.ycBatches} /> : null}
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
                          <span
                            className={competition && order ? 'ex-org ex-delegation' : 'ex-org'}
                          >
                            {competition
                              ? award?.team
                              : affiliation || (award ? 'Team · ' + award.team : '—')}
                            {competition && order && award && (
                              <small>
                                {award.event} {years} · {award.medal}
                                {more}
                              </small>
                            )}
                            {!competition && (
                              <small className={matched ? 'ex-attribution' : undefined}>
                                {attribution}
                              </small>
                            )}
                            {proof && !sameRoleSource(work) && (
                              <small className="ex-attribution">{sourceName(proof.url)}</small>
                            )}
                          </span>
                          {order && !matched ? (
                            <span className="ex-why">{p.basis?.summary}</span>
                          ) : (
                            <span className={matched ? 'ex-work ex-match' : 'ex-work'}>
                              <Icon data-medal={award?.medal} />
                              <span>
                                {award ? (
                                  <>
                                    {olympiads[award.event][0]} · {award.event}
                                    <small>
                                      {award.medal} · {years}
                                      {more}
                                    </small>
                                  </>
                                ) : work.kind === 'Organization' ? (
                                  matched ? (
                                    'Source on ' + sourceName(work.url)
                                  ) : (
                                    [work.role, work.title].join(' · ')
                                  )
                                ) : proof ? (
                                  <>
                                    {work.title}
                                    <small>
                                      {[work.specialty, work.role, creditDate(work)]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </small>
                                  </>
                                ) : (
                                  work.title
                                )}
                              </span>
                            </span>
                          )}
                          {typeof score === 'string' && (
                            <span className="ex-evidence-label ex-unscored">
                              {score === 'N/A' ? (
                                <span className="ex-founder">
                                  {p.activeFounder ? 'Active founder' : 'Founder'}
                                </span>
                              ) : (
                                'Not scored'
                              )}
                            </span>
                          )}
                          {typeof score === 'object' && (
                            <span className="ex-evidence-label">
                              <strong>{scoreLabel(score)}</strong> / 4
                            </span>
                          )}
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
                          <CompanyLogo name={c.name} />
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
                {view !== 'Companies' && size > cap && (
                  <button className="outline ex-more" onClick={() => limit(cap + 35)}>
                    Show more <ChevronDown />
                  </button>
                )}
              </>
            )}
          </>
        )}
      </main>
    )
  return (
    <div className="ex-page" ref={page}>
      <header className="ex-head">
        <div className="ex-width">
          <button className="brand ex-brand" onClick={() => go({})} aria-label="p99.fyi home">
            <WaveMark />
          </button>
          <nav aria-label="Browse">
            {views.map((v) => (
              <a
                key={v}
                href={link(new URLSearchParams({ view: v }))}
                aria-current={v === view ? 'page' : undefined}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey ||
                    event.button !== 0
                  )
                    return
                  event.preventDefault()
                  go({ view: v })
                }}
              >
                {v}
              </a>
            ))}
          </nav>
          <a className="ex-login" href="/workspace">
            <UserRound /> Workspace
          </a>
        </div>
      </header>
      {content}
      {index && person && (
        <PublicProfile
          p={person}
          rising={view === 'Home' && sort === 'rising'}
          match={
            queryIntent || group || q ? rows.find(({ p }) => p.id === person.id)?.work : undefined
          }
          key={person.id}
          index={index}
          open={open}
          go={go}
          close={() => (history.state?.profile ? history.back() : navigate({ id: '' }, 'close'))}
        />
      )}
    </div>
  )
}

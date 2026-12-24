import { YCBadge } from './YCBadge'
import { NetworkList, RepeatFilter, RustLinks } from './NetworkList'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, FileText } from 'lucide-react'
import { directoryParams, directoryView, directoryLink, views } from './routes'
import { indexDirectory, type PublicPerson } from './directory'
import { Home } from './Home'
import { WaveMark } from './WaveMark'
import { PublicProfile } from './Explorer'
import { SearchMenu } from './SearchMenu'
import { CompanyLogo } from './CompanyLogo'
import { ProfilePicture } from './ProfilePicture'
import { count } from './shared'
import type { GuestResults } from '../server/guest-search'

const read = () => directoryParams(new URL(location.href))
async function browse(key: string, signal: AbortSignal): Promise<GuestResults> {
  const r = await fetch('/api/v1/browse?' + key, { signal, credentials: 'omit', cache: 'no-store' })
  if (!r.ok) throw Error()
  return r.json()
}

export function GuestExplorer() {
  const [params, set] = useState(read)
  const view = directoryView(params)
  const q = params.get('q') || '',
    field = params.get('field') || '',
    team = params.get('team') || '',
    group = params.get('group') || '',
    id = params.get('id') || ''
  const [data, load] = useState<GuestResults>()
  const [error, fail] = useState(false)
  const [busy, pending] = useState(true)
  const [offset, more] = useState(0)
  const [profile, select] = useState<PublicPerson | null>()
  const page = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const type = params.get('type') || ''
  const repeat = (group || view === 'Networks') && params.get('repeat') === '1' ? '1' : ''
  const networkState = {
    type,
    repeat,
    fromPage: params.get('fromPage') || '',
    fromQuery: params.get('fromQuery') || '',
  }
  const key =
    view === 'Networks'
      ? new URLSearchParams({ view, q, type, repeat, page: params.get('page') || '1' }).toString()
      : new URLSearchParams({ view, q, field, team, group, repeat }).toString()
  function go(v: Record<string, string>, replace = false) {
    const next = new URLSearchParams(Object.entries(v).filter(([, value]) => !!value))
    if (replace) history.replaceState(null, '', directoryLink(next))
    else history.pushState({ profile: !!v.id }, '', directoryLink(next))
    if (!v.id && !replace) page.current?.scrollTo(0, 0)
    set(read())
  }
  const filter = (v: Record<string, string>) =>
    go({ view, q, field, team, group, ...networkState, ...v }, true)
  const open = (id: string) => go({ view, q, field, team, group, ...networkState, id })
  useEffect(() => {
    const back = () => set(read())
    const focus = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !document.querySelector('dialog[open]') &&
        document.activeElement !== input.current
      ) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    addEventListener('popstate', back)
    addEventListener('keydown', focus)
    return () => {
      removeEventListener('popstate', back)
      removeEventListener('keydown', focus)
    }
  }, [])
  useEffect(() => {
    load(undefined)
    more(0)
  }, [key])
  useEffect(() => {
    const ctl = new AbortController()
    pending(true)
    fail(false)
    const timer = setTimeout(
      () => {
        browse(key + '&offset=' + offset, ctl.signal)
          .then((result) => {
            if (ctl.signal.aborted) return
            load((old) =>
              !old || !offset
                ? result
                : {
                    ...result,
                    people: result.people ? [...(old.people || []), ...result.people] : undefined,
                  }
            )
            pending(false)
          })
          .catch(() => {
            if (!ctl.signal.aborted) {
              fail(true)
              pending(false)
            }
          })
      },
      q && !offset ? 175 : 0
    )
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [key, offset, q])
  useEffect(() => {
    select(undefined)
    if (!id) return
    const ctl = new AbortController()
    browse(new URLSearchParams({ view: 'Profile', id }).toString(), ctl.signal)
      .then((r) => {
        if (!ctl.signal.aborted) select(r.profile || null)
      })
      .catch(() => {
        if (!ctl.signal.aborted) select(null)
      })
    return () => ctl.abort()
  }, [id])
  const index = useMemo(() => {
    if (!data?.sectors) return
    const ix = indexDirectory({
      people: profile ? [profile] : [],
      companies: [],
      sources: [],
      sectors: data.sectors,
    })
    ix.fieldCounts = new Map(Object.entries(data.counts || {}))
    return ix
  }, [data, profile])
  const total = data?.total || 0
  const shown = data?.people?.length || data?.companies?.length || 0
  const status = error ? (
    <p className="ex-empty">
      Couldn’t load results. <button onClick={() => location.reload()}>Retry</button>
    </p>
  ) : busy ? (
    <p role="status">Loading…</p>
  ) : null
  const rows = (
    <div className="ex-rows">
      {data?.people?.map((p) => (
        <button className="ex-person" key={p.id} onClick={() => open(p.id)}>
          <span className="ex-name">
            <ProfilePicture src={p.photo?.path} />
            <span>
              {p.name}
              {p.ycBatches?.length ? <YCBadge batches={p.ycBatches} /> : null}
              <small>
                {p.fields
                  .map((f) => index?.sectors.get(f))
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(' · ')}
              </small>
            </span>
          </span>
          <span className="ex-org">
            {p.org || p.work.org || '—'}
            <small>{p.role}</small>
          </span>
          <span className="ex-work">
            <FileText />
            <span>
              {p.role === p.work.role ? p.work.title : [p.work.role, p.work.title].join(' · ')}
            </span>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
  return (
    <div className="ex-page" ref={page}>
      <header className="ex-head">
        <div className="ex-width">
          <button
            className="brand ex-brand"
            onClick={() => go({ view: 'Home' })}
            aria-label="p99.fyi home"
          >
            <WaveMark />
          </button>
          <nav aria-label="Browse">
            {views.map((v) => (
              <a
                key={v}
                href={directoryLink(new URLSearchParams({ view: v }))}
                aria-current={v === view ? 'page' : undefined}
              >
                {v}
              </a>
            ))}
          </nav>
        </div>
      </header>
      {view === 'Home' ? (
        <Home remote index={index} go={go} input={input} status={error ? status : null}>
          {data?.people && (
            <section className="ex-width home-section">
              <div className="ex-section">
                <h2>Explore people</h2>
                <span>Affiliation</span>
                <span>Selected work</span>
              </div>
              {rows}
              <button className="outline ex-more" onClick={() => go({ view: 'People' })}>
                Explore all {count(total)} people <ArrowRight />
              </button>
            </section>
          )}
        </Home>
      ) : (
        <main className="ex-width">
          <div className="ex-intro">
            {(team || group) && (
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
                <ArrowLeft />
                All {team ? 'companies' : 'networks'}
              </button>
            )}
            <h1>{team || data?.group || view}</h1>
            {data?.group && <RustLinks name={data.group} go={go} repeat={!!repeat} />}
            <p>
              {team === 'Ithaca'
                ? 'Project contributors and public affiliations. Contributions alone do not establish employment.'
                : group === 'yc'
                  ? 'Explore founders across Y Combinator batches.'
                  : group
                    ? 'People credited on this work or listed in this community.'
                    : team
                      ? 'Current and past roles, collaborators and work credits.'
                      : view === 'People'
                        ? 'Search for future founders by name, role, company, or what they’ve built.'
                        : view === 'Companies'
                          ? 'Explore the teams and alumni behind each company.'
                          : 'Explore communities, research teams and the people building products together.'}
            </p>
          </div>
          <SearchMenu
            remote
            key={view}
            view={view}
            input={input}
            value={q}
            change={(q) => filter({ q })}
            go={(v) => (v.id ? open(v.id) : go(v))}
            scope={{ field, team, group, repeat: !!repeat }}
          >
            {view !== 'Networks' && (
              <label className="ex-select">
                <select
                  aria-label="Field"
                  value={field}
                  onChange={(e) => filter({ field: e.target.value })}
                >
                  <option value="">All fields</option>
                  {data?.sectors?.map((s) => (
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
                active={!!repeat}
                toggle={() => filter({ repeat: repeat ? '' : '1' })}
              />
              <span className="network-hint">2+ distinct works across the directory</span>
            </div>
          )}
          {view === 'Networks' ? (
            <>
              <NetworkList params={params} result={data?.networkPage} go={go} />
              {status}
            </>
          ) : (
            <>
              <div className="ex-filters">
                {(field || q) && (
                  <button className="outline" onClick={() => filter({ q: '', field: '' })}>
                    Clear filters
                  </button>
                )}
              </div>
              {data && (
                <div className="ex-section">
                  <h2 aria-live="polite">
                    {count(total)}{' '}
                    {total === 1
                      ? view === 'People'
                        ? 'person'
                        : view === 'Companies'
                          ? 'company'
                          : 'network'
                      : view.toLowerCase()}
                  </h2>
                  {view === 'People' && (
                    <>
                      <span>Affiliation</span>
                      <span>Selected work &amp; sources</span>
                    </>
                  )}
                </div>
              )}
              {rows}
              {data?.companies && (
                <div className="ex-companies">
                  {data.companies.map((c) => (
                    <button key={c.name} onClick={() => go({ team: c.name })}>
                      <span>
                        <CompanyLogo name={c.name} />
                        <b>{c.name}</b>
                      </span>
                      <small>{c.focus}</small>
                      <span>
                        {count(c.count)} people <ArrowRight />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {status ||
                (!total ? (
                  group && repeat ? (
                    <div className="ex-empty">
                      <p>No repeat contributors match these filters.</p>
                      <button onClick={() => filter({ repeat: '', q: '', field: '' })}>
                        Show everyone in this network
                      </button>
                    </div>
                  ) : (
                    <p className="ex-empty">No matches in this view.</p>
                  )
                ) : (
                  shown < total && (
                    <button className="outline ex-more" onClick={() => more(shown)}>
                      Show more <ChevronDown />
                    </button>
                  )
                ))}
            </>
          )}
        </main>
      )}
      {id && profile === null && (
        <p role="status" className="ex-empty">
          This profile isn’t available.
        </p>
      )}
      {id && profile?.id === id && index && (
        <PublicProfile
          guest
          key={id}
          p={profile}
          match={profile.credits.find(
            (c) => c.url === data?.people?.find((row) => row.id === id)?.work.url
          )}
          rising={false}
          index={index}
          open={open}
          go={go}
          close={() => (history.state?.profile ? history.back() : filter({ id: '' }))}
        />
      )}
    </div>
  )
}

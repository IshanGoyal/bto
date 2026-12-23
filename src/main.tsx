import { WaveMark } from './WaveMark'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, useRef, lazy, Suspense } from 'react'
import {
  Atom,
  Bookmark,
  BookmarkPlus,
  Bot,
  Boxes,
  Braces,
  BrainCircuit,
  Building2,
  ChevronRight,
  Compass,
  Cpu,
  Database,
  Factory,
  FlaskConical,
  Gamepad2,
  Globe,
  GraduationCap,
  HandCoins,
  HeartPulse,
  Landmark,
  Layers,
  Leaf,
  Menu,
  Newspaper,
  Radio,
  Satellite,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Table2,
  Tractor,
  Truck,
  Users,
  Waypoints,
  Workflow,
  X,
  Zap,
  ArrowUpRight,
  ArrowLeft,
  ChartColumn,
} from 'lucide-react'
import { api, initial as defaults, interpret, count, Avatar, Modal, when } from './shared'
import type { Hit, Filters, Profile, Stats, Saved, Row, ViewMode } from './types'
import Depth from './Depth'
import { Networks, networkTab, type NetworkTab } from './Networks'
import { Companies } from './Companies'
import Index from './Index'
import { Voice } from './Voice'
import { Coverage, Library, Whispers, Dossier } from './Panels'
import './style.css'
import { Access, Alerts, session, SignOut } from './Access'
import { Brief } from './Brief'
import { dateInLA, inLibrary } from './daily'
import './mobile.css'
import './private-completions.css'
const initial: Filters = { ...defaults, literal: false }
const Atlas = lazy(() => import('./Atlas'))
const icons = [
  BrainCircuit,
  Bot,
  Satellite,
  Cpu,
  FlaskConical,
  HeartPulse,
  Zap,
  Leaf,
  Factory,
  Braces,
  Database,
  ShieldCheck,
  HandCoins,
  Boxes,
  Building2,
  Users,
  Globe,
  Newspaper,
  Gamepad2,
  ShoppingBag,
  Tractor,
  Truck,
  Layers,
  GraduationCap,
  Landmark,
  Atom,
]
const modes = { Depth: Workflow, Atlas: Waypoints, Index: Table2 }
const nav = {
  Brief: Newspaper,
  People: Users,
  Explore: Compass,
  Companies: Building2,
  Saved: Bookmark,
  Whispers: Radio,
  Coverage: ChartColumn,
}
type Page = keyof typeof nav
type Layer = { filters: Filters; origin?: { page: Page; hash: string } }
const examples = [
  'People who worked on Jmail',
  'Macrogrants',
  'ArfurGrok',
  'Rust engineers working on distributed systems',
  'Who worked alongside Chelsea Finn?',
  'Physical Intelligence',
  'Competitive programming',
  'AI agents and evaluation',
]
type SearchOption = { q: string; count?: number }
const starters: SearchOption[] = examples.map((q) => ({ q }))
function OptionText({ q, count: total }: SearchOption) {
  return (
    <>
      <span>{q}</span>
      {total !== undefined ? (
        <small>
          {count(total)} {total === 1 ? 'person' : 'people'}
        </small>
      ) : (
        <ArrowUpRight />
      )}
    </>
  )
}
const empty: Saved = { marks: {}, leads: [], views: {} }
const blank: Hit = { rows: [], total: 0, terms: [], ms: 0, semantic: false }
function readHash() {
  try {
    const s = JSON.parse(decodeURIComponent(location.hash.slice(1)))
    if (!s || typeof s !== 'object' || Array.isArray(s)) return initial
    const safe = Object.fromEntries(
      Object.entries(s).filter(
        ([k, v]) =>
          Object.hasOwn(initial, k) &&
          (k === 'cols'
            ? Array.isArray(v) && v.every((c) => typeof c === 'string')
            : typeof initial[k as keyof Filters] === typeof v)
      )
    )
    if (!safe.mode || Object.hasOwn(modes, String(safe.mode))) return { ...initial, ...safe }
  } catch {}
  return initial
}
function companyFromHash() {
  if (!location.hash.startsWith('#companies/')) return null
  try {
    return decodeURIComponent(location.hash.slice(11))
  } catch {
    return ''
  }
}
function activePage(): Page {
  if (!location.hash || location.hash === '#brief' || location.hash === '#brief/formation')
    return 'Brief'
  if (location.hash === '#saved') return 'Saved'
  if (location.hash === '#coverage') return 'Coverage'
  if (location.hash.startsWith('#people')) return 'People'
  if (companyFromHash() !== null) return 'Companies'
  if (location.hash.startsWith('#whispers')) return 'Whispers'
  return 'Explore'
}
function App() {
  const [day, setDay] = useState(() => dateInLA())
  const [group, groupBy] = useState<NetworkTab>(networkTab)
  const [departures, departuresOnly] = useState(location.hash === '#whispers/departures')
  const [arf, arfOnly] = useState(location.hash === '#whispers/arfurgrok')
  const [stats, statsSet] = useState<Stats>(),
    [f, update] = useState<Filters>(readHash),
    [page, setPage] = useState<Page>(activePage),
    [company, setCompany] = useState(companyFromHash() || '')
  const [saved, save] = useState<Saved>(empty),
    [library, fill] = useState<Row[]>([])
  const [hit, result] = useState<Hit>(blank),
    [committed, commit] = useState('')
  const [profile, display] = useState<Profile>(),
    [stack, inspect] = useState<string[]>([]),
    [person, show] = useState<Profile>()
  const [dialog, popup] = useState(''),
    [compare, choose] = useState<string[]>([]),
    [pair, setPair] = useState<Profile[]>([])
  const [typed, edit] = useState(f.q),
    [predict, prompt] = useState(false),
    [activeOption, highlight] = useState(-1),
    [writing, write] = useState(false)
  const [savedTab, setSavedTab] = useState('All saved')
  const [trail, travel] = useState<Layer[]>([]),
    [sidebar, toggle] = useState(false),
    [filter, filterBy] = useState(''),
    [findSector, finding] = useState(false)
  const [toast, say] = useState(''),
    [error, err] = useState(''),
    [refresh, setRefresh] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null),
    loading = useRef(false),
    timer = useRef<number>(0)
  const notify = (s: string) => {
    say(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 3200)
  }
  function set(v: Partial<Filters>, replace = false) {
    const next = { ...f, ...v }
    update(next)
    if (v.q !== undefined && (!replace || typed.trim() !== v.q)) edit(v.q)
    const serialized = Object.fromEntries(
      Object.entries(next).filter(
        ([k, val]) => JSON.stringify(initial[k as keyof Filters]) !== JSON.stringify(val)
      )
    )
    history[replace ? 'replaceState' : 'pushState'](
      null,
      '',
      Object.keys(serialized).length
        ? '#' + encodeURIComponent(JSON.stringify(serialized))
        : '#explore'
    )
  }
  function selectCompany(name: string) {
    setCompany(name)
    history.pushState(null, '', '#companies/' + encodeURIComponent(name))
  }
  function network(t: NetworkTab) {
    groupBy(t)
    history.pushState(null, '', '#people/' + t)
  }
  function navTo(p: Page, source: boolean | 'departures' = false, typing = false) {
    if (p === 'People') network('all')
    else if (['Brief', 'Saved', 'Coverage'].includes(p))
      history.pushState(null, '', '#' + p.toLowerCase())
    else if (p === 'Whispers') {
      arfOnly(source === true)
      departuresOnly(source === 'departures')
      history.pushState(
        null,
        '',
        source === 'departures'
          ? '#whispers/departures'
          : source
            ? '#whispers/arfurgrok'
            : '#whispers'
      )
    } else if (p === 'Companies') selectCompany('')
    else if (activePage() !== 'Explore') history.pushState(null, '', '#explore')
    setPage(p)
    toggle(false)
    if (!typing) {
      prompt(false)
      write(false)
      inspect([])
      popup('')
    }
  }
  function sector(id: string) {
    const mode = f.q ? 'Depth' : f.mode
    set({ ...initial, sector: id, mode })
    travel([])
    choose([])
    navTo('Explore')
    filterBy('')
    finding(false)
  }
  const query = (q: string, replace = false) => {
    const next = interpret(q, f)
    if (next.q !== f.q || !q.trim()) {
      // The initial AI map is a landing view. User-selected search filters stay in scope.
      const scoped =
        page === 'Explore' &&
        (f.q || f.sector !== initial.sector || f.kind || f.org || f.skill || f.only || f.outside)
      if (!q.trim()) {
        set(scoped ? { q: '', literal: false, focus: '', branch: '' } : initial, replace)
      } else {
        const custom =
          next.mode !== f.mode ||
          next.group !== f.group ||
          next.sort !== f.sort ||
          next.cols !== f.cols
        set(
          {
            ...next,
            sector: scoped ? f.sector : '',
            literal: false,
            mode: custom || /\b(depth|atlas|index|table) view\b/i.test(q) ? next.mode : 'Index',
            focus: '',
            branch: '',
          },
          replace
        )
      }
      travel([])
      choose([])
    } else set(next, replace)
    navTo('Explore', false, replace)
  }
  // Counted destinations must use the exact wording and scope the server counted.
  function searchFor(q: string, literal = false) {
    set({ q, literal, focus: '', branch: '' })
    travel([])
    choose([])
    navTo('Explore')
  }
  const [sequence, queue] = useState<string[]>([])
  function open(id: string, ids?: string[]) {
    if (!stack.length) queue(ids || [])
    inspect((old) => [...old, id])
  }
  const selected = stack.at(-1)
  const cursor = selected && stack.length === 1 ? sequence.indexOf(selected) : -1
  const getStats = () =>
    api<Stats>('stats')
      .then((s) => {
        statsSet(s)
        if (!s.refresh?.running) setRefresh(false)
      })
      .catch((e) => err(e.message))
  // A background poll started before a write should never overwrite its result.
  const savedRevision = useRef(0)
  const getSaved = async () => {
    const revision = ++savedRevision.current
    const data = await api<Saved>('saved')
    if (revision === savedRevision.current) save(data)
  }
  const queueWrites = useRef(Promise.resolve(true))
  const change = (body: any) => {
    queueWrites.current = queueWrites.current.then(() => writeChanges(body))
    return queueWrites.current
  }
  const writeChanges = async (body: any) => {
    try {
      const data = await api<Saved>('change', body)
      savedRevision.current++
      save(data)
      if (['merge', 'undo', 'remove', 'restore', 'correct', 'review'].includes(body.action))
        await getStats()
      if (
        body.action === 'read' ||
        (body.watch !== undefined && location.hash === '#brief/formation')
      )
        return true
      notify(
        body.passed !== undefined
          ? body.passed
            ? 'Passed · Undo here or in Saved'
            : 'Pass undone'
          : body.followUp !== undefined
            ? body.followUp
              ? 'Follow up on ' + when(body.followUp)
              : 'Follow-up cleared'
            : body.watch !== undefined
              ? body.watch
                ? 'Watching for updates'
                : 'Stopped watching'
              : body.action === 'tip'
                ? 'Added to Whispers'
                : body.action === 'view' && !body.view
                  ? 'View removed'
                  : body.pinned === false
                    ? 'Removed from saved'
                    : session.cloud
                      ? 'Saved to workspace'
                      : 'Saved locally'
      )
      return true
    } catch (e: any) {
      notify(e.message)
      await getSaved().catch(() => {})
      return false
    }
  }
  useEffect(() => {
    getStats()
    getSaved().catch((e) => err(e.message))
    const onPop = () => {
      prompt(false)
      write(false)
      const nextPage = activePage()
      if (nextPage !== 'Explore' && nextPage !== 'Companies') {
        setPage(nextPage)
        groupBy(networkTab())
        arfOnly(location.hash === '#whispers/arfurgrok')
        departuresOnly(location.hash === '#whispers/departures')
        inspect([])
        toggle(false)
        return
      }
      const name = companyFromHash()
      if (name !== null) {
        setPage('Companies')
        setCompany(name)
        inspect([])
        return
      }
      const v = readHash()
      update(v)
      edit(v.q)
      navTo('Explore')
      travel([])
    }
    const onKey = (e: KeyboardEvent) => {
      if (
        ((e.metaKey || e.ctrlKey) && e.key === 'k') ||
        (e.key === '/' && !(e.target as HTMLElement).matches('input,textarea,select'))
      ) {
        if (document.querySelector('dialog[open]')) return
        e.preventDefault()
        searchBox.current?.focus()
        searchBox.current?.select()
      }
      if (e.key === 'Escape') {
        prompt(false)
        toggle(false)
        searchBox.current?.blur()
      }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  useEffect(() => {
    if (session.privateDevelopment) return
    const poll = () => {
      if (document.hidden) return
      setDay(dateInLA())
      getStats()
      getSaved().catch(() => {})
    }
    const id = setInterval(poll, refresh || stats?.refresh?.running ? 2500 : 45000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [refresh, stats?.refresh?.running])
  const libraryKey = JSON.stringify(
    Object.keys(saved.marks).filter((id) => {
      const m = saved.marks[id]
      return inLibrary(m) || m.passed
    })
  )
  useEffect(() => {
    const ids: string[] = JSON.parse(libraryKey)
    const ac = new AbortController()
    async function loadLibrary() {
      const rows: Row[] = []
      for (let offset = 0; offset < ids.length; offset += 250) {
        const result = await api<Hit>(
          'search',
          { ids: ids.slice(offset, offset + 250), limit: 250 },
          ac.signal
        )
        rows.push(...result.rows)
      }
      if (!ac.signal.aborted) fill(rows)
    }
    loadLibrary().catch((e) => {
      if (!ac.signal.aborted) notify(e.message)
    })
    return () => ac.abort()
  }, [libraryKey, stats?.version])
  const known = library.filter(
    (p) => saved.marks[p.id] && (inLibrary(saved.marks[p.id]) || saved.marks[p.id].passed)
  )
  useEffect(() => {
    if (!writing) {
      if (typed.trim() !== f.q) edit(f.q)
      return
    }
    if (typed === f.q) return
    const t = setTimeout(() => {
      write(false)
      query(typed, true)
    }, 225)
    return () => clearTimeout(t)
  }, [typed, writing, f, page])
  const [nonShaper, permit] = useState('')
  const mapDefault =
    (!f.focus || nonShaper !== f.focus) &&
    f.mode !== 'Index' &&
    !!f.sector &&
    !f.q &&
    !f.kind &&
    !f.skill &&
    !f.org &&
    !f.outside &&
    !trail.length
  const params = {
    q: f.q,
    literal: f.literal,
    sector: f.sector,
    kind: f.kind,
    skill: f.skill,
    org: f.org,
    only: mapDefault || f.only,
    outside: f.outside,
    sort: f.sort,
    group: f.group,
    limit: 80,
  }
  const searchKey = JSON.stringify([params, stats?.version, trail.length ? f.focus : ''])
  const loaded = committed === searchKey
  const inSync = loaded && !trail.length && typed.trim() === f.q
  const options: SearchOption[] = !typed ? starters : inSync ? hit.completions || [] : []
  const menuOpen = predict && options.length > 0
  const activeId = menuOpen && options[activeOption] ? 'private-option-' + activeOption : undefined
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])
  function submitSearch(option?: SearchOption) {
    write(false)
    if (option?.count !== undefined) searchFor(option.q)
    else query(option?.q ?? typed)
    searchBox.current?.blur()
  }
  useEffect(() => {
    const ac = new AbortController()
    loading.current = false
    if (trail.length && f.focus) {
      api<Hit>('search', { ids: [f.focus] }, ac.signal)
        .then((h) => {
          if (ac.signal.aborted) return
          result(h)
          commit(searchKey)
        })
        .catch((e) => {
          if (!ac.signal.aborted) err(e.message)
        })
      return () => ac.abort()
    }
    api<Hit>('search', params, ac.signal)
      .then((h) => {
        if (ac.signal.aborted) return
        if (f.focus && h.rows.every((r: Row) => r.id !== f.focus) && mapDefault) {
          permit(f.focus)
          return
        }
        if (
          f.focus &&
          h.rows.every((r: Row) => r.id !== f.focus) &&
          !f.q &&
          !f.kind &&
          !f.org &&
          !f.skill &&
          !f.only
        ) {
          api<Hit>('search', { ids: [f.focus] }).then((one) => {
            if (!ac.signal.aborted && one.rows.length)
              result({ ...h, rows: [...one.rows, ...h.rows] })
          })
        }
        result(h)
        commit(searchKey)
        err('')
      })
      .catch((e) => {
        if (!ac.signal.aborted) err(e.message)
      })
    return () => ac.abort()
  }, [searchKey, trail.length])
  const rootId = !loaded
    ? undefined
    : f.focus && hit.rows.some((r) => r.id === f.focus)
      ? f.focus
      : hit.rows[0]?.id
  useEffect(() => {
    if (!rootId || f.mode === 'Index') return
    const ac = new AbortController()
    api<Profile>('profile?id=' + encodeURIComponent(rootId), undefined, ac.signal)
      .then(display)
      .catch((e) => {
        if (!ac.signal.aborted) notify(e.message)
      })
    return () => ac.abort()
  }, [rootId, f.mode, stats?.version])
  useEffect(() => {
    if (!selected) {
      show(undefined)
      return
    }
    const ac = new AbortController()
    api<Profile>('profile?connections=1&id=' + encodeURIComponent(selected), undefined, ac.signal)
      .then(show)
      .catch((e) => {
        if (!ac.signal.aborted) notify(e.message)
      })
    return () => ac.abort()
  }, [selected, stats?.version])
  const more = async () => {
    if (loading.current || hit.rows.length === hit.total) return
    loading.current = true
    try {
      const h = await api<Hit>('search', { ...params, offset: hit.rows.length })
      result((prev) => (prev === hit ? { ...prev, rows: [...prev.rows, ...h.rows] } : prev))
    } finally {
      loading.current = false
    }
  }
  const dive = (id: string) => {
    if (page === 'Explore') {
      travel([...trail, { filters: f }])
      set({ mode: f.mode === 'Index' ? 'Depth' : f.mode, focus: id, branch: '' })
    } else {
      travel([{ filters: f, origin: { page, hash: location.hash || '#brief' } }])
      set({ ...initial, sector: '', focus: id })
    }
    navTo('Explore')
  }
  const back = () => {
    const last = trail.at(-1)
    if (last) {
      travel(trail.slice(0, -1))
      if (last.origin) {
        update(last.filters)
        edit(last.filters.q)
        history.pushState(null, '', last.origin.hash)
        setPage(last.origin.page)
        inspect([])
      } else set(last.filters)
    }
  }
  const trigger = async () => {
    if (session.privateDevelopment) return
    try {
      setRefresh(true)
      await api('refresh', {})
      if (session.cloud) {
        await getStats()
        await getSaved()
        notify('Source check complete')
      } else notify('Checking publications and feeds…')
    } catch (e: any) {
      setRefresh(false)
      notify(e.message)
    }
  }

  const current = stats?.sectors.find((s) => s.id === f.sector)
  const correction = inSync && !f.literal && hit.resolved !== f.q && hit.resolved
  const trailTitle = loaded && trail.length ? hit.rows[0]?.name : ''
  const heading = trailTitle || (f.q ? 'Search results' : current?.name || 'All frontiers')
  const changes = [
    f.kind,
    f.skill,
    f.only ? 'Shapers only' : '',
    f.outside ? 'Outside shapers' : '',
    f.org,
  ].filter(Boolean)
  const showSector = !!f.q && !!current && !trail.length
  const mapProps = {
    ...hit,
    profile: profile?.person.id === rootId ? profile : undefined,
    focus: (id: string) => set({ focus: id, branch: '' }),
    open,
    branch: f.branch,
    setBranch: (id: string) => set({ branch: id }),
    dive,
    back,
    trail: trail.map((t) => t.filters.focus),
    title: mapDefault || f.only ? 'Shapers' : 'People',
    more,
  }
  const Side = (
    <aside className={'sidebar ' + (sidebar ? 'expanded' : '')}>
      <button className="brand" onClick={() => navTo('Brief')}>
        <WaveMark />
        <span>BTO</span>
        <span className="brand-sub">Boil the Ocean</span>
      </button>
      <div className="nav">
        {(Object.keys(nav) as Page[]).map((key) => {
          const Icon = nav[key],
            n =
              key === 'Whispers'
                ? saved.leads.filter((l) => l.status === 'open').length
                : key === 'Saved'
                  ? known.filter((p) => inLibrary(saved.marks[p.id])).length
                  : 0
          return (
            <button key={key} className={page === key ? 'active' : ''} onClick={() => navTo(key)}>
              <Icon />
              {key}
              {!!n && <small>{n}</small>}
            </button>
          )
        })}
      </div>
      <div className="frontier-title">
        {findSector ? (
          <input
            placeholder="Filter frontiers"
            value={filter}
            autoFocus
            onChange={(e) => filterBy(e.target.value)}
          />
        ) : (
          <>
            Frontiers <span>{stats?.sectors.length}</span>
          </>
        )}
        <button
          className="icon"
          aria-label="Filter frontiers"
          onClick={() => {
            finding(!findSector)
            filterBy('')
          }}
        >
          {findSector ? <X /> : <Search />}
        </button>
      </div>
      <div className="frontiers">
        {stats?.sectors.map((s, i) => {
          const Icon = icons[i] || Globe
          return (
            s.name.toLowerCase().includes(filter.toLowerCase()) && (
              <button
                key={s.id}
                onClick={() => sector(s.id)}
                className={current?.id === s.id && page === 'Explore' ? 'active' : ''}
                title={s.name}
              >
                <Icon />
                <span>{s.name}</span>
                <small>{s.n}</small>
              </button>
            )
          )
        })}
      </div>
      <button
        className="mobile-account"
        onClick={() => {
          toggle(false)
          popup('Workspace')
        }}
      >
        Workspace settings
      </button>
      <button className="health" onClick={() => navTo('Coverage')}>
        <span className={'status-dot' + (stats?.refresh?.errors?.length ? ' partial' : '')} />
        <span>
          {stats ? count(stats.people) + ' people indexed' : 'Opening index…'}
          <small>
            {stats?.refresh?.running
              ? 'Refreshing…'
              : stats?.refresh?.finished
                ? !stats.refresh.checked
                  ? 'Source check failed'
                  : stats.refresh.errors?.length
                    ? 'Partial source check'
                    : 'Checked ' + when(stats.refresh.finished)
                : session.cloud
                  ? 'Cloud workspace'
                  : session.privateDevelopment ? 'Private snapshot' : 'Local workspace'}
          </small>
        </span>
        <ChevronRight />
      </button>
    </aside>
  )
  return (
    <div className="app">
      {Side}
      {sidebar && <div className="scrim" onClick={() => toggle(false)} />}
      <main>
        <header className="topbar">
          <button className="icon menu" aria-label="Open navigation" onClick={() => toggle(true)}>
            <Menu />
          </button>
          <div className={'searchbox ' + (predict ? 'engaged' : '')}>
            <Search />
            <input
              ref={searchBox}
              aria-label="Search people"
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-controls={menuOpen ? 'private-suggestions' : undefined}
              aria-activedescendant={activeId}
              autoComplete="off"
              value={typed}
              placeholder={
                window.innerWidth <= 600
                  ? 'Search people or skills…'
                  : 'Search people, companies, or describe who you’re looking for…'
              }
              onChange={(e) => {
                edit(e.target.value)
                write(e.target.value !== f.q)
                highlight(-1)
                prompt(true)
              }}
              onFocus={() => {
                highlight(-1)
                prompt(true)
              }}
              onClick={() => prompt(true)}
              onBlur={() => prompt(false)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
                  e.preventDefault()
                  prompt(true)
                  const step = e.key === 'ArrowDown' ? 1 : -1
                  const from = activeId ? activeOption : step === 1 ? -1 : 0
                  highlight((from + step + options.length) % options.length)
                } else if (e.key === 'Escape' && menuOpen) {
                  e.stopPropagation()
                  highlight(-1)
                  prompt(false)
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  submitSearch(activeId ? options[activeOption] : undefined)
                }
              }}
            />
            {typed ? (
              <button
                className="icon"
                aria-label="Clear search"
                onClick={() => {
                  write(false)
                  query('')
                }}
              >
                <X />
              </button>
            ) : (
              <kbd>⌘ K</kbd>
            )}
            <i className="separator" />
            <Voice
              ready={!!stats?.voice}
              submit={(q) => {
                write(false)
                query(q)
              }}
              report={notify}
            />
            {menuOpen && (
              <div className="suggest private-menu">
                <div className="eyebrow">{typed ? 'Suggested searches' : 'Try searching'}</div>
                <div id="private-suggestions" role="listbox" aria-label="Suggested searches">
                  {options.map((option, i) => (
                    <button
                      key={option.q}
                      id={'private-option-' + i}
                      role="option"
                      aria-selected={activeOption === i}
                      tabIndex={-1}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => submitSearch(option)}
                    >
                      <Search />
                      <OptionText {...option} />
                    </button>
                  ))}
                </div>
                {!typed && <p>Try “Group by organization” or “Show skills column”.</p>}
              </div>
            )}
          </div>
          <button
            className={'outline filter-button ' + (changes.length ? 'active' : '')}
            onClick={() => popup('Filters')}
          >
            <SlidersHorizontal />
            <span>Filters</span>
            {!!changes.length && <b>{changes.length}</b>}
          </button>
          <div className="top-end">
            <button className="user" title="Workspace" onClick={() => popup('Workspace')}>
              <Users size={16} />
            </button>
          </div>
        </header>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {page === 'Brief' && stats && (
          <Brief
            open={open}
            whispers={() => navTo('Whispers')}
            departures={() => navTo('Whispers', 'departures')}
            coverage={() => navTo('Coverage')}
            stats={stats}
            saved={saved}
            change={change}
            day={day}
          />
        )}
        {page === 'People' && stats && (
          <Networks
            tab={group}
            switchTo={network}
            saved={saved}
            open={open}
            stats={stats}
            change={change}
            allPeople={() => {
              set({ ...initial, sector: '', mode: 'Index' })
              travel([])
              choose([])
              navTo('Explore')
            }}
            signals={() => navTo('Whispers', true)}
          />
        )}
        {page === 'Explore' && (
          <>
            <div className="mast">
              <div className="heading">
                <div className="crumb">
                  {trail.length ? (
                    <button onClick={back}>
                      <ArrowLeft />
                      {trail.at(-1)?.origin?.page ||
                        (f.q ? 'Results' : current?.name || 'Previous layer')}
                    </button>
                  ) : f.q ? (
                    <button onClick={() => sector('ai')}>
                      <ArrowLeft />
                      Explore
                    </button>
                  ) : (
                    <>
                      <span className="tiny-wave">≋</span> Frontier{' '}
                      {String((stats?.sectors.indexOf(current!) ?? 0) + 1).padStart(2, '0')}
                    </>
                  )}
                </div>
                <h1>{heading}</h1>
                <div className="metrics">
                  {!loaded ? (
                    'Searching…'
                  ) : !trail.length && !f.q && current && !changes.length ? (
                    <>
                      <b>{current.shapers}</b> shapers <i /> <b>{count(current.n)}</b> people <i />{' '}
                      <b>{current.deep}</b> linked organizations
                    </>
                  ) : (
                    <>
                      <b>{count(hit.total)}</b> {hit.total === 1 ? 'person' : 'people'} <i />{' '}
                      {f.q
                        ? current?.name || 'Across all frontiers'
                        : trail.length
                          ? 'Selected profile'
                          : 'Filtered results'}
                      {f.q && (
                        <>
                          {' '}
                          <i />
                          {hit.ms} ms
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="display-tools">
                <div className="switch">
                  {(Object.keys(modes) as ViewMode[]).map((key) => {
                    const Icon = modes[key]
                    return (
                      <button
                        key={key}
                        aria-pressed={key === f.mode}
                        className={key === f.mode ? 'active' : ''}
                        onClick={() => set({ mode: key })}
                      >
                        <Icon />
                        {key}
                      </button>
                    )
                  })}
                </div>
                <button
                  className="outline save-view"
                  aria-label="Save view"
                  title="Save view"
                  disabled={!loaded || writing}
                  onClick={() => popup('Save view')}
                >
                  <BookmarkPlus />
                </button>
              </div>
            </div>
            {inSync && f.q && (correction || f.literal) && (
              <div className="private-correction" role="status">
                {correction ? (
                  <>
                    <span>
                      Showing results for <strong>{correction}</strong>
                    </span>
                    <button onClick={() => searchFor(f.q, true)}>Search for “{f.q}” instead</button>
                  </>
                ) : (
                  <>
                    <span>Using your original wording</span>
                    <button onClick={() => searchFor(f.q)}>Allow corrections</button>
                  </>
                )}
              </div>
            )}
            {(showSector || changes.length > 0 || (inSync && f.q && hit.terms.length > 0)) && (
              <div className="criteria">
                {showSector && (
                  <button onClick={() => set({ sector: '' })}>
                    {current.name}
                    <X />
                  </button>
                )}
                {changes.map((k) => (
                  <button
                    key={k}
                    onClick={() =>
                      set(
                        k === f.kind
                          ? { kind: '' }
                          : k === f.org
                            ? { org: '' }
                            : k === f.skill
                              ? { skill: '' }
                              : { only: false, outside: false }
                      )
                    }
                  >
                    {k} <X />
                  </button>
                ))}
                {inSync && f.q && hit.terms.map((t) => <span key={t}>{t}</span>)}
                {inSync && !f.literal && !correction && hit.suggestion && (
                  <small>Similar name · {hit.suggestion}</small>
                )}
              </div>
            )}
            {!loaded ? (
              <div className="blank">{error ? 'Search unavailable' : 'Opening index…'}</div>
            ) : !hit.rows.length ? (
              <div className="blank private-empty">
                <Search />
                <h2>No matching people</h2>
                {inSync && hit.alternatives?.length ? (
                  <>
                    <p>
                      {changes.length || showSector
                        ? 'Try another search with the same filters.'
                        : 'Try a related search.'}
                    </p>
                    <div className="private-alternatives">
                      {hit.alternatives.map((option) => (
                        <button key={option.q} onClick={() => searchFor(option.q)}>
                          <OptionText {...option} />
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p>Try removing a constraint or searching another frontier.</p>
                )}
                <button className="outline" onClick={() => sector('ai')}>
                  Reset search
                </button>
              </div>
            ) : f.mode === 'Index' ? (
              <Index
                rows={hit.rows}
                total={hit.total}
                more={more}
                open={(id) => {
                  if (!hit.rows.find((p) => p.id === id)?.shaper.includes(f.sector)) permit(id)
                  set({ focus: id, branch: '' })
                  open(
                    id,
                    hit.rows.map((p) => p.id)
                  )
                }}
                filters={f}
                set={set}
                marks={saved.marks}
                pin={(id) => change({ action: 'mark', id, pinned: !saved.marks[id]?.pinned })}
                compare={compare}
                choose={choose}
                compareNow={async () => {
                  setPair(await api('neighborhood', { ids: compare }))
                  popup('Compare')
                }}
              />
            ) : f.mode === 'Depth' ? (
              <Depth {...mapProps} />
            ) : (
              <Suspense fallback={<p className="blank">Opening atlas…</p>}>
                <Atlas {...mapProps} />
              </Suspense>
            )}
          </>
        )}
        {page === 'Companies' && stats && (
          <Companies
            company={company}
            select={selectCompany}
            stats={stats}
            saved={saved}
            change={change}
            open={open}
            explore={(name) => {
              set({ ...initial, sector: '', mode: 'Index', q: name })
              travel([])
              choose([])
              navTo('Explore')
            }}
          />
        )}
        {page === 'Coverage' && stats && (
          <Coverage stats={stats} select={sector} trigger={session.privateDevelopment ? undefined : trigger} change={change} />
        )}
        {page === 'Saved' && (
          <Library
            saved={saved}
            tab={savedTab}
            pick={setSavedTab}
            change={change}
            people={known}
            open={open}
            apply={(s) => {
              set({ ...initial, ...s })
              travel([])
              navTo('Explore')
            }}
          />
        )}
        {page === 'Whispers' && (
          <Whispers
            key={
              location.hash.startsWith('#whispers/signal-')
                ? location.hash +
                  String(saved.leads.some((l) => location.hash === '#whispers/' + l.id))
                : departures
                  ? 'departures'
                  : String(arf)
            }
            departures={departures}
            fromSource={arf}
            stats={stats}
            trigger={session.privateDevelopment ? undefined : trigger}
            change={change}
            saved={saved}
            open={open}
            watch={known.filter((p) => saved.marks[p.id]?.watch)}
          />
        )}
        <nav className="bottom-tabs" aria-label="Quick navigation">
          {(['Brief', 'People', 'Companies', 'Whispers', 'Saved'] as const).map((key) => {
            const Icon = nav[key]
            return (
              <button
                key={key}
                aria-label={'Go to ' + key}
                aria-current={page === key ? 'page' : undefined}
                onClick={() => navTo(key)}
              >
                <Icon />
                {key}
              </button>
            )
          })}
        </nav>
      </main>
      {person && person.person.id === selected && (
        <Dossier
          key={selected}
          sequence={
            cursor >= 0 && sequence.length > 1
              ? {
                  cursor,
                  count: sequence.length,
                  go: (offset: number) => {
                    const id = sequence[cursor + offset]
                    if (id) {
                      inspect([id])
                      if (page === 'Explore' && f.mode === 'Index') set({ focus: id }, true)
                    }
                  },
                }
              : undefined
          }
          profile={person}
          reports={saved.leads.filter(
            (l) => l.person === selected && l.source === 'ArfurGrok' && l.status === 'open'
          )}
          mark={saved.marks[selected] || {}}
          close={() => inspect([])}
          back={stack.length > 1 ? () => inspect(stack.slice(0, -1)) : undefined}
          dive={dive}
          open={open}
          change={change}
        />
      )}
      {dialog && (
        <Modal title={dialog} close={() => popup('')}>
          {dialog === 'Filters' ? (
            <FiltersPanel
              f={f}
              set={(v) => {
                set(v)
                travel([])
                navTo('Explore')
              }}
              stats={stats}
            />
          ) : dialog === 'Save view' ? (
            <form
              className="panel-content form"
              onSubmit={async (e) => {
                e.preventDefault()
                const id = new FormData(e.currentTarget).get('name')
                if (await change({ action: 'view', id, view: { ...f, focus: rootId || '' } }))
                  popup('')
              }}
            >
              <label>
                View name
                <input
                  required
                  autoFocus
                  name="name"
                  defaultValue={f.q || heading + ' · ' + f.mode}
                />
              </label>
              <p>Save this search, its filters, and display settings in your private workspace.</p>
              <button className="primary">Save view</button>
            </form>
          ) : dialog === 'Compare' ? (
            <div className="panel-content comparison">
              {pair.map(({ person: p }) => (
                <div key={p.id}>
                  <Avatar p={p} />
                  <h3>{p.name}</h3>
                  <small>
                    {p.role} · {p.org}
                  </small>
                  <p>{p.claims[0].detail}</p>
                  <p>{Array.from(new Set(p.claims.flatMap((c) => c.skills))).join(' · ')}</p>
                  <button
                    className="text"
                    onClick={() => {
                      popup('')
                      open(p.id)
                    }}
                  >
                    Inspect {p.claims.length} sources ↗
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="panel-content form">
              <h3>Private workspace</h3>
              <p>
                {session.cloud
                  ? 'Your saves, watchlist and notes sync between signed-in devices. Sources refresh daily in the cloud.'
                  : session.privateDevelopment
                    ? 'Your notes stay in this private snapshot. Sync and source checks are off.'
                    : 'Data is stored on this computer. Open your hosted workspace for cross-device saves.'}
              </p>
              <Alerts />
              <SignOut />
              <button className="outline" onClick={() => navTo('Coverage')}>
                View research coverage
              </button>
            </div>
          )}
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
function FiltersPanel({
  f,
  set,
  stats,
}: {
  f: Filters
  set: (v: Partial<Filters>) => void
  stats?: Stats
}) {
  const [facets, fill] = useState<{ orgs: string[]; skills: string[] }>({ orgs: [], skills: [] })
  const [sector, pick] = useState(f.sector)
  useEffect(() => {
    api('facets', { sector }).then(fill)
  }, [sector])
  return (
    <form
      className="panel-content form"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        set({
          kind: String(form.get('kind')),
          org: String(form.get('org')),
          skill: String(form.get('skill')),
          sector,
          only: form.get('scope') === 'shapers',
          outside: form.get('scope') === 'outside',
          focus: '',
          branch: '',
        })
      }}
    >
      <label>
        Frontier
        <select value={sector} onChange={(e) => pick(e.target.value)}>
          <option value="">All frontiers</option>
          {stats?.sectors.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Contribution
        <select name="kind" defaultValue={f.kind}>
          <option value="">All types</option>
          {['Founder', 'Leader', 'Researcher', 'Engineer', 'Contributor'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Primary organization
        <input name="org" list="orgs" defaultValue={f.org} placeholder="All organizations" />
      </label>
      <datalist id="orgs">
        {facets.orgs.map((s) => (
          <option value={s} key={s} />
        ))}
      </datalist>
      <label>
        Skill or achievement
        <input
          name="skill"
          list="skills"
          defaultValue={f.skill}
          placeholder="Any documented skill"
        />
      </label>
      <datalist id="skills">
        {facets.skills.map((s) => (
          <option value={s} key={s} />
        ))}
      </datalist>
      <label>
        Discovery
        <select name="scope" defaultValue={f.only ? 'shapers' : f.outside ? 'outside' : 'any'}>
          <option value="any">All people</option>
          <option value="shapers">Shapers only</option>
          <option value="outside">Outside the shaper list</option>
        </select>
      </label>
      <div className="actions">
        <button className="primary">Apply filters</button>
        <button
          className="text"
          type="button"
          onClick={() =>
            set({
              sector: '',
              kind: '',
              skill: '',
              org: '',
              only: false,
              outside: false,
              focus: '',
              branch: '',
            })
          }
        >
          Clear filters
        </button>
      </div>
    </form>
  )
}
createRoot(document.getElementById('root')!).render(
  <Access>
    <App />
  </Access>
)

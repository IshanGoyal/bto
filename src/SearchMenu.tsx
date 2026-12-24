import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { ArrowRight, Compass, Network, Search, UserRound, X } from 'lucide-react'
import { CompanyLogo } from './CompanyLogo'
import { searchDirectory, type PublicIndex } from './directory'
import { acrossCompanies, alternatives, searchChoices, type Choice, type Scope } from './guidance'
import { ProfilePicture } from './ProfilePicture'
import { count } from './shared'
import './search-menu.css'

type Destination = (params: Record<string, string>) => void
type Props = {
  remote?: boolean
  input: RefObject<HTMLInputElement | null>
  index?: PublicIndex
  value: string
  change: (q: string) => void
  go: Destination
  view?: string
  scope?: Scope
  children?: ReactNode
}

function ChoiceLabel({ choice }: { choice: Choice }) {
  const { kind, name, photo, detail } = choice
  const Icon =
    kind === 'Person'
      ? UserRound
      : kind === 'Field'
        ? Compass
        : kind === 'Network'
          ? Network
          : Search
  return (
    <>
      {photo ? (
        <ProfilePicture src={photo} size={24} />
      ) : kind === 'Company' ? (
        <CompanyLogo name={name} size={24} />
      ) : (
        <Icon />
      )}
      <span className="ex-choice-name">
        {name}
        {detail && <small>{detail}</small>}
      </span>
      <small className="ex-choice-count">
        {kind !== 'Search' && kind}
        {kind !== 'Person' && (
          <>
            {kind !== 'Search' && ' · '}
            {count(choice.count)} {choice.count === 1 ? 'person' : 'people'}
          </>
        )}
      </small>
    </>
  )
}

// Compute counts after a pause in typing. Never let the previous query's menu
// take a click or Enter while its replacement is being prepared.
function useChoices(
  index: PublicIndex | undefined,
  q: string,
  scope: Scope | undefined,
  find: typeof searchChoices,
  open = true
) {
  const lookup = useCallback(
    () => (index && q ? find(index, q, scope) : []),
    [index, q, scope, find]
  )
  const [result, setResult] = useState<{ lookup: () => Choice[]; options: Choice[] }>()
  const current = result?.lookup === lookup ? result.options : undefined
  const reveal = useCallback(() => {
    if (current) return current
    const options = lookup()
    setResult({ lookup, options })
    return options
  }, [current, lookup])
  useEffect(() => {
    if (!open || !index || !q || current) return
    const timer = setTimeout(reveal, 120)
    return () => clearTimeout(timer)
  }, [index, q, current, open, reveal])
  return { options: current || [], reveal }
}

export function SearchMenu({
  remote=false,
  input,
  index,
  value,
  change,
  go,
  view = 'Home',
  scope,
  children,
}: Props) {
  const [open, show] = useState(false)
  const [active, select] = useState(-1)
  const list = useRef<HTMLUListElement>(null)
  const home = view === 'Home'
  const enabled = home || view === 'People'
  const id = home ? 'home-options' : 'people-options'
  const q = value.trim()
  const local = useChoices(index, q, scope, searchChoices, open && enabled && !remote)
  const [suggested,setSuggested]=useState<{key:string;items:Choice[]}>()
  const key=new URLSearchParams({view:'Suggest',q,field:scope?.field||'',team:scope?.team||'',group:scope?.group||'',repeat:scope?.repeat?'1':''}).toString()
  useEffect(()=>{
    if(!remote||!open||!enabled||!q)return
    const controller=new AbortController()
    const timer=setTimeout(()=>{
      fetch('/api/v1/browse?'+key,{signal:controller.signal,credentials:'omit'})
        .then(r=>r.ok?r.json():null)
        .then(r=>{if(!controller.signal.aborted)setSuggested({key,items:r?.choices||[]})})
        .catch(()=>{})
    },180)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[remote,open,enabled,key,q])
  const options=remote?(suggested?.key===key?suggested.items:[]):local.options
  const reveal=remote?()=>options:local.reveal
  const visible = open && options.length > 0
  // Default to an exact name only at Home and only for a single unambiguous profile.
  const initial = (items: Choice[]) =>
    home && items[0]?.exact && items[0].kind === 'Person' && !items[1]?.exact ? 0 : -1
  const selected = active >= 0 ? active : initial(options)

  function dismiss() {
    show(false)
    select(-1)
  }
  function choose(params?: Record<string, string>) {
    dismiss()
    input.current?.blur()
    if (params) go(params)
    else if (home) go({ q })
  }

  useEffect(() => {
    if (visible && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, visible])

  useEffect(() => {
    if (!visible) return
    const viewport = window.visualViewport
    function fit() {
      const menu = list.current
      if (!menu) return
      const page = menu.closest('.ex-page')
      if (!page) return
      const bottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight
      const space = bottom - menu.getBoundingClientRect().top - 10
      const need = Math.min(menu.scrollHeight, 235) - space
      if (need > 0) {
        const top = page.querySelector('.ex-head')?.getBoundingClientRect().bottom || 0
        const room = (input.current?.getBoundingClientRect().top || 0) - top - 12
        if (room > 0) page.scrollBy(0, Math.min(room, need))
      }
    }
    fit()
    viewport?.addEventListener('resize', fit)
    return () => viewport?.removeEventListener('resize', fit)
  }, [visible, input])

  return (
    <form
      className={home ? 'home-search' : 'ex-search'}
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (home && !q) return input.current?.focus()
        if (home && open && !visible && index) {
          const immediate = reveal()
          return choose(immediate[initial(immediate)]?.params)
        }
        choose(visible ? options[selected]?.params : undefined)
      }}
      onBlur={(e) => {
        if (!home || !e.currentTarget.contains(e.relatedTarget)) dismiss()
      }}
    >
      <div className="ex-box">
        <Search />
        <input
          ref={input}
          type="text"
          role={enabled ? 'combobox' : undefined}
          aria-label={
            home ? 'Search people, companies, and networks' : 'Search ' + view.toLowerCase()
          }
          placeholder={
            home
              ? 'Search people, companies, or networks…'
              : view === 'People'
                ? 'Search people, roles or work…'
                : 'Search ' + view.toLowerCase() + '…'
          }
          autoComplete="off"
          enterKeyHint="search"
          aria-autocomplete={enabled ? 'list' : undefined}
          aria-controls={visible ? id : undefined}
          aria-expanded={enabled ? visible : undefined}
          aria-activedescendant={visible && selected >= 0 ? id + '-' + selected : undefined}
          value={value}
          onFocus={() => show(true)}
          onClick={() => {
            show(true)
            select(-1)
          }}
          onChange={(e) => {
            change(e.target.value)
            select(-1)
            show(true)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !enabled) return
            if (e.key === 'Escape') return dismiss()
            if ((!index && !remote) || !q || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
            const items = reveal()
            if (!items.length) return
            e.preventDefault()
            const length = items.length + Number(home)
            const next =
              e.key === 'ArrowDown'
                ? (selected + 1) % length
                : selected <= 0
                  ? length - 1
                  : selected - 1
            show(true)
            select(next)
          }}
        />
        {value && !home && (
          <button
            type="button"
            className="ex-icon"
            aria-label="Clear search"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            <X />
          </button>
        )}
        {home && (
          <button type="submit" aria-label="Search">
            <ArrowRight />
          </button>
        )}
        {children}
      </div>
      {visible && (
        <ul
          ref={list}
          id={id}
          className="ex-choices"
          role="listbox"
          aria-label="Suggestions"
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((choice, i) => (
            <li
              key={i}
              id={id + '-' + i}
              role="option"
              aria-selected={selected === i}
              onClick={() => choose(choice.params)}
            >
              <ChoiceLabel choice={choice} />
            </li>
          ))}
          {home && (
            <li
              id={id + '-' + options.length}
              role="option"
              aria-selected={selected === options.length}
              onClick={() => choose()}
            >
              <Search />
              <span>Search people for “{q}”</span>
              <ArrowRight />
            </li>
          )}
        </ul>
      )}
    </form>
  )
}

function emptyChoices(index: PublicIndex, q: string, scope?: Scope) {
  const nearby = alternatives(index, q, scope)
  const wider = acrossCompanies(index, q, scope)
  return nearby.slice(0, 4 - wider.length).concat(wider)
}

export function SearchAlternatives({
  index,
  q,
  scope,
  go,
}: {
  index: PublicIndex
  q: string
  scope: Scope
  go: Destination
}) {
  const { options } = useChoices(index, q, scope, emptyChoices)
  const withoutText = useMemo(() => {
    const { field, team, group, readiness, order } = scope
    return searchDirectory(index, '', field, team, group, readiness, order,false,scope.repeat).rows.length
  }, [index, scope])
  return (
    <div className="ex-empty ex-alternatives">
      <p>No matches for “{q}” in this view.</p>
      {options.length > 0 && (
        <div role="group" aria-label="Related searches">
          {options.map((choice) => (
            <button key={choice.params.id || choice.name} onClick={() => go(choice.params)}>
              <ChoiceLabel choice={choice} />
              <ArrowRight />
            </button>
          ))}
        </div>
      )}
      <button onClick={() => go({ q: '' })}>
        {!options.length && withoutText > 0
          ? `View ${count(withoutText)} ${withoutText === 1 ? 'person' : 'people'} without search text`
          : 'Clear search text'}
      </button>
    </div>
  )
}

import { useEffect, useState, useRef } from 'react'
import {
  ArrowUpRight,
  ArrowLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Trash2,
  Search,
  GitMerge,
} from 'lucide-react'
import { PhotoCredit } from './ProfilePicture'
import { ProfileLinks } from './ProfileLinks'
import { FounderEvidence } from './FounderEvidence'
import { api, Avatar, count, when, Modal } from './shared'
import { MoveLine, sharedWork } from './Networks'
import { WorkPaths } from './WorkPaths'
import { claimDetail } from './claimDetail'
import { dateInLA, inLibrary, citationUrl } from './daily'
import { ProfileActions, followUpLabel } from './ProfileActions'
import './relationships.css'
import { roleLabel, sourcedTitle } from './types'
import type { Claim, Filters, Lead, Mark, Profile, Row, Saved, Stats } from './types'
export type Change = (body: any) => Promise<boolean>
function claimEvidence(c: Claim) {
  const caption = claimDetail(c)
  const role = c.roleProof
  if (!role || c.source === 'Manual correction') return { caption }
  const sameSource = role.url.replace(/\/$/, '') === c.url.replace(/\/$/, '')
  const dated = role.year ? role.year + ' source' : 'Undated source'
  const label = [sourcedTitle(c), c.kind !== 'Organization' && c.org, dated, sameSource && c.source]
    .filter(Boolean)
    .join(' · ')
  // The generated organization caption repeats the source line. Keep its caution
  // and leave project credits and non-template descriptions intact.
  const generated =
    [role.title, c.title, role.year ? 'Source from ' + role.year : 'Undated source'].join(' · ') +
    '. Confirm current role.'
  return {
    caption: c.kind === 'Organization' && caption === generated ? 'Confirm current role.' : caption,
    proof: { url: role.url, label, sameSource },
  }
}
export function Dossier({
  sequence,
  reports,
  profile,
  close,
  change,
  mark,
  open,
  dive,
  back,
}: {
  profile: Profile
  reports: Lead[]
  sequence?: { cursor: number; count: number; go: (delta: number) => void }
  close: () => void
  change: Change
  mark: Mark
  open: (id: string) => void
  dive: (id: string) => void
  back?: () => void
}) {
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const { person: p, branches } = profile,
    id = p.id
  const paper = p.claims.every((c) => c.kind === 'Paper')
    ? p.claims.reduce((a, b) => ((a.date || '') >= (b.date || '') ? a : b))
    : undefined
  const [details, detail] = useState(false)
  const linked = [...new Map(branches.flatMap((b) => b.people).map((p) => [p.id, p])).values()]
  const skills = Array.from(new Set(p.claims.flatMap((c) => c.skills)))
  const [report, setReport] = useState(-1),
    [tip, setTip] = useState(false)
  useEffect(() => {
    if (!sequence) return
    function keyboard(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        sequence?.go(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [sequence])
  return (
    <Modal
      drawer
      close={close}
      title="Research profile"
      tools={
        sequence && (
          <div className="step-tools">
            <small>
              {sequence.cursor + 1} / {sequence.count}
            </small>
            <button
              className="icon"
              aria-label="Previous person"
              disabled={!sequence.cursor}
              title="Previous person (←)"
              onClick={() => sequence.go(-1)}
            >
              <ArrowLeft />
            </button>
            <button
              className="icon"
              aria-label="Next person"
              disabled={sequence.cursor === sequence.count - 1}
              title="Next person (→)"
              onClick={() => sequence.go(1)}
            >
              <ArrowLeft style={{ transform: 'rotate(180deg)' }} />
            </button>
          </div>
        )
      }
    >
      <div
        className="panel-content"
        onTouchStart={(e) => {
          const t = e.touches[0]
          swipe.current =
            e.touches.length === 1 &&
            !(e.target as HTMLElement).closest('input,textarea,button,a,select,label')
              ? { x: t.clientX, y: t.clientY }
              : null
        }}
        onTouchEnd={(e) => {
          const start = swipe.current
          swipe.current = null
          if (!start || !sequence || e.touches.length) return
          const t = e.changedTouches[0],
            dx = t.clientX - start.x,
            dy = t.clientY - start.y
          if (Math.abs(dx) > 65 && Math.abs(dx) > 2 * Math.abs(dy)) sequence.go(dx < 0 ? 1 : -1)
        }}
        onTouchCancel={() => (swipe.current = null)}
      >
        {back && (
          <button className="text" onClick={back}>
            <ArrowLeft />
            Previous profile
          </button>
        )}
        <div className="dossier-heading">
          <Avatar p={p} size={64} />
          <div>
            <div className="profile-name">
              <h1>{p.name}</h1>
              <ProfileLinks name={p.name} links={profile.socialLinks} />
            </div>
            <p>
              {paper ? (
                <>
                  {paper.role} ·{' '}
                  {paper.date ? 'Published ' + when(paper.date) : 'Undated publication'}
                  {paper.org && paper.org !== 'Affiliation unlisted' && (
                    <>
                      <br />
                      Publication affiliation · {paper.org}
                    </>
                  )}
                </>
              ) : (
                <>
                  {p.role} · {p.org}
                </>
              )}
            </p>
          </div>
        </div>
        <ProfileActions id={id} mark={mark} change={change} dive={dive} />
        {reports.length > 0 && (
          <div className="signal-dossier">
            <span className="signal-badge">ArfurGrok · Unverified</span>
            {reports.map((l) => (
              <a key={l.id} href={l.url} rel="noreferrer" target="_blank">
                {l.text} {when(l.published!)} <ArrowUpRight />
              </a>
            ))}
          </div>
        )}
        <WorkPaths paths={profile.paths} name={p.name} open={open} />
        {profile.readiness && (
          <FounderEvidence
            foundingSource={profile.foundingSource}
            basis={profile.basis}
            credits={p.claims}
            readiness={profile.readiness}
            review={profile.founder}
          />
        )}
        {p.builder && (
          <section className="net-peers">
            {linked
              .filter((n) => sharedWork(p, n))
              .slice(0, 6)
              .map((n) => (
                <button key={n.id} onClick={() => open(n.id)}>
                  <Avatar p={n} size={21} />
                  {n.name}
                  <small>{sharedWork(p, n)}</small>
                </button>
              ))}
          </section>
        )}
        {Object.entries(p.meetings || {}).map(([company, m]) => (
          <section key={company} className="meeting-dossier">
            <b>
              {company} · {roleLabel[m.status]}
            </b>{' '}
            {m.built && !p.claims.some((c) => c.title === m.built || c.detail === m.built) && (
              <p>{m.built}</p>
            )}
            <a href={m.proof} target="_blank" rel="noreferrer">
              {m.status === 'Work'
                ? 'Credit'
                : m.workUrl === m.proof
                  ? 'Role and work'
                  : 'Role source'}{' '}
              ↗
            </a>
            {m.workUrl && m.workUrl !== m.proof && (
              <a href={m.workUrl} target="_blank" rel="noreferrer">
                View work ↗
              </a>
            )}
            {m.otherUrl && m.otherUrl !== m.workUrl && m.otherUrl !== m.proof && (
              <a href={m.otherUrl} target="_blank" rel="noreferrer">
                Second work ↗
              </a>
            )}
            {m.byline && (
              <small>
                Author {m.byline.position} of {m.byline.authors}
              </small>
            )}
          </section>
        ))}
        {skills.length > 0 && (
          <div className="chips">
            {skills.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        )}
        <h3 className="lined">
          Evidence <small>{p.claims.length}</small>
        </h3>
        {p.claims
          .map((c, i) => ({
            c,
            i,
            ...claimEvidence(c),
            editable:
              !id.startsWith('reported-') && c.kind !== 'Report' && c.kind !== 'Role change',
          }))
          .sort((a, b) => (b.c.date || '').localeCompare(a.c.date || ''))
          .map(({ c, i, caption, proof, editable }) => (
            <div className="claim" key={i}>
              <div className="eyebrow">
                {c.kind === 'Reports to' ? c.role : c.kind}
                {c.date
                  ? ' · ' + when(c.date)
                  : proof && c.kind === 'Organization'
                    ? ''
                    : ' · Undated'}
              </div>
              <b>{c.title}</b>
              {caption && <p>{caption}</p>}
              {proof && (
                <a href={proof.url} target="_blank" rel="noreferrer">
                  {proof.label} <ArrowUpRight />
                </a>
              )}
              {!proof?.sameSource && (
                <>
                  {proof && ' · '}
                  <a href={citationUrl(c.url)} target="_blank" rel="noreferrer">
                    {c.source} <ArrowUpRight />
                  </a>
                </>
              )}
              {c.record && c.url !== c.record && (
                <>
                  {' '}
                  ·{' '}
                  <a href={c.record} target="_blank" rel="noreferrer">
                    Affiliation <ArrowUpRight />
                  </a>
                </>
              )}
              {c.pmid && (
                <>
                  {' '}
                  ·{' '}
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={'https://pubmed.ncbi.nlm.nih.gov/' + c.pmid + '/'}
                  >
                    PubMed <ArrowUpRight />
                  </a>
                </>
              )}
              <small>
                {' '}
                ·{' '}
                {c.evidence === 'Directory'
                  ? 'Directory listing'
                  : c.kind === 'Report'
                    ? 'Source report only'
                    : c.evidence === 'Biography'
                      ? 'Biographical source'
                      : c.evidence === 'Publication'
                        ? 'Publication metadata'
                        : 'Reviewed source'}{' '}
                · {when(c.captured)}
              </small>
              {editable && (
                <button className="quiet edit" onClick={() => setReport(report === i ? -1 : i)}>
                  Correct
                </button>
              )}
              {editable && report === i && (
                <form
                  className="form"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (
                      await change({
                        action: 'correct',
                        id,
                        index: i,
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                      })
                    )
                      setReport(-1)
                  }}
                >
                  <textarea name="detail" required defaultValue={c.detail} />
                  <input required name="url" type="url" defaultValue={c.url} />
                  <button className="primary">Save correction</button>
                </form>
              )}
            </div>
          ))}
        {linked.length > 0 && (
          <>
            <h3 className="lined">
              Connected people <small>{linked.length}</small>
            </h3>
            {linked.slice(0, details ? undefined : 5).map((q) => (
              <button className="mini-person" key={q.id} onClick={() => open(q.id)}>
                <Avatar p={q} size={30} />
                <span>
                  {q.name}
                  <small>{branches.find((b) => b.people.some((x) => x.id === q.id))?.title}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
            {linked.length > 5 && (
              <button className="text" onClick={() => detail(!details)}>
                {details ? 'Show fewer' : 'Show all ' + linked.length}
              </button>
            )}
          </>
        )}
        <button className="text profile-add-lead" onClick={() => setTip(!tip)}>
          <Plus />
          Add lead
        </button>
        {tip && <NewLead change={change} id={id} done={() => setTip(false)} />}
        <PhotoCredit photo={p.photo} />
        <button
          className="danger text"
          onClick={async () => {
            if (
              confirm(
                'Hide this profile from the local research index? You can restore it under Coverage.'
              ) &&
              (await change({ action: 'remove', id }))
            )
              close()
          }}
        >
          Hide profile
        </button>
      </div>
    </Modal>
  )
}
function NewLead({ change, id, done }: { change: Change; id?: string; done: () => void }) {
  return (
    <form
      className="form add-lead"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          await change({ action: 'tip', id, ...Object.fromEntries(new FormData(e.currentTarget)) })
        )
          done()
      }}
    >
      <label>
        Public source
        <input name="url" required type="url" placeholder="https://…" />
      </label>
      <label>
        What changed?
        <textarea
          required
          name="text"
          placeholder="Summarize the report and attribute the claim."
        />
      </label>
      <button className="primary">Add to inbox</button>
    </form>
  )
}
function Verify({ change, lead }: { change: Change; lead: Lead }) {
  const [typed, edit] = useState(''),
    [list, results] = useState<Row[]>([])
  useEffect(() => {
    if (!typed) return
    const ac = new AbortController()
    api('search', { q: typed, limit: 8 }, ac.signal)
      .then((h) => results(h.rows))
      .catch(() => {})
    return () => ac.abort()
  }, [typed])
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        change({
          action: 'review',
          id: lead.id,
          ...Object.fromEntries(new FormData(e.currentTarget)),
        })
      }}
    >
      <p>
        Confirm only with a second, independent source. The headline will be added to the selected
        person’s timeline.
      </p>
      {!lead.person && (
        <>
          <input
            placeholder="Find the person…"
            required
            value={typed}
            onChange={(e) => edit(e.target.value)}
          />
          <select required name="person">
            <option value="">Select a person</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.org}
              </option>
            ))}
          </select>
        </>
      )}
      <input required type="date" name="date" aria-label="Event date" max={dateInLA()} />
      <input required type="url" name="proof" placeholder="Corroborating source URL" />
      <button className="primary">Confirm update</button>
    </form>
  )
}
export function Whispers({
  departures,
  fromSource,
  stats,
  trigger,
  saved,
  change,
  open,
  watch,
}: {
  saved: Saved
  change: Change
  open: (id: string, ids?: string[]) => void
  watch: Row[]
  departures?: boolean
  fromSource: boolean
  stats?: Stats
  trigger?: () => void
}) {
  const clipId = /^#whispers\/(signal-[a-f0-9]{32})$/.exec(location.hash)?.[1]
  const clip = clipId
    ? saved.leads.find((l) => l.source === 'Private' && l.id === clipId)
    : undefined
  const [source, sourceSet] = useState(
      clip ? 'Private tips' : fromSource ? 'ArfurGrok' : 'All sources'
    ),
    [term, type] = useState(clip?.url || ''),
    [move, show] = useState(departures ? 'Departures' : 'All moves'),
    [cap, more] = useState(40)
  const feed = stats?.signals
  const [status, select] = useState('open'),
    [form, create] = useState(false),
    [review, verify] = useState('')
  const watched = new Set(watch.map((p) => p.id))
  const items = saved.leads
    .filter(
      (l) =>
        (source === 'All sources' ||
          (source === 'Private tips'
            ? l.source === 'Private'
            : source === 'ArfurGrok'
              ? l.source === 'ArfurGrok'
              : l.source !== 'ArfurGrok' && l.source !== 'Private')) &&
        (move === 'All moves' ||
          (move === 'Departures' ? l.move?.from : move === 'Arrivals' ? l.move?.to : l.notice)) &&
        [l.text, l.move?.handle, l.source, l.url]
          .join(' ')
          .toLowerCase()
          .includes(term.trim().replace(/^@/, '').toLowerCase())
    )
    .filter((l) =>
      status === 'watching'
        ? l.status === 'open' && !!l.person && watched.has(l.person)
        : status === l.status
    )
    .sort((a, b) => (b.published || b.observed).localeCompare(a.published || a.observed))
  return (
    <div className="page">
      <div className="page-title">
        <h1>Whispers</h1>
        <button className="primary" onClick={() => create(!form)}>
          <Plus />
          Add lead
        </button>
      </div>
      <p>Public reports and private tips stay here until you confirm them.</p>
      {feed && (
        <section className="signal-source">
          <a href="https://x.com/ArfurGrok" target="_blank" rel="noreferrer">
            @ArfurGrok <ArrowUpRight />
          </a>
          <strong>{feed.count} posts indexed</strong>
          <span>
            {feed.reports} move reports · {feed.people} people · {feed.notices}{' '}
            {feed.notices === 1 ? 'notice' : 'notices'}
          </span>
          {feed.checked !== feed.lastSuccess && (
            <span>Last attempt {sourceTime(feed.checked)}</span>
          )}
          {feed.lastSuccess && <span>Last success {sourceTime(feed.lastSuccess)}</span>}
          {trigger && (<button className="text" disabled={stats?.refresh?.running} onClick={trigger}>
            <RefreshCw />
            {stats?.refresh?.running ? 'Checking…' : 'Refresh'}
          </button>)}
          {feed.reported ? (
            <span>
              X showed {feed.reported} posts{feed.reportedAt ? ' on ' + when(feed.reportedAt) : ''}.
            </span>
          ) : null}
          {!!feed.errors?.length && (
            <span>
              Unavailable on last check · {feed.errors.join(', ')}. Prior records retained.
            </span>
          )}
        </section>
      )}
      {form && <NewLead done={() => create(false)} change={change} />}
      <div className="tabs">
        {['open', 'watching', 'verified', 'dismissed'].map((x, i) => (
          <button key={x} onClick={() => select(x)} className={x === status ? 'chosen' : ''}>
            {['Inbox', 'Watching', 'Verified', 'Dismissed'][i]}
          </button>
        ))}
      </div>
      <div className="feed-filters">
        <label className="net-find">
          <Search />
          <input
            aria-label="Filter whispers"
            type="search"
            placeholder="Name, handle or company…"
            value={term}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <select
          aria-label="Whisper source"
          value={source}
          onChange={(e) => sourceSet(e.target.value)}
        >
          <option>All sources</option>
          <option>ArfurGrok</option>
          <option>Private tips</option>
          <option>Other sources</option>
        </select>
        <select aria-label="Move type" value={move} onChange={(e) => show(e.target.value)}>
          <option>All moves</option>
          <option>Arrivals</option>
          <option>Departures</option>
          <option>Corrections &amp; notices</option>
        </select>
        <small>{items.length} results</small>
      </div>
      {items.length === 0 && (
        <p className="blank">
          {status === 'watching'
            ? 'No matching open leads linked to people you watch.'
            : 'No ' + status + ' leads.'}
        </p>
      )}
      {items.slice(0, cap).map((l) =>
        l.move && l.person ? (
          <div key={l.id} className="live-report">
            <button
              className="subject"
              onClick={() =>
                open(l.person!, [
                  ...new Set(items.flatMap((item) => (item.person ? [item.person] : []))),
                ])
              }
            >
              <Avatar p={{ name: l.move.name }} size={35} />
              <span>
                <b>{l.move.name}</b>
                <MoveLine lead={l} />
              </span>
            </button>
            <time>{when(l.published!)}</time>
            <a href={l.url} target="_blank" rel="noreferrer">
              @ArfurGrok <ArrowUpRight />
            </a>
            {l.status === 'open' ? (
              <>
                <button className="text" onClick={() => verify(review === l.id ? '' : l.id)}>
                  Review
                </button>
                <button
                  className="text quiet"
                  onClick={() => change({ action: 'review', id: l.id })}
                >
                  Dismiss
                </button>
              </>
            ) : (
              <>
                {l.status === 'verified' && (
                  <a href={l.proof} target="_blank" rel="noreferrer">
                    Confirmation ↗
                  </a>
                )}
                <button
                  className="text"
                  onClick={() => change({ action: 'review', id: l.id, reopen: true })}
                >
                  Return to inbox
                </button>
              </>
            )}
            {review === l.id && l.status === 'open' && <Verify lead={l} change={change} />}
          </div>
        ) : (
          <div key={l.id} className="lead">
            <div className="eyebrow">
              {l.source === 'Private' ? 'Private tip · ' : ''}
              {l.status === 'open' ? (l.notice ? 'Notice' : 'Unverified') : l.status}
              {l.published ? ' · Published ' + when(l.published) : ''} · Found {when(l.observed)}
            </div>
            <h3>{l.text}</h3>
            <a href={l.url} rel="noreferrer" target="_blank">
              {new URL(l.url).hostname} <ArrowUpRight />
            </a>
            {l.proof && l.status === 'verified' && (
              <a href={l.proof} target="_blank" rel="noreferrer">
                Confirmation <ArrowUpRight />
              </a>
            )}
            <div className="actions">
              {l.person && (
                <button className="outline" onClick={() => open(l.person!)}>
                  View profile
                </button>
              )}
              {status === 'open' || status === 'watching' ? (
                <>
                  {!l.notice && (
                    <button className="outline" onClick={() => verify(review === l.id ? '' : l.id)}>
                      Review
                    </button>
                  )}
                  <button
                    className="text quiet"
                    onClick={() => change({ action: 'review', id: l.id })}
                  >
                    Dismiss
                  </button>
                </>
              ) : (
                <button
                  className="text"
                  onClick={() => change({ action: 'review', id: l.id, reopen: true })}
                >
                  Return to inbox
                </button>
              )}
            </div>
            {review === l.id && l.status === 'open' && <Verify lead={l} change={change} />}
          </div>
        )
      )}
      {items.length > cap && (
        <button className="outline" onClick={() => more(cap + 40)}>
          Load more · {items.length - cap} remaining
        </button>
      )}
    </div>
  )
}
export function Library({
  saved,
  tab,
  pick,
  change,
  people,
  open,
  apply,
}: {
  saved: Saved
  change: Change
  people: Row[]
  tab: string
  pick: (value: string) => void
  open: (id: string) => void
  apply: (f: Filters) => void
}) {
  const [undoing, undo] = useState('')
  const today = dateInLA()
  const filters = ['All saved', 'Follow-ups', 'Watching', 'Notes', 'Passed']
  const lists = [
    ...new Set(
      Object.values(saved.marks)
        .map((m) => m.list)
        .filter((l): l is string => !!l)
    ),
  ]
  const tabs = [
    ...filters.map((key) => ({ key, label: key })),
    ...lists.map((list) => ({
      key: 'list:' + list,
      label: filters.includes(list) ? list + ' · Shortlist' : list,
    })),
  ]
  const list = tabs.some((t) => t.key === tab) ? tab : 'All saved'
  const shown = people
    .filter((p) => {
      const m = saved.marks[p.id]
      if (!m) return false
      switch (list) {
        case 'All saved':
          return inLibrary(m)
        case 'Follow-ups':
          return m.followUp
        case 'Watching':
          return m.watch
        case 'Notes':
          return m.note
        case 'Passed':
          return m.passed
        default:
          return 'list:' + m.list === list && !!m.list
      }
    })
    .sort((a, b) => {
      const aDay = saved.marks[a.id].followUp || '9999-12-31'
      const bDay = saved.marks[b.id].followUp || '9999-12-31'
      return aDay.localeCompare(bDay) || a.name.localeCompare(b.name)
    })
  return (
    <div className="page">
      <h1>Saved</h1>
      <p>Private notes, shortlists and follow-ups.</p>
      {!!Object.keys(saved.views).length && <h3 className="lined">Saved views</h3>}
      {Object.entries(saved.views).map(([name, f]) => (
        <div className="library-row" key={name}>
          <button onClick={() => apply(f)}>
            <Search />
            <b>{name}</b>{' '}
            <small>
              {f.mode} · {f.q || f.sector || 'All frontiers'}
            </small>
          </button>
          <button
            aria-label={'Remove ' + name}
            onClick={() => change({ action: 'view', id: name })}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <div className="tabs saved-tabs">
        {tabs.map(({ key, label }) => (
          <button
            onClick={() => pick(key)}
            key={key}
            aria-pressed={key === list}
            className={key === list ? 'chosen' : ''}
          >
            {label}
          </button>
        ))}
      </div>
      {!shown.length && (
        <p>
          {list === 'Passed'
            ? 'People you pass on in Brief appear here. You can undo a pass at any time.'
            : list === 'Follow-ups'
              ? 'Choose Follow up on a profile to bring it back to Brief when due.'
              : list === 'Watching'
                ? 'Watch a profile to see its updates in Brief.'
                : list === 'Notes'
                  ? 'Add a private note on any profile to see it here.'
                  : 'Save a person or add a private note from their profile.'}
        </p>
      )}
      {shown.map((p) => {
        const m = saved.marks[p.id]
        return (
          <div className="saved-person" key={p.id}>
            <button className="mini-person" onClick={() => open(p.id)}>
              <Avatar p={p} size={40} />
              <span>
                {p.name}
                <small>
                  {p.org} · {m.note || p.role}
                </small>
                {p.workPreview && <small className="saved-work">{p.workPreview}</small>}
                {m.followUp && (
                  <small className={m.followUp <= today ? 'due' : 'upcoming'}>
                    {followUpLabel(m.followUp, today)}
                  </small>
                )}
              </span>
              <ChevronRight />
            </button>
            {list === 'Passed' && (
              <button
                className="text"
                disabled={!!undoing}
                aria-label={'Undo pass for ' + p.name}
                onClick={async () => {
                  undo(p.id)
                  await change({ action: 'mark', id: p.id, passed: false })
                  undo('')
                }}
              >
                {undoing === p.id ? 'Restoring…' : 'Undo pass'}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function sourceTime(value: string) {
  if (!value || value.length <= 10) return when(value)
  return new Date(value).toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Los_Angeles',
    timeZoneName: 'short',
  })
}

export function Coverage({
  stats: s,
  select,
  trigger,
  change,
}: {
  stats: Stats
  select: (id: string) => void
  trigger?: () => void
  change: Change
}) {
  const [audit, review] = useState<any>(null)
  useEffect(() => {
    api('audit').then(review)
  }, [s.version])
  const r = s.refresh
  const successes = Object.entries<string>(r?.sourceSuccess || {}).sort(([a], [b]) =>
    a.localeCompare(b)
  )
  return (
    <div className="page coverage">
      <div className="page-title">
        <h1>Coverage</h1>
        {trigger && (<button className="outline" onClick={trigger} disabled={r?.running}>
          <RefreshCw className={r?.running ? 'spin' : ''} />
          Refresh
        </button>)}
      </div>
      <p>
        {count(s.people)} people · {count(s.orgs)} organizations · {count(s.works)} works ·{' '}
        {s.semantic ? 'Semantic index ready' : 'Keyword index ready'}
      </p>
      <div className="refresh-summary">
        {r ? (
          <>
            <b>
              {r.running
                ? 'Refreshing'
                : r.finished && !r.checked
                  ? 'No source succeeded'
                  : r.errors?.length
                    ? 'Partial refresh'
                    : 'Last refresh'}{' '}
              · {sourceTime(r.finished || r.started)}
            </b>
            <p>
              {r.checked === 1 ? '1 successful check' : (r.checked || 0) + ' successful checks'} ·{' '}
              {r.added || 0} new profiles · {r.updated || 0} updated · {r.tips || 0} new leads
              {typeof r.roles === 'number' && ' · ' + r.roles + ' role pages sampled'}
            </p>
            {r.lastSuccess && <p>Latest successful check · {sourceTime(r.lastSuccess)}</p>}
            {s.backup && <p>Private backup verified {when(s.backup)} · 30-day retention</p>}
            {!!r.errors?.length && (
              <details>
                <summary>
                  {r.errors.length === 1 ? '1 check issue' : r.errors.length + ' check issues'}
                </summary>
                {r.errors.map((e: string, i: number) => (
                  <small key={i}>{e}</small>
                ))}
              </details>
            )}
            {!!successes.length && (
              <details>
                <summary>Last successful checks by source</summary>
                <dl className="source-success">
                  {successes.map(([source, date]) => (
                    <div key={source}>
                      <dt>{source}</dt>
                      <dd>{sourceTime(date)}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </>
        ) : (
          <p>First refresh pending</p>
        )}
      </div>
      <p>Depth counts organizations where two or more people share a team or publication.</p>
      <div className="coverage-row legend">
        <span>Frontier</span>
        <span>Shapers</span>
        <span>People</span>
        <span>Depth</span>
      </div>
      {s.sectors.map((v) => (
        <details key={v.id}>
          <summary className="coverage-row">
            <b>{v.name}</b>
            <span>{v.shapers}</span>
            <span>{v.n}</span>
            <span>{v.deep}</span>
          </summary>
          <div className="coverage-info">
            <p>{v.labels.join(' · ')}</p>
            <p>Examples include {v.examples.join(', ')}.</p>
            <button className="text" onClick={() => select(v.id)}>
              Explore <ArrowUpRight />
            </button>
          </div>
        </details>
      ))}
      <h3 className="lined">Source coverage</h3>
      <p>
        Portfolio snapshot from {when(s.updated)}. Sector labels overlap. Private investments,
        complete reporting lines, and current employment are often unavailable. New publications are
        sampled daily. Public mentions require review.
      </p>
      {s.sources.map((f) => (
        <div className="source" key={f.name}>
          <a href={f.url} target="_blank" rel="noreferrer">
            {f.name} <ArrowUpRight />
          </a>
          <p>{f.note}</p>
        </div>
      ))}
      <h3 className="lined">Identity review</h3>
      <p>
        Keep matching names separate until you verify their affiliations and work. The first record
        becomes the primary profile.
      </p>
      {audit?.duplicates.map((d: any) => (
        <Duplicate key={d.ids} d={d} change={change} />
      ))}
      {audit?.merges.map((m: any) => (
        <button
          key={m.id}
          className="text audit"
          onClick={() => change({ action: 'undo', id: m.id })}
        >
          Undo merge of {m.id} into {m.target}
        </button>
      ))}
      {audit?.edits.map((id: string) => (
        <button className="text audit" key={id} onClick={() => change({ action: 'restore', id })}>
          Restore original profile · {id}
        </button>
      ))}
    </div>
  )
}
function Duplicate({ d, change }: { d: any; change: Change }) {
  const [items, load] = useState<Profile[]>([])
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) api('neighborhood', { ids: d.ids.split(',') }).then(load)
      }}
    >
      <summary>{d.name}</summary>
      {items.map(({ person: p }, i) => (
        <div key={p.id} className="claim">
          <b>{p.org}</b>{' '}
          <a href={p.claims[0].url} target="_blank" rel="noreferrer">
            {p.claims[0].title} ↗
          </a>
          {i > 0 && (
            <button
              className="text"
              onClick={() =>
                confirm('Combine these records?') &&
                change({ action: 'merge', id: p.id, target: items[0].person.id })
              }
            >
              <GitMerge />
              Merge into {items[0].person.org}
            </button>
          )}
        </div>
      ))}
    </details>
  )
}

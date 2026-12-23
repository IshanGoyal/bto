import { useState } from 'react'
import { Bell, Bookmark, CalendarClock, Network } from 'lucide-react'
import { dateInLA } from './daily'
import type { Change } from './Panels'
import { when } from './shared'
import type { Mark } from './types'

type Notes = Pick<Mark, 'note' | 'list'>
type Draft = { base: Notes; patch: Notes }

// Profile navigation unmounts the drawer. Keep unfinished text only in this
// signed-in tab, separate from workspace data and from other people's drafts.
const drafts = new Map<string, Draft>()
function warnOnReload(e: BeforeUnloadEvent) {
  e.preventDefault()
  e.returnValue = true
}
function clearDrafts() {
  drafts.clear()
  window.removeEventListener('beforeunload', warnOnReload)
  window.removeEventListener('bto:expired', clearDrafts)
}
function remember(id: string, draft?: Draft) {
  if (draft) {
    drafts.set(id, draft)
    window.addEventListener('beforeunload', warnOnReload)
    window.addEventListener('bto:expired', clearDrafts)
  } else {
    drafts.delete(id)
    if (!drafts.size) clearDrafts()
  }
}

export function followUpLabel(day: string, today: string) {
  if (day === today) return 'Due today'
  return (day < today ? 'Overdue · ' : 'Follow up · ') + when(day)
}

export function ProfileActions({
  id,
  mark,
  change,
  dive,
}: {
  id: string
  mark: Mark
  change: Change
  dive: (id: string) => void
}) {
  const [draft, setDraft] = useState(() => drafts.get(id))
  const [editing, edit] = useState(!!draft)
  const [dateBase, schedule] = useState<string | null>(null)
  const scheduling = dateBase !== null
  const dateChanged = scheduling && dateBase !== (mark.followUp || '')
  const [busy, saving] = useState(false)
  const [failed, fail] = useState(false)
  const today = dateInLA()
  const conflict =
    draft &&
    (['note', 'list'] as const).some(
      (key) =>
        draft.patch[key] !== undefined &&
        (mark[key] || '') !== draft.base[key] &&
        (mark[key] || '') !== draft.patch[key]
    )

  function update(field: keyof Notes, value: string) {
    const base = { ...draft?.base }
    const patch = { ...draft?.patch }
    if (value === (mark[field] || '')) {
      delete patch[field]
      delete base[field]
    } else {
      base[field] ??= mark[field] || ''
      patch[field] = value
    }
    const next = Object.keys(patch).length ? { base, patch } : undefined
    remember(id, next)
    setDraft(next)
  }
  function reset() {
    // A different drawer may have been opened while an earlier save was pending.
    if (drafts.get(id) === draft) remember(id)
    setDraft(undefined)
    edit(false)
  }
  async function save(patch: Mark, expected?: Pick<Mark, 'note' | 'list' | 'followUp'>) {
    saving(true)
    fail(false)
    try {
      const ok = await change({ action: 'mark', id, ...patch, expected })
      fail(!ok)
      return ok
    } finally {
      saving(false)
    }
  }
  async function setDate(followUp: string) {
    if (dateBase !== null && !dateChanged && (await save({ followUp }, { followUp: dateBase })))
      schedule(null)
  }

  return (
    <section className="profile-actions" aria-label="Private workspace">
      <div className="actions">
        <button className="primary" onClick={() => dive(id)}>
          <Network />
          Explore
        </button>
        <button
          className="outline"
          disabled={busy}
          aria-pressed={!!mark.pinned}
          onClick={() => save({ pinned: !mark.pinned })}
        >
          <Bookmark fill={mark.pinned ? 'currentColor' : 'none'} />
          {mark.pinned ? 'Saved' : 'Save'}
        </button>
        <button
          className={'outline ' + (mark.watch ? 'active' : '')}
          disabled={busy}
          aria-pressed={!!mark.watch}
          onClick={() => save({ watch: !mark.watch })}
        >
          <Bell />
          {mark.watch ? 'Watching' : 'Watch'}
        </button>
        {mark.passed && (
          <button className="text" disabled={busy} onClick={() => save({ passed: false })}>
            Undo pass
          </button>
        )}
      </div>
      <div className="profile-private">
        <button
          className="text"
          aria-expanded={scheduling}
          title={mark.followUp ? 'Reschedule or clear follow-up' : 'Choose a follow-up date'}
          disabled={busy}
          onClick={() => schedule(scheduling ? null : mark.followUp || '')}
        >
          <CalendarClock /> {mark.followUp ? followUpLabel(mark.followUp, today) : 'Follow up'}
        </button>
        {mark.list && <small>{mark.list}</small>}
      </div>
      {scheduling && (
        <form
          className="form profile-date"
          onSubmit={async (e) => {
            e.preventDefault()
            await setDate(String(new FormData(e.currentTarget).get('day')))
          }}
        >
          <label>
            Follow-up date · Pacific time
            <input
              name="day"
              type="date"
              aria-label="Follow-up date"
              required
              min={today}
              max="9999-12-31"
              defaultValue={dateBase > today ? dateBase : today}
            />
          </label>
          {dateChanged && (
            <small role="alert">
              This follow-up changed elsewhere. Cancel and reopen to use the latest date.
            </small>
          )}
          <div className="actions">
            <button className="outline" disabled={busy || dateChanged}>
              {mark.followUp ? 'Reschedule' : 'Schedule'}
            </button>
            {mark.followUp && (
              <button
                className="text"
                type="button"
                disabled={busy || dateChanged}
                onClick={() => setDate('')}
              >
                Clear follow-up
              </button>
            )}
            <button
              className="text quiet"
              type="button"
              disabled={busy}
              onClick={() => schedule(null)}
            >
              Cancel
            </button>
          </div>
          <small>Appears in Brief when due and in Saved under Follow-ups.</small>
        </form>
      )}
      <form
        className="form profile-notes"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!draft) return
          const expected: Notes = {}
          const patch: Notes = {}
          for (const key of ['note', 'list'] as const) {
            const latest = mark[key] || ''
            if (draft.patch[key] === undefined || draft.patch[key] === latest) continue
            expected[key] = conflict ? latest : draft.base[key]
            patch[key] = draft.patch[key]
          }
          if (!Object.keys(patch).length || (await save(patch, expected))) reset()
        }}
      >
        <textarea
          aria-label="Private notes"
          placeholder="Private notes…"
          rows={editing ? 4 : 1}
          maxLength={5000}
          readOnly={busy}
          value={draft?.patch.note ?? mark.note ?? ''}
          onFocus={() => edit(true)}
          onChange={(e) => update('note', e.target.value)}
        />
        {editing && (
          <>
            <input
              aria-label="Shortlist name"
              placeholder="Shortlist name"
              maxLength={80}
              readOnly={busy}
              value={draft?.patch.list ?? mark.list ?? ''}
              onChange={(e) => update('list', e.target.value)}
            />
            {draft?.patch.note?.length === 5000 && (
              <small role="alert">Note limit reached · 5,000 characters</small>
            )}
            {draft?.patch.list?.length === 80 && (
              <small role="alert">Shortlist name limit reached · 80 characters</small>
            )}
            {conflict ? (
              <small role="alert">
                The saved version changed elsewhere. Replace it with this draft or discard the draft
                to load the latest version.
              </small>
            ) : (
              draft && <small role="status">Unsaved draft in this tab</small>
            )}
            <div className="actions">
              <button className="outline" disabled={!draft || busy}>
                {conflict ? 'Replace saved notes' : 'Save notes'}
              </button>
              <button type="button" className="text quiet" disabled={busy} onClick={reset}>
                {draft ? 'Discard draft' : 'Cancel'}
              </button>
            </div>
          </>
        )}
      </form>
      {failed && !conflict && !dateChanged && (
        <small role="alert">Couldn’t save. Your changes are still here. Try again.</small>
      )}
    </section>
  )
}

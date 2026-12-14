import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, Search } from 'lucide-react'
import { api, count } from './shared'
import { session } from './Access'
import type { ProgramDirectory } from './types'
import { reconcileAccounts, type Account } from './accounts'

export function ProgramLists({
  directory,
  open,
}: {
  directory: ProgramDirectory
  open: (id: string) => void
}) {
  const [rows, setRows] = useState<Account[]>([]),
    [q, query] = useState(''),
    [list, filter] = useState(''),
    [message, say] = useState(''),
    [raw, edit] = useState(''),
    [loading, setLoading] = useState(true),
    [expanded, toggle] = useState(() => window.matchMedia('(min-width: 941px)').matches),
    [preview, setPreview] = useState(false),
    [error, fail] = useState(false)
  const sources = new Map(
    directory.related.filter((s) => s.owner).map((s) => [s.url.split('/')[5], s])
  )
  const get = () =>
    api<Account[]>('program-lists')
      .then(setRows)
      .catch(() => fail(true))
      .finally(() => setLoading(false))
  useEffect(() => {
    void get()
  }, [])
  const visible = rows.filter(
    (r) =>
      (!list || (list === 'multiple' ? r.sources.length > 1 : r.sources.includes(list))) &&
      q
        .toLowerCase()
        .split(/\s+/)
        .every((t) =>
          [r.name, '@' + r.handle, ...r.sources.map((s) => sources.get(s)?.name)]
            .join(' ')
            .toLowerCase()
            .includes(t)
        )
  )
  const memberships = rows.reduce((n, r) => n + r.sources.length, 0)
  const total = [...sources.values()].reduce((n, s) => n + (s.count || 0), 0)
  const [cap, limit] = useState(60)
  async function review(save = false) {
    setPreview(false)
    try {
      const items = reconcileAccounts(JSON.parse(raw), new Set(sources.keys()))
      if (save) {
        const result = await api('program-lists/import', { accounts: items })
        setRows(result)
        edit('')
        say(count(result.length) + ' unique accounts saved in this local workspace.')
      } else {
        setPreview(true)
        say(
          count(items.length) +
            ' unique accounts across ' +
            count(items.reduce((n, r) => n + r.sources.length, 0)) +
            ' memberships. Existing handles will keep all sources.'
        )
      }
    } catch (e) {
      say(e instanceof SyntaxError ? 'Check the JSON format.' : (e as Error).message)
    }
  }
  return (
    <div className="net-grid">
      <div className="net-list">
        {!session.cloud && (
          <details className="list-import">
            <summary>Import list memberships</summary>
            <p>
              Paste a JSON array with name, handle and sources (X list IDs as strings). Matches
              combine by handle and preserve each source. This updates the local directory only.
            </p>
            <textarea
              aria-label="List membership JSON"
              value={raw}
              onChange={(e) => {
                edit(e.target.value)
                setPreview(false)
                say('')
              }}
            />
            <div className="actions">
              <button className="outline" disabled={!raw} onClick={() => review()}>
                Preview matches
              </button>
              <button className="primary" disabled={!preview} onClick={() => review(true)}>
                Import accounts
              </button>
            </div>
            <p role="status">{message}</p>
          </details>
        )}
        <div className="net-tools">
          <label className="net-find">
            <Search />
            <input
              aria-label="Search program accounts"
              placeholder="Name, @handle or program…"
              value={q}
              onChange={(e) => {
                query(e.target.value)
                limit(60)
              }}
            />
          </label>
          <select
            className="net-saved"
            aria-label="Select program list"
            value={list}
            onChange={(e) => {
              filter(e.target.value)
              limit(60)
            }}
          >
            <option value="">All lists</option>
            <option value="multiple">On multiple lists</option>
            {[...sources].map(([id, s]) => (
              <option key={id} value={id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        {loading ? (
          <p className="blank" role="status">
            Loading accounts…
          </p>
        ) : (
          !error && (
            <p className="list-caption">
              {count(visible.length)} {visible.length === 1 ? 'account' : 'accounts'}{' '}
              <span>Source lists</span>
            </p>
          )
        )}
        {error ? (
          <p className="blank">Unable to load accounts.</p>
        ) : (
          !loading &&
          !visible.length && (
            <p className="blank">
              {rows.length ? 'No matching accounts.' : 'No accounts imported.'}
            </p>
          )
        )}
        {visible.slice(0, cap).map((r) => (
          <article className="program-account" key={r.handle}>
            <div>
              {r.person ? (
                <button className="text" onClick={() => open(r.person!)}>
                  {r.name}
                </button>
              ) : (
                <b>{r.name}</b>
              )}
              <a href={'https://x.com/' + r.handle} target="_blank" rel="noreferrer">
                @{r.handle} <ArrowUpRight />
              </a>
            </div>
            <div className="net-chips">
              {r.sources.map((id) => (
                <a
                  className="work-tag"
                  key={id}
                  href={sources.get(id)?.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {sources.get(id)?.name}
                </a>
              ))}
            </div>
          </article>
        ))}
        {visible.length > cap && (
          <button className="outline" onClick={() => limit(cap + 60)}>
            Show more accounts
          </button>
        )}
      </div>
      {!error && !loading && (
        <aside className="net-rail program-rail">
          <button className="rail-head" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
            List coverage <ChevronDown />
          </button>
          {expanded && (
            <>
              <p className="rail-intro">
                {count(memberships)} of {count(total)} memberships visible on X.{' '}
                {count(memberships - rows.length)} repeat entries combined by handle.
              </p>
              {[...sources].map(([id, s]) => (
                <a href={s.url} key={id} className="source-item" target="_blank" rel="noreferrer">
                  <span>
                    {s.name}
                    <small>@{s.owner}</small>
                  </span>
                  {rows.filter((r) => r.sources.includes(id)).length} / {s.count}
                  <ArrowUpRight />
                </a>
              ))}
              <p className="rail-intro">
                List membership alone does not establish participation, employment or collaboration.
              </p>
            </>
          )}
        </aside>
      )}
    </div>
  )
}

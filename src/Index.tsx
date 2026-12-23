import { useState, useRef, useLayoutEffect } from 'react'
import {
    Bookmark, Check,
    ArrowUpDown, Columns3,
    Group
} from 'lucide-react'
import type { Row, Filters, Saved } from './types'
import { Avatar, when, count } from './shared'
type Props = {
  rows: Row[]
  total: number
  more: () => void
  open: (id: string) => void
  filters: Filters
  set: (v: Partial<Filters>) => void
  marks: Saved['marks']
  pin: (id: string) => void
  compare: string[]
  choose: (ids: string[]) => void
  compareNow: () => void
}
const columns = ['Organization', 'Role', 'Contribution', 'Skills', 'Evidence', 'Latest']
export default function Index({
  rows,
  total,
  more,
  open,
  filters: f,
  set,
  marks,
  pin,
  compare,
  choose,
  compareNow,
}: Props) {
  const [dropdown, show] = useState(false),
    [offset, move] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = 0
    move(0)
  }, [f.q, f.sector, f.sort, f.group, f.kind, f.only, f.org, f.skill])
  const value = (p: Row, key: string) =>
    key === 'Organization'
      ? p.org
      : key === 'Role'
        ? p.role
        : key === 'Type'
          ? p.kind
          : key === 'Contribution'
            ? p.match || p.reason
            : key === 'Evidence'
              ? String(p.count)
              : key === 'Skills'
                ? p.skills.join(' · ')
                : key === 'Latest'
                  ? when(p.latest)
                  : p.name
  const start = Math.max(0, Math.floor(offset / 70) - 6),
    tail = Math.min(rows.length, start + 40)
  const fields = columns.filter((c) => f.cols.includes(c))
  return (
    <div className="index">
      <div className="index-tools">
        <span>{count(total)} people</span>
        {compare.length > 0 && (
          <button className="text" disabled={compare.length < 2} onClick={compareNow}>
            Compare ({compare.length})
          </button>
        )}
        <div className="spring" />
        <label>
          <ArrowUpDown />
          <select
            aria-label="Sort by"
            value={f.sort}
            onChange={(e) => set({ sort: e.target.value })}
          >
            {['Relevance', 'Name', 'Organization', 'Evidence', 'Newest'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          <Group />
          <select
            value={f.group}
            aria-label="Group by"
            onChange={(e) => set({ group: e.target.value })}
          >
            <option value="None">Group</option>
            {['Organization', 'Type', 'Role'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button onClick={() => show(!dropdown)}>
          <Columns3 />
          Columns
        </button>
        {dropdown && (
          <>
            <div className="dismiss" onClick={() => show(false)} />
            <div className="popover">
              {columns.map((c) => (
                <button
                  key={c}
                  onClick={() =>
                    set({
                      cols: f.cols.includes(c) ? f.cols.filter((k) => k !== c) : [...f.cols, c],
                    })
                  }
                >
                  {c}
                  {f.cols.includes(c) && <Check />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div
        className="tablewrap"
        ref={box}
        onScroll={(e) => {
          move(e.currentTarget.scrollTop)
          if (
            e.currentTarget.scrollHeight -
              e.currentTarget.scrollTop -
              e.currentTarget.clientHeight <
              450 &&
            total > rows.length
          )
            more()
        }}
      >
        <table className="records" data-result={f.q}>
          <colgroup>
            <col style={{ width: 42 }} />
            <col style={{ width: 212 }} />
            {fields.map((c) => (
              <col
                key={c}
                style={{
                  width:
                    c === 'Contribution' ? 300 : c === 'Evidence' ? 90 : c === 'Latest' ? 126 : 162,
                }}
              />
            ))}
            <col style={{ width: 50 }} />
          </colgroup>
          <thead>
            <tr>
              <th />
              <th>Name</th>
              {fields.map((c) => (
                <th key={c}>{c}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {start > 0 && (
              <tr style={{ height: start * 70 }}>
                <td colSpan={8} />
              </tr>
            )}
            {rows.slice(start, tail).map((p, i) => (
              <tr
                key={p.id}
                className={
                  (f.focus === p.id ? 'focused ' : '') +
                  (f.group !== 'None' &&
                  (!i || value(rows[start + i - 1], f.group) !== value(p, f.group))
                    ? 'grouped'
                    : '')
                }
                onClick={() => open(p.id)}
              >
                <td onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={'Compare ' + p.name}
                    checked={compare.includes(p.id)}
                    disabled={!compare.includes(p.id) && compare.length >= 4}
                    onChange={() =>
                      choose(
                        compare.includes(p.id)
                          ? compare.filter((id) => id !== p.id)
                          : [...compare, p.id]
                      )
                    }
                  />
                </td>
                <td>
                  <button className="identity">
                    <Avatar p={p} size={32} />
                    <span>
                      {p.name}
                      {p.missing ? <small title={'No indexed match for ' + p.missing.join(', ')}>Partial · Missing {p.missing.join(', ')}</small> : f.group !== 'None' && <small>{value(p, f.group)}</small>}
                    </span>
                  </button>
                </td>
                {fields.map((c) => (
                  <td key={c}>
                    <span title={value(p, c)}>{value(p, c) || '—'}</span>
                  </td>
                ))}
                <td>
                  <button
                    className="icon"
                    aria-label={'Save ' + p.name}
                    onClick={(e) => {
                      e.stopPropagation()
                      pin(p.id)
                    }}
                  >
                    <Bookmark fill={marks[p.id]?.pinned ? 'currentColor' : 'none'} />
                  </button>
                </td>
              </tr>
            ))}
            {tail < rows.length && (
              <tr style={{ height: (rows.length - tail) * 70 }}>
                <td colSpan={8} />
              </tr>
            )}
          </tbody>
        </table>
        {rows.length < total && (
          <button className="more" onClick={more}>
            Load more
          </button>
        )}
      </div>
    </div>
  )
}

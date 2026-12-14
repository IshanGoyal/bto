import { useRef, useState, useLayoutEffect, useEffect, type CSSProperties } from 'react'
import { getBezierPath, Position } from '@xyflow/react'
import {
    ArrowUpRight,
    ChevronRight,
    ChevronDown, ArrowLeft,
    BookOpen, ChevronsRight
} from 'lucide-react'
import { Avatar, Glyph, Zoom } from './shared'
import type { Profile, Row } from './types'
import Contours from './Contours'
export type MapProps = {
  rows: Row[]
  profile?: Profile
  focus: (id: string) => void
  open: (id: string) => void
  branch: string
  setBranch: (id: string) => void
  dive: (id: string) => void
  back: () => void
  trail: string[]
  title: string
  more: () => void
  total: number
}
export default function Depth({
  rows,
  profile,
  focus,
  open,
  branch,
  setBranch,
  dive,
  back,
  trail,
  title,
  more,
  total,
}: MapProps) {
  const root = useRef<HTMLDivElement>(null)
  const [wires, wire] = useState<{ d: string; active: boolean }[]>([])
  const [scale, resize] = useState(1)
  const [mobile, setMobile] = useState(0)
  const selected = profile?.person.id || rows[0]?.id
  const branches = profile?.branches || []
  const active = branches.find((b) => b.id === branch) || branches[0]
  const end = active?.people || []
  useLayoutEffect(() => {
    const el = root.current!
    let frame = 0
    function paint() {
      const bounds = el.getBoundingClientRect()
      const edges: { d: string; active: boolean }[] = []
      for (const pair of [
        ['.a .selected', '.b .node'],
        ['.b .selected', '.c .node'],
      ]) {
        const from = el.querySelector<HTMLElement>(pair[0])
        if (!from || from.offsetWidth === 0) continue
        const a = from.getBoundingClientRect(),
          sourceX = (a.right - bounds.left) / scale,
          sourceY = (a.y + a.height / 2 - bounds.y) / scale
        for (const to of el.querySelectorAll<HTMLElement>(pair[1])) {
          const b = to.getBoundingClientRect(),
            targetX = (b.x - bounds.left) / scale,
            targetY = (b.y + b.height / 2 - bounds.y) / scale
          if (
            targetY < 35 ||
            targetY > bounds.height / scale ||
            sourceY < 35 ||
            sourceY > bounds.height / scale
          )
            continue
          edges.push({
            d: getBezierPath({
              sourceX,
              sourceY,
              targetX,
              targetY,
              sourcePosition: Position.Right,
              targetPosition: Position.Left,
            })[0],
            active: pair[1] === '.c .node' || to.classList.contains('selected'),
          })
        }
      }
      wire(edges)
    }
    function draw() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    }
    const observer = new ResizeObserver(draw)
    observer.observe(el)
    el.addEventListener('scroll', draw, true)
    paint()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      el.removeEventListener('scroll', draw, true)
    }
  }, [rows, profile, active, scale, mobile])
  useEffect(() => {
    const el = root.current!
    const start = el.querySelector<HTMLElement>('.a .selected')
    if (start) {
      const box = start.parentElement!
      if (
        start.offsetTop < box.scrollTop ||
        start.offsetTop + start.offsetHeight > box.scrollTop + box.clientHeight
      )
        box.scrollTop = start.offsetTop
    }
    el.querySelectorAll('.b .nodes,.c .nodes').forEach((n) => (n.scrollTop = 0))
  }, [selected])
  useEffect(() => {
    const el = root.current!
    el.querySelectorAll('.c .nodes').forEach((n) => (n.scrollTop = 0))
  }, [active?.id])
  const go = (p: string) => {
    focus(p)
    setMobile(1)
  }
  return (
    <div className="map-wrap">
      <Contours />
      <div className="mobile-tabs">
        {[title, 'Connections', 'People'].map((name, i) => (
          <button key={i} onClick={() => setMobile(i)} className={mobile === i ? 'chosen' : ''}>
            {name}
          </button>
        ))}
      </div>
      <div className="map-scroll">
        <div
          ref={root}
          className={'map-grid step-' + mobile}
          style={{ '--scale': scale } as CSSProperties}
        >
          <svg className="wires" width="100%" height="100%" aria-hidden="true">
            {wires.map(({ d, active }, i) => (
              <path key={i} d={d} className={active ? 'lit' : ''} />
            ))}
          </svg>
          <section className="a">
            <Caption no="01" label={title} total={total} />
            <div className="nodes">
              {rows.map((p) => (
                <PersonNode
                  key={p.id}
                  p={p}
                  active={selected === p.id}
                  action={() => go(p.id)}
                  peek={() => open(p.id)}
                />
              ))}
              {rows.length < total && (
                <button className="outline more" onClick={more}>
                  Show more <ChevronDown />
                </button>
              )}
            </div>
          </section>
          <section className="b">
            <Caption no="02" label="Connections" total={branches.length} />
            <div className="nodes">
              {branches.map((b) => (
                <div key={b.id} className={'node work ' + (active?.id === b.id ? 'selected' : '')}>
                  <button
                    onClick={() => {
                      setBranch(b.id)
                      setMobile(2)
                    }}
                    title={b.title}
                  >
                    <Glyph b={b} />
                    <span className="node-data">
                      <strong>{b.title}</strong>
                      <small>
                        {b.kind === 'Reports to' ? b.role : b.kind}
                        {b.date ? ' · ' + b.date.slice(0, 4) : ''}
                      </small>
                    </span>
                    <ChevronRight className="next" />
                  </button>
                  <a
                    className="peek"
                    target="_blank"
                    href={b.url}
                    rel="noreferrer"
                    aria-label={'Source for ' + b.title}
                  >
                    <ArrowUpRight />
                  </a>
                </div>
              ))}
              {!branches.length && profile && <p className="quiet">No linked work yet.</p>}
            </div>
          </section>
          <section className="c">
            <Caption
              no="03"
              label={
                active?.kind === 'Paper'
                  ? 'Co-authors'
                  : active?.kind === 'Organization'
                    ? 'Shared affiliation'
                    : 'Connected people'
              }
              total={end.length}
            />
            <div className="nodes">
              {end.map((p) => (
                <PersonNode
                  key={p.id}
                  p={p}
                  action={() => open(p.id)}
                  dive={() => {
                    dive(p.id)
                    setMobile(1)
                  }}
                />
              ))}
              {!end.length && active && (
                <div className="edge-empty">
                  <BookOpen />
                  <p>{active.detail}</p>
                  <a href={active.url} target="_blank" rel="noreferrer">
                    View source <ArrowUpRight />
                  </a>
                  <button onClick={() => open(selected!)}>
                    Inspect profile <ChevronRight />
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
      <div className="map-bottom">
        {trail.length ? (
          <button className="outline" onClick={back}>
            <ArrowLeft /> Previous layer
          </button>
        ) : (
          <span>
            <i className="sample-line" /> Documented connection
          </span>
        )}
        <Zoom
          change={(d) =>
            resize((x) => Math.max(0.8, Math.min(1.5, Number((x + d * 0.1).toFixed(1)))))
          }
          reset={() => resize(1)}
          label={Math.round(scale * 100) + '%'}
        />
      </div>
    </div>
  )
}
function Caption({ no, label, total }: { no: string; label: string; total: number }) {
  return (
    <div className="caption">
      <em>{no}</em>
      <h3>{label}</h3>
      <span>{total}</span>
    </div>
  )
}
function PersonNode({
  p,
  active,
  action,
  peek,
  dive,
}: {
  p: Row
  active?: boolean
  action: () => void
  peek?: () => void
  dive?: () => void
}) {
  return (
    <div className={'node person ' + (active ? 'selected' : '')}>
      <button
        onClick={active && peek && window.innerWidth > 830 ? peek : action}
        onDoubleClick={peek}
        title={p.name + ' · ' + p.reason}
      >
        <Avatar p={p} />
        <span className="node-data">
          <strong>{p.name}</strong>
          <small>
            {dive && p.match ? p.match : p.org === 'Affiliation unlisted' ? p.role : p.org}
          </small>
        </span>
        {!active && <ChevronRight className="next" />}
      </button>
      {peek && (
        <button
          className="peek"
          onClick={peek}
          title={'Open ' + p.name + ' profile'}
          aria-label={'Open ' + p.name + ' profile'}
        >
          <ArrowUpRight />
        </button>
      )}
      {dive && (
        <button
          className="peek"
          onClick={dive}
          title={'Dive into ' + p.name}
          aria-label={'Dive into ' + p.name}
        >
          <ChevronsRight />
        </button>
      )}
    </div>
  )
}

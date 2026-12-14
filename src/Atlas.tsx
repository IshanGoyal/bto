import { useEffect, useRef, useState } from 'react'
import Sigma from 'sigma'
import Graph from 'graphology'
import { api, Zoom } from './shared'
import type { MapProps } from './Depth'
import type { Branch, Profile } from './types'
import Contours from './Contours'
import { ArrowUpRight, Network } from 'lucide-react'
export default function Atlas(props: MapProps) {
  const { rows, profile, open, dive, focus } = props
  const mount = useRef<HTMLDivElement>(null)
  const render = useRef<Sigma | null>(null)
  const [hover, setHover] = useState(''),
    [failure, fail] = useState(false)
  const [current, pick] = useState<{ name: string; id: string } | null>(null)
  const [neighbors, setNeighbors] = useState<Branch[]>([])
  const latest = useRef(props)
  latest.current = props
  const selected = profile?.person.id
  useEffect(() => {
    if (!profile) return
    const el = mount.current!,
      graph = new Graph({ type: 'undirected', multi: false })
    const main = profile.person
    const mobile = el.clientWidth < 620
    const add = (
      id: string,
      label: string,
      x: number,
      y: number,
      size: number,
      color: string,
      kind: string
    ) => {
      if (!graph.hasNode(id)) graph.addNode(id, { x, y, label, size, color, kind })
    }
    const edge = (a: string, b: string, primary = false) => {
      if (a !== b && !graph.hasEdge(a, b))
        graph.addEdge(a, b, { size: primary ? 1.6 : 0.9, color: primary ? '#648cd5' : '#acc0cd' })
    }
    add(main.id, main.name, 0, 0, mobile ? 10 : 16, '#164cce', 'person')
    const branches = profile.branches.slice(0, 10)
    let running = 0
    const total = branches.reduce((acc, b) => acc + Math.max(2, b.people.length), 0)
    for (const b of branches) {
      const part = Math.max(2, b.people.length),
        start = (running / total) * Math.PI * 2,
        span = (part / total) * Math.PI * 2
      const center = start + span / 2
      running += part
      const x = Math.cos(center) * 119,
        y = Math.sin(center) * (mobile ? 190 : 119)
      add(
        b.id,
        b.title.length > 24 ? b.title.slice(0, 22) + '…' : b.title,
        x,
        y,
        mobile ? 7 : 10,
        '#16877c',
        'work'
      )
      edge(main.id, b.id, true)
      b.people.forEach((p, j) => {
        const a = start + (span * (j + 0.5)) / b.people.length
        const rad = 230 + (j % 2) * 36
        add(
          p.id,
          p.name,
          Math.cos(a) * rad,
          Math.sin(a) * rad * (mobile ? 1.7 : 1),
          mobile ? 5 : 7,
          '#42688e',
          'person'
        )
        edge(b.id, p.id)
      })
    }
    const rest = mobile ? [] : rows.filter((p) => !graph.hasNode(p.id)).slice(0, 32)
    rest.forEach((p, i) => {
      const a = ((i + 0.22) / rest.length) * Math.PI * 2
      add(p.id, p.name, Math.cos(a) * 415, Math.sin(a) * 320, 6, '#829bb1', 'person')
    })
    const addNeighbors = (p: Profile) => {
      for (const b of p.branches) {
        if (graph.hasNode(b.id)) {
          edge(p.person.id, b.id)
          continue
        }
        for (const r of b.people) if (graph.hasNode(r.id)) edge(p.person.id, r.id)
      }
    }
    const ac = new AbortController()
    api<Profile[]>(
      'neighborhood',
      { ids: graph.nodes().filter((id) => graph.getNodeAttribute(id, 'kind') === 'person') },
      ac.signal
    )
      .then((profiles) => {
        for (const p of profiles) addNeighbors(p)
        render.current?.refresh()
      })
      .catch(() => {})
    if (!document.createElement('canvas').getContext('webgl2')) {
      fail(true)
      return () => ac.abort()
    }
    try {
      const renderer = new Sigma(graph, el, {
        settings: {
          stagePadding: mobile ? 34 : 73,
          labelDensity: mobile ? 0.55 : 1.3,
          labelGridCellSize: mobile ? 80 : 85,
          minCameraRatio: 0.2,
          maxCameraRatio: 4,
          labelRenderedSizeThreshold: 3,
          enableCameraRotation: false,
        },
      })
      render.current = renderer
      const act = ({ node }: { node: string }) => {
        if (graph.getNodeAttribute(node, 'kind') === 'work') {
          latest.current.setBranch(node)
          setNeighbors(branches.filter((b) => b.id === node))
          pick(null)
        } else {
          setNeighbors([])
          pick({ name: graph.getNodeAttribute(node, 'label'), id: node })
        }
      }
      renderer.on('clickNode', act)
      renderer.on('clickNodeLabel', act)
      renderer.on('enterNode', ({ node }) => {
        el.style.cursor = 'pointer'
        setHover(
          branches.find((b) => b.id === node)?.title || graph.getNodeAttribute(node, 'label')
        )
      })
      renderer.on('leaveNode', () => {
        el.style.cursor = 'grab'
        setHover('')
      })
      renderer.on('clickStage', () => {
        pick(null)
        setNeighbors([])
      })
      return () => {
        ac.abort()
        renderer.kill()
        render.current = null
      }
    } catch (e) {
      console.warn('WebGL unavailable', e)
      fail(true)
      return () => ac.abort()
    }
  }, [selected, rows])
  return (
    <div className="map-wrap atlas">
      <Contours />
      <div className="sigma" ref={mount} />
      <div className="atlas-select">
        <select
          aria-label="Center Atlas on person"
          value={selected || ''}
          onChange={(e) => {
            focus(e.target.value)
            pick(null)
            setNeighbors([])
          }}
        >
          {rows.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {hover && <span>{hover}</span>}
      </div>
      {failure && (
        <div className="fallback">
          {profile?.branches.map((b) => (
            <div key={b.id}>
              <h3>{b.title}</h3>
              {b.people.map((r) => (
                <button key={r.id} onClick={() => open(r.id)}>
                  {r.name} ↗
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      {current && (
        <div className="atlas-tip">
          <b>{current.name}</b>
          <button onClick={() => open(current.id)}>
            Profile <ArrowUpRight />
          </button>
          <button
            onClick={() => {
              dive(current.id)
              pick(null)
            }}
          >
            Recenter <Network />
          </button>
        </div>
      )}
      {neighbors.map((b) => (
        <div className="atlas-tip" key={b.id}>
          <b>{b.title}</b>
          <a target="_blank" rel="noreferrer" href={b.url}>
            View source <ArrowUpRight />
          </a>
        </div>
      ))}
      <div className="map-bottom">
        <span>
          <i className="dot blue" />
          People &nbsp; <i className="dot green" />
          Work & teams
        </span>
        {!failure && (
          <Zoom
            change={(d) => {
              const cam = render.current?.getCamera()
              if (d === 1) cam?.zoomIn()
              else cam?.zoomOut()
            }}
            reset={() => render.current?.getCamera().reset()}
          />
        )}
      </div>
    </div>
  )
}

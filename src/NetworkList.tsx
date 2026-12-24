import { YCBadge } from './YCBadge'
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Network,
  Users,
  ArrowDown,
  Repeat2,
} from 'lucide-react'
import { networkTypes, networkType, type networkPage, type NetworkType } from './networkPage'
import { count } from './shared'
import './network-list.css'

type Props = {
  params: URLSearchParams
  result?: ReturnType<typeof networkPage>
  go: (values: Record<string, string>) => void
}

export function RepeatFilter({ active, toggle }: { active: boolean; toggle: () => void }) {
  return (
    <button
      className="network-repeat"
      aria-pressed={active}
      onClick={toggle}
      title="People credited on at least two distinct works across the directory"
    >
      <Repeat2 size={15} /> Repeat contributors
    </button>
  )
}
export function NetworkList({ params, result, go }: Props) {
  const active = networkType(params)
  const q = params.get('q') || ''
  const repeat = params.get('repeat') === '1' ? '1' : ''
  const change = (type: NetworkType, page = 1) =>
    go({ view: 'Networks', q, type, repeat, page: page === 1 ? '' : String(page) })
  return (
    <section className="network-list" aria-label="Network results">
      <div className="network-types" role="group" aria-label="Network type">
        {(Object.keys(networkTypes) as NetworkType[]).map((type) => (
          <button key={type} aria-pressed={active === type} onClick={() => change(type)}>
            {networkTypes[type]} <span>{result && count(result.counts[type])}</span>
          </button>
        ))}
        <RepeatFilter
          active={!!repeat}
          toggle={() => go({ view: 'Networks', q, type: active, repeat: repeat ? '' : '1' })}
        />
      </div>
      {repeat && (
        <p className="network-hint">
          Showing people credited on two or more distinct works across the directory.
        </p>
      )}
      {result && (
        <>
          <div className="network-summary">
            <span aria-live="polite">
              {result.total
                ? `${result.start + 1}–${result.start + result.rows.length} of ${count(result.total)}`
                : '0 matches'}
            </span>
            <span>
              People <ArrowDown aria-label="Largest first" />
            </span>
          </div>
          {result.rows.map((g) => (
            <button
              key={g.id}
              className="ex-network"
              onClick={() =>
                go({
                  group: g.id,
                  repeat,
                  type: active,
                  fromPage: String(result.page),
                  fromQuery: q,
                })
              }
            >
              {g.id === 'yc' ? (
                <YCBadge />
              ) : g.category === 'research' ? (
                <FileText />
              ) : g.category === 'product' ? (
                <Network />
              ) : (
                <Users />
              )}
              <span>
                {g.name}
                <small>
                  {networkTypes[g.category]}
                  {g.kind === 'X list' ? ' · X list' : ''}
                </small>
              </span>
              <span>
                {count(g.count)} {g.count === 1 ? 'person' : 'people'}
              </span>
              <ChevronRight />
            </button>
          ))}
          {!result.total && (
            <div className="ex-empty">
              <p>No matching networks.</p>
              {result.counts.all > 0 ? (
                <button onClick={() => change('all')}>Show all matches</button>
              ) : (
                <button onClick={() => go({ view: 'Networks' })}>Clear filters</button>
              )}
            </div>
          )}
          {result.pages > 1 && (
            <nav className="network-pages" aria-label="Network pages">
              <button disabled={result.page === 1} onClick={() => change(active, result.page - 1)}>
                <ChevronLeft /> Previous
              </button>
              <span>
                Page {result.page} of {result.pages}
              </span>
              <button
                disabled={result.page === result.pages}
                onClick={() => change(active, result.page + 1)}
              >
                Next <ChevronRight />
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  )
}

// These are links between projects, never shared membership claims.
const ecosystem = [
  ['Rust compiler', 'https://rust-lang.org/governance/teams/compiler/'],
  ['Rust repository', 'https://github.com/rust-lang/rust'],
  ['Reth', 'https://github.com/paradigmxyz/reth'],
  ['Foundry', 'https://github.com/foundry-rs/foundry'],
  ['Alloy', 'https://github.com/alloy-rs/alloy'],
  ['Odyssey', 'https://github.com/ithacaxyz/odyssey'],
  ['Porto Relay', 'https://github.com/ithacaxyz/relay'],
  ['Porto', 'https://github.com/ithacaxyz/porto'],
]
export function RustLinks({
  name,
  go,
  repeat,
}: {
  name: string
  go: Props['go']
  repeat: boolean
}) {
  if (!ecosystem.some(([title]) => title === name)) return null
  return (
    <nav className="related-projects" aria-label="Related open-source projects">
      <span>Related projects</span>
      {ecosystem
        .filter(([title]) => title !== name)
        .map(([title, url]) => (
          <button
            key={url}
            onClick={() =>
              go({
                group: url + '|' + title.toLowerCase(),
                type: 'product',
                repeat: repeat ? '1' : '',
              })
            }
          >
            {title}
          </button>
        ))}
      <button onClick={() => go({ team: 'Ithaca' })}>Ithaca contributors</button>
    </nav>
  )
}

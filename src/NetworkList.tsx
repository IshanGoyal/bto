import { YCBadge } from './YCBadge'
import { ChevronLeft, ChevronRight, FileText, Network, Users, ArrowDown } from 'lucide-react'
import { networkTypes, networkType, type networkPage, type NetworkType } from './networkPage'
import { count } from './shared'
import './network-list.css'

type Props = {
  params: URLSearchParams
  result?: ReturnType<typeof networkPage>
  go: (values: Record<string, string>) => void
}

export function NetworkList({ params, result, go }: Props) {
  const active = networkType(params)
  const q = params.get('q') || ''
  const change = (type: NetworkType, page = 1) =>
    go({ view: 'Networks', q, type, page: page === 1 ? '' : String(page) })
  return (
    <section className="network-list" aria-label="Network results">
      <div className="network-types" role="group" aria-label="Network type">
        {(Object.keys(networkTypes) as NetworkType[]).map((type) => (
          <button key={type} aria-pressed={active === type} onClick={() => change(type)}>
            {networkTypes[type]} <span>{result && count(result.counts[type])}</span>
          </button>
        ))}
      </div>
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
                  {g.kind === 'X list'
                    ? ' · Self-reported fellows'
                    : g.id === 'rust'
                      ? ' · Compiler and repository'
                      : g.id === 'porto'
                        ? ' · Includes Porto Relay'
                        : ecosystem.slice(1).some(([name]) => name === g.name)
                          ? ' · 3+ commits'
                          : ''}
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
  ['Rust', 'rust'],
  ['Reth', 'https://github.com/paradigmxyz/reth'],
  ['Foundry', 'https://github.com/foundry-rs/foundry'],
  ['Alloy', 'https://github.com/alloy-rs/alloy'],
  ['Odyssey', 'https://github.com/ithacaxyz/odyssey'],
  ['Porto', 'porto'],
]
export function RustLinks({ name, go }: { name: string; go: Props['go'] }) {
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
                group: url.startsWith('https://') ? url + '|' + title.toLowerCase() : url,
                type: 'product',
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

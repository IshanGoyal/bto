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
            <button key={g.id} className="ex-network" onClick={() => go({ group: g.id })}>
              {g.kind === 'Paper' ? <FileText /> : g.kind === 'Project' ? <Network /> : <Users />}
              <span>
                {g.name}
                <small>{g.kind}</small>
              </span>
              <span>{count(g.count)} people</span>
              <ChevronRight />
            </button>
          ))}
          {!result.total && (
            <div className="ex-empty">
              <p>No matches in {networkTypes[active].toLowerCase()}.</p>
              {result.counts.all > 0 ? (
                <button onClick={() => change('all')}>Show all matches</button>
              ) : (
                <button onClick={() => go({ view: 'Networks' })}>Clear search</button>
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

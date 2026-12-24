import { useState, type ReactNode, type RefObject } from 'react'
import { ArrowRight } from 'lucide-react'
import type { PublicIndex } from './directory'
import { count } from './shared'
import { SearchMenu } from './SearchMenu'
import './home.css'

type SearchProps = {
  remote?: boolean
  index?: PublicIndex
  input: RefObject<HTMLInputElement | null>
  go: (params: Record<string, string>) => void
}

// Render the field links immediately. Counts come from the current edition.
const featuredFields = [
  ['ai', 'Artificial intelligence'],
  ['robotics', 'Robotics'],
  ['space', 'Space & aviation'],
  ['bio', 'Biotechnology'],
] as const

function ExploreFields({ index, go }: Pick<SearchProps, 'index' | 'go'>) {
  const featured = featuredFields.filter(
    ([id]) => !index || (index.sectors.has(id) && index.fieldCounts.has(id))
  )
  if (!featured.length) return null

  function fieldLink([id, label]: (typeof featuredFields)[number]) {
    const n = index?.fieldCounts.get(id)
    return (
      <button key={id} data-field={id} onClick={() => go({ field: id })}>
        <span>{index?.sectors.get(id) ?? label}</span>
        {n !== undefined && (
          <small>
            {count(n)} {n === 1 ? 'person' : 'people'}
          </small>
        )}
        <ArrowRight />
      </button>
    )
  }
  return (
    <section className="ex-width home-section home-browse" aria-label="Browse fields">
      <div className="home-fields">{featured.map(fieldLink)}</div>
    </section>
  )
}

export function Home({
  remote,
  index,
  go,
  input,
  status,
  children,
}: SearchProps & { status: ReactNode; children?: ReactNode }) {
  const [query, change] = useState('')
  return (
    <main className="ex-home">
      <section className="home-hero">
        <div className="ex-width">
          <h1>
            The next <em>wave</em>
          </h1>
          <p>
            Search across the frontier for future founders.
          </p>
          <SearchMenu remote={remote} input={input} go={go} index={index} value={query} change={change} />
          <div className="home-try">
            Try
            <button onClick={() => go({ team: 'Cursor' })}>Cursor</button>
            <button className="ex-role-example" onClick={() => go({ q: 'Anthropic engineers' })}>
              Anthropic engineers
            </button>
            <button onClick={() => go({ q: 'AI coding agents' })}>AI coding agents</button>
            <button onClick={() => go({ q: 'Olympiad' })}>
              Olympiad<span> medalists</span>
            </button>
          </div>
        </div>
      </section>
      <ExploreFields index={index} go={go} />
      {!index && status}
      {children}
    </main>
  )
}

import { useState, type ReactNode, type RefObject } from 'react'
import { ArrowRight } from 'lucide-react'
import type { PublicIndex } from './directory'
import { count } from './shared'
import { SearchMenu } from './SearchMenu'
import './home.css'

type SearchProps = {
  index?: PublicIndex
  input: RefObject<HTMLInputElement | null>
  go: (params: Record<string, string>) => void
}

const featuredFields = ['ai', 'robotics', 'space', 'bio']

function ExploreFields({ index, go }: Required<Pick<SearchProps, 'index' | 'go'>>) {
  const featured = featuredFields.filter((id) => index.sectors.has(id) && index.fieldCounts.has(id))
  if (!featured.length) return null

  function fieldLink(id: string) {
    const n = index.fieldCounts.get(id)!
    return (
      <button key={id} data-field={id} onClick={() => go({ field: id })}>
        <span>{index.sectors.get(id)}</span>
        <small>
          {count(n)} {n === 1 ? 'person' : 'people'}
        </small>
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
  preview,
  index,
  go,
  input,
  status,
  children,
}: SearchProps & { preview?: boolean; status: ReactNode; children?: ReactNode }) {
  const [query, change] = useState('')
  return (
    <main className="ex-home">
      <section className="home-hero">
        <div className="ex-width">
          <h1>
            Boil the <em>Ocean</em>
          </h1>
          <p>
            {preview
              ? 'Explore a public sample of people and their work. Sign in for the full directory.'
              : 'Discover the people behind the companies, research, and projects shaping technology.'}
          </p>
          <SearchMenu input={input} go={go} index={index} value={query} change={change} />
          <div className="home-try">
            Try
            {preview ? (
              <>
                <button onClick={() => go({ q: 'AlexNet' })}>AlexNet</button>
                <button onClick={() => go({ q: 'AlphaFold' })}>AlphaFold</button>
                <button onClick={() => go({ team: 'SpaceX' })}>SpaceX</button>
              </>
            ) : (
              <>
                <button onClick={() => go({ team: 'Cursor' })}>Cursor</button>
                <button
                  className="ex-role-example"
                  onClick={() => go({ q: 'Anthropic engineers' })}
                >
                  Anthropic engineers
                </button>
                <button onClick={() => go({ q: 'AI coding agents' })}>AI coding agents</button>
                <button onClick={() => go({ q: 'Olympiad' })}>
                  Olympiad<span> medalists</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>
      {index ? <ExploreFields index={index} go={go} /> : status}
      {children}
    </main>
  )
}

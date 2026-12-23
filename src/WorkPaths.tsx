import { ArrowUpRight } from 'lucide-react'
import { citationUrl } from './daily'
import type { WorkCredit, WorkPath } from './types'

export function WorkPaths({
  paths,
  name,
  open,
}: {
  paths?: WorkPath[]
  name: string
  open: (id: string) => void
}) {
  if (!paths?.length) return null
  const person = (p: WorkCredit) => <button onClick={() => open(p.id)}>{p.name}</button>
  const citation = (p: WorkCredit) => (
    <a target="_blank" rel="noreferrer" href={citationUrl(p.url)}>
      {p.work}
      {'\u00a0'}
      <ArrowUpRight />
    </a>
  )
  return (
    <div className="intro-line">
      <strong>
        {paths[0].via
          ? 'Two steps through shared work'
          : 'Shared work with saved or watched profiles'}
      </strong>
      {paths.map((path) =>
        path.via ? (
          <ol className="credit-path" key={path.id}>
            <li>
              {person(path)}
              {citation(path)}
            </li>
            <li>
              {person(path.via)}
              {citation(path.via)}
            </li>
            <li>{name}</li>
          </ol>
        ) : (
          <div key={path.id} className="credit-pair">
            {person(path)} · {citation(path)}
          </div>
        )
      )}
    </div>
  )
}

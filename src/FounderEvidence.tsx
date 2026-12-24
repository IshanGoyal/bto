import { ArrowUpRight } from 'lucide-react'
import { readinessAssessment, scoreLabel, type FounderBasis } from './priority'
import { citationUrl, dateInLA } from './daily'
import {
  signals,
  isFoundingTitle,
  releasedProduct,
  type Readiness,
  type FounderReview,
  type Citation,
} from './founders'
import { when } from './shared'
import './founders.css'

type Props = {
  activeFounder?: boolean
  credits: {
    url: string
    title: string
    role: string
    roleProof?: { title: string; url: string }
  }[]
  readiness?: Readiness
  review?: FounderReview
  basis?: FounderBasis
  foundingSource?: string
}

export function FounderEvidence({
  activeFounder,
  review,
  readiness,
  credits,
  basis,
  foundingSource: prior,
}: Props) {
  const score = readinessAssessment(
    { basis, readiness, credits, activeFounder, foundingSource: prior },
    dateInLA()
  )
  const founderSource =
    score === 'N/A' &&
    ((activeFounder && readiness?.founding !== undefined && credits[readiness.founding]?.url) ||
      prior ||
      basis?.foundingSource ||
      credits.find((c) => c.roleProof && isFoundingTitle(c.roleProof.title))?.roleProof?.url ||
      (readiness?.founding !== undefined && credits[readiness.founding]?.url))
  // The work list already links the person's credits. Keep independent release
  // announcements and any other supporting sources that only appear here.
  const product = readiness?.product === undefined ? undefined : credits[readiness.product]
  const linked = new Set(credits.map((c) => citationUrl(c.url)))
  const scope = basis?.contribution
  if (scope) linked.add(citationUrl(scope.url))
  if (scope?.identity) linked.add(citationUrl(scope.identity))
  const citations: Citation[] = []
  function add(c?: Citation) {
    if (!c || c.url === founderSource || linked.has(citationUrl(c.url))) return
    linked.add(citationUrl(c.url))
    citations.push(c)
  }
  for (const c of basis?.sources || []) add(c)
  for (const key of signals) add(review?.evidence[key])
  if (product) add(releasedProduct(product))
  add(basis?.alumni)
  const summary =
    review?.summary || ((basis?.narrative || basis?.identity || basis?.alumni) && basis.summary)
  return (
    <section className="fp-evidence" aria-label="Related work">
      <div className="fp-title">
        Founder readiness
        <span>
          {score === 'N/A'
            ? activeFounder
              ? 'Active founder'
              : 'Founder'
            : typeof score === 'string'
              ? score
              : scoreLabel(score) + ' / 4'}
        </span>
      </div>
      {score === 'N/A' && (
        <p>
          {founderSource && founderSource.startsWith('https://') ? (
            <a href={founderSource} target="_blank" rel="noreferrer">
              Founding role verified <ArrowUpRight />
            </a>
          ) : (
            'Founding role verified.'
          )}
        </p>
      )}
      {typeof score === 'object' && (
        <p>
          Execution {score.criteria.execution} · Ownership {score.criteria.ownership ?? 'unknown'} ·
          Repeat work {score.criteria.repeat ?? 'unknown'} · Recency{' '}
          {score.criteria.recency ?? 'unknown'}
          {score.unknown > 0 && (
            <>
              <br />
              Each unknown can add up to one point. Rankings use the lower end.
            </>
          )}
        </p>
      )}
      {score === 'Unknown' && <p>There isn’t enough verified work to give a score yet.</p>}
      {scope && score !== 'N/A' && (
        <p className="fp-scope">
          <a href={scope.url} target="_blank" rel="noreferrer">
            {scope.published ? scope.text.replace(/\.$/, '') : scope.text}
            {scope.published && (
              <time dateTime={scope.published}> · {when(scope.published)}</time>
            )}{' '}
            <ArrowUpRight />
          </a>
          {scope.identity && (
            <>
              {' · '}
              <a href={scope.identity} target="_blank" rel="noreferrer">
                Supporting source on {new URL(scope.identity).hostname.replace(/^www\./, '')}{' '}
                <ArrowUpRight />
              </a>
            </>
          )}
        </p>
      )}
      {summary && summary !== scope?.text && !citations.some((c) => c.text === summary) && (
        <p>{summary}</p>
      )}
      {citations.length > 0 && (
        <ul title={basis?.identity}>
          {citations.map((citation) => (
            <li key={citation.url}>
              <a href={citation.url} target="_blank" rel="noreferrer">
                {citation.published ? citation.text.replace(/(?: · \d{4}|\.)$/, '') : citation.text}
                {citation.published && (
                  <time dateTime={citation.published}> · {when(citation.published)}</time>
                )}{' '}
                <ArrowUpRight />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

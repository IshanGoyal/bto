import type { Coverage, Observation } from '../src/formation'
import { pollGitHub, type GitHubState } from './formation-github'
import { pollNews, type NewsState } from './formation-news'
import { formationAccounts } from './formation-read'
import { ledgers } from './review-data'
import { pollYC, type YCState } from './formation-yc'
import type { Store } from './store'
const seed = ledgers.formationSeed

export { formationRequest } from './formation-read'

type Check<T> = { state?: T; items: Observation[]; coverage: Coverage }
export type Research = {
  github?: Check<GitHubState>
  news?: Check<NewsState>
  yc?: Check<YCState>
  coverage: Coverage[]
}

// Only public observations and comparison checkpoints travel through the
// refresh job. Resolve watches, profile edits and dismissed leads at read time.
export function researchState(store: Store) {
  const fallback =
    store.catalog.monitorFormation && 'coverage' in seed
      ? (seed as unknown as Research)
      : { coverage: [] }
  return store.get<Research>('formation', fallback)
}

export async function pollFormation(
  store: Store,
  now: Date,
  companies: Promise<unknown[] | undefined>,
  read: (url: string) => Promise<Response>
): Promise<Research> {
  const previous = researchState(store)
  async function check<T>(
    name: string,
    prior: Check<T> | undefined,
    poll: () => Promise<Check<T>>
  ): Promise<Check<T>> {
    try {
      return await poll()
    } catch {
      return {
        state: prior?.state,
        items: prior?.items || [],
        coverage: {
          name,
          checked: now.toISOString(),
          lastSuccess: prior?.coverage.lastSuccess,
          failed: true,
          detail: 'Source unavailable. Earlier evidence is retained.',
        },
      }
    }
  }
  const [yc, news, github] = await Promise.all([
    check('YC company pages', previous.yc, async () =>
      pollYC(previous.yc?.state, await companies, now, read)
    ),
    check('University and startup news', previous.news, () =>
      pollNews(previous.news?.state, now, read)
    ),
    check('GitHub', previous.github, () =>
      pollGitHub(previous.github?.state, formationAccounts(store.catalog), now, read)
    ),
  ])
  return { yc, news, github, coverage: [yc.coverage, news.coverage, github.coverage] }
}

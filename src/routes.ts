export const views = ['Home', 'People', 'Companies', 'Networks']

export function directoryView(params: URLSearchParams) {
  // Old profile, company roster and search links omitted the view.
  return views.find((v) => v === params.get('view')) || (params.size ? 'People' : 'Home')
}

export function directoryLink(params: URLSearchParams) {
  const view = directoryView(params)
  const path = view === 'Home' ? '/' : '/' + view.toLowerCase()
  const query = new URLSearchParams(params)
  query.delete('view')
  query.delete('repeat')
  return path + (query.size ? '?' + query : '')
}

// Older product URLs now lead to the same work on the company roster.
function companyEvidence(query: URLSearchParams) {
  const source = query.get('group')?.split('|')[0]
  const moved = new Map([
    [
      'https://tech.instacart.com/blueberry-force-multiplier-for-the-on-call-engineer-98c446dfcc12',
      ['Instacart', 'Blueberry'],
    ],
    [
      'https://www.assemblyai.com/research/universal-1',
      ['AssemblyAI', 'Universal-1 multilingual speech recognition'],
    ],
    [
      'https://www.assemblyai.com/research/universal-2',
      ['AssemblyAI', 'Universal-2 speech recognition and transcript formatting'],
    ],
  ])
  const match = source && moved.get(source)
  if (match) {
    for (const key of ['group', 'type', 'fromPage', 'fromQuery', 'page', 'repeat'])
      query.delete(key)
    query.set('view', 'People')
    query.set('team', match[0])
    query.set('q', match[1])
  }
  return query
}

export function directoryParams(url: URL) {
  if (url.hash === '#explore' || url.hash.startsWith('#explore?'))
    return companyEvidence(new URLSearchParams(url.hash.slice('#explore?'.length)))
  const query = new URLSearchParams(url.search)
  const view = views.find((v) => '/' + v.toLowerCase() === url.pathname)
  if (view) query.set('view', view)
  else if (!query.has('view')) query.set('view', 'Home')
  return companyEvidence(query)
}

// The workspace also uses #explore internally. Keep its history on a separate path.
export function hostedPath(url: URL) {
  if (url.pathname === '/workspace') return '/workspace' + url.search + url.hash
  if (
    url.pathname === '/' &&
    (url.searchParams.has('workspace') ||
      /^#(brief|saved|coverage|whispers|companies|people|%7B|\{)/i.test(url.hash))
  )
    return '/workspace' + url.hash
  return directoryLink(directoryParams(url))
}

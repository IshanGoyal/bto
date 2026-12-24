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

export function directoryParams(url: URL) {
  if (url.hash === '#explore' || url.hash.startsWith('#explore?'))
    return new URLSearchParams(url.hash.slice('#explore?'.length))
  const query = new URLSearchParams(url.search)
  const view = views.find((v) => '/' + v.toLowerCase() === url.pathname)
  if (view) query.set('view', view)
  else if (!query.has('view')) query.set('view', 'Home')
  return query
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

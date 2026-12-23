import type { Claim } from './types'

// The profile already shows the title above the caption. Only shorten known
// catalog templates, leaving source text and the editable record intact.
export function claimDetail({ title, role, org, detail, kind, byline }: Claim) {
  if (detail === title) return ''
  if (kind === 'Paper') {
    if (detail === 'Listed author on “' + title + '”. Work can predate the listed role.')
      return byline ? 'Author ' + byline.position + ' of ' + byline.authors : role
    if (detail === role + ' of “' + title + '”.') return role
    if (
      org &&
      (detail === role + ' on “' + title + '” with a listed affiliation at ' + org + '.' ||
        detail === role + ' of “' + title + '” with a publication affiliation at ' + org + '.')
    )
      return role + ' · Publication affiliation · ' + org
  }
  if (org && detail === [role, org, title].join(' · ') + '.') return role + ' · ' + org
  if (
    title === 'Publication profile' &&
    detail ===
      'Bibliography used to match published work. Check the original author list for individual credit.'
  )
    return role
  if (kind === 'Organization') {
    if (detail === role + ' at ' + title + '.') return role
    const status = detail.split(' · ')[0]
    const description = status + ' · ' + role
    const full = description + ' · ' + title + '.'
    if (detail === full || detail === full + ' Confirm the current affiliation before outreach.')
      return description
  }
  return detail
}

import type { SocialLinks } from './types'

const platforms = [
  ['linkedin', 'LinkedIn'],
  ['x', 'X'],
  ['github', 'GitHub'],
] as const

export function ProfileLinks({ name, links }: { name: string; links?: SocialLinks }) {
  if (!links) return null
  return (
    <span className="profile-links">
      {platforms.map(([platform, label]) => {
        const href = links[platform]
        if (!href) return null
        return (
          <a
            key={platform}
            data-platform={platform}
            href={href}
            aria-label={name + ' on ' + label}
            title={label}
            target="_blank"
            rel="noopener noreferrer"
          />
        )
      })}
    </span>
  )
}

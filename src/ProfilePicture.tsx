import { useState } from 'react'
import type { ProfilePhoto } from './types'

export function ProfilePicture({ src, size }: { src?: string; size?: number }) {
  const [failed, setFailed] = useState('')
  const available = src && failed !== src
  return (
    <span
      className={size ? 'avatar' : 'avatar ex-avatar'}
      aria-hidden="true"
      title={available ? undefined : 'Photo unavailable'}
      style={{ width: size, height: size, background: '#e5edf5' }}
    >
      {available ? (
        <img
          key={src}
          src={src}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
          alt=""
        />
      ) : (
        <svg viewBox="0 0 64 64" width="100%" height="100%" fill="#a4b6ca">
          <circle cx="32" cy="24" r="12" />
          <path d="M6 64a26 24 0 0 1 52 0Z" />
        </svg>
      )}
    </span>
  )
}

export function PhotoCredit({ photo }: { photo?: ProfilePhoto }) {
  if (!photo?.creator || !photo.license) return null
  return (
    <small className="photo-attribution">
      Photo by{' '}
      <a href={photo.src} target="_blank" rel="noreferrer">
        {photo.creator}
      </a>
      {' · '}
      <a href={photo.license} target="_blank" rel="noreferrer">
        License
      </a>
    </small>
  )
}

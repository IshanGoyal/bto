import { useState } from 'react'
import type { ProfilePhoto } from './types'

// Sky, sun, distant shore, water, foreground. Each miniature is stable for
// a profile and deliberately depicts a place, never a guessed likeness.
const palettes = [
  ['#dbe8ed', '#fff7d6', '#82a7bb', '#558ba8', '#244965'],
  ['#f6dfc8', '#fff9e5', '#ce9076', '#849da6', '#385567'],
  ['#dbe8df', '#fffbde', '#80aca2', '#4e908f', '#1b565c'],
  ['#e4e0f1', '#fff2d2', '#a29abe', '#747cae', '#393f74'],
  ['#ccdef2', '#fffbe6', '#7196cf', '#457abb', '#213f78'],
  ['#f7e6c7', '#fffdf0', '#ccab78', '#829590', '#36585a'],
  ['#dddced', '#ffefcb', '#b78ea0', '#776e96', '#433c65'],
  ['#c8e5ea', '#fffbe2', '#6eb3bb', '#3f899e', '#174f70'],
]

function Seascape({ seed }: { seed: string }) {
  let value = 2166136261
  for (let i = 0; i < seed.length; i++) value = Math.imul(value ^ seed.charCodeAt(i), 16777619)
  function pick(n: number) {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return Math.floor((value / 4294967296) * n)
  }
  const [sky, sun, land, water, ink] = palettes[pick(palettes.length)]
  const x = 30 + pick(17)
  const y = 15 + pick(11)
  const cape = 13 + pick(18)
  const horizon = 32 + pick(7)
  const flip = pick(2)
  const boat = 19 + pick(15)
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <rect width="64" height="64" fill={sky} />
      <g transform={flip ? 'translate(64 0) scale(-1 1)' : undefined}>
        <circle cx={x} cy={y} r={7 + pick(6)} fill={sun} />
        <path
          fill={land}
          d={`M0 34 Q10 ${14 + pick(15)} 24 30 T50 ${24 + pick(6)} L64 ${18 + pick(8)} V41 H0Z`}
        />
        <path fill={ink} d={`M0 ${15 + pick(11)} Q${cape} 27 ${cape + 9} ${horizon} H0Z`} />
        <rect y={horizon} width="64" height="32" fill={water} />
        <path
          stroke={sun}
          opacity=".75"
          strokeWidth="1.5"
          d={`M${x - 6} ${horizon + 3}h13m-10 4h6m-3 4h5m-30 3h8m-14 -6h7`}
        />
        {pick(3) ? (
          <g transform={`translate(${boat} ${horizon + 10})`}>
            <path d="M0 -14 L0 -1 H-8Z M2 -10 L7 -1 H2Z" fill="#fffdf7" />
            <path d="M-9 0H9L5 4H-5Z" fill={ink} />
          </g>
        ) : (
          <path
            d="M16 16q3-1 5 2 2-4 5-4m-3 8q2-1 4 1 1-3 4-3"
            fill="none"
            stroke={ink}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        )}
        <path
          d={`M0 ${54 + pick(6)} Q18 ${47 + pick(13)} 30 55 T64 ${45 + pick(10)} V64H0Z`}
          fill={ink}
        />
      </g>
    </svg>
  )
}

export function ProfilePicture({ seed, src, size }: { seed: string; src?: string; size?: number }) {
  const [failed, setFailed] = useState('')
  return (
    <span
      className={size ? 'avatar' : 'avatar ex-avatar'}
      aria-hidden="true"
      style={{ width: size, height: size, background: '#e5edf5' }}
    >
      {src && failed !== src ? (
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
        <Seascape seed={seed} />
      )}
    </span>
  )
}

export function PhotoCredit({ photo }: { photo: ProfilePhoto }) {
  const host = new URL(photo.src).hostname.replace(/^www\./, '')
  return (
    <>
      {photo.creator ? 'Photo by ' + photo.creator + ' · ' : 'Profile picture · '}
      <a href={photo.src} target="_blank" rel="noreferrer">
        {host}
      </a>
      {photo.license && (
        <>
          {' '}
          ·{' '}
          <a href={photo.license} target="_blank" rel="noreferrer">
            License
          </a>
        </>
      )}
    </>
  )
}

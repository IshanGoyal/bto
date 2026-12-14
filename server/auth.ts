import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose'
const issuer = 'bto-private'
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
export const cookieName = '__Host-bto'
export function same(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b)
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y)
}
function secret() {
  const key = process.env.BTO_SESSION_SECRET
  if (!key || key.length < 40) throw Error('Missing sign-in configuration')
  return Buffer.from(key)
}
export async function login(input: { key?: string; credential?: string }, host: string) {
  const client = process.env.BTO_GOOGLE_CLIENT_ID
  if (input.credential && client && process.env.BTO_OWNER) {
    try {
      const { payload } = await jwtVerify(input.credential, googleKeys, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: client,
        algorithms: ['RS256'],
      })
      if (
        payload.email_verified !== true ||
        typeof payload.email !== 'string' ||
        payload.email.toLowerCase() !== process.env.BTO_OWNER.toLowerCase() ||
        !payload.exp ||
        !payload.sub
      )
        return
    } catch {
      return
    }
  } else {
    if (
      !input.key ||
      typeof input.key !== 'string' ||
      !same(
        createHash('sha256').update(input.key.trim()).digest('hex'),
        process.env.BTO_KEY_SHA256 || ''
      )
    )
      return
  }
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('owner')
    .setIssuer(issuer)
    .setAudience(host)
    .setIssuedAt()
    .setJti(randomBytes(16).toString('hex'))
    .setExpirationTime('30d')
    .sign(secret())
}
export async function authorized(cookie: string, host: string) {
  const token = cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1)
  if (!token) return false
  try {
    await jwtVerify(token, secret(), {
      issuer,
      subject: 'owner',
      audience: host,
      algorithms: ['HS256'],
      maxTokenAge: '30d',
    })
    return true
  } catch {
    return false
  }
}
export function sessionCookie(token?: string) {
  return (
    cookieName +
    '=' +
    (token || '') +
    '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    (token ? 2592000 : 0)
  )
}

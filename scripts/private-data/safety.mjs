import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fs.realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
export const limit = 192 * 1024 * 1024
export class Refusal extends Error {}
export function check(value, message = 'Invalid or incompatible snapshot data') {
  if (!value) throw new Refusal(message)
}
export function versionId(value) {
  check(
    typeof value === 'string' && /^[a-f0-9]{32}$/.test(value),
    'Select an exact snapshot version'
  )
  return value
}
function external(file) {
  check(file && path.isAbsolute(file), 'Set absolute private paths outside the checkout')
  const target = path.resolve(file)
  let parent = path.dirname(target)
  while (!fs.existsSync(parent)) parent = path.dirname(parent)
  const resolved = path.resolve(fs.realpathSync(parent), path.relative(parent, target))
  for (const dir of [root, fs.realpathSync(process.cwd())]) {
    check(resolved !== dir && !resolved.startsWith(dir + path.sep), 'Private path inside checkout')
  }
  // Also exclude sibling checkouts, linked worktrees and public web roots.
  for (let dir = path.dirname(resolved); dir !== path.dirname(dir); dir = path.dirname(dir))
    check(
      !fs.existsSync(path.join(dir, '.git')) &&
        !['public', 'dist', '.cloud'].includes(path.basename(dir)),
      'Unsafe private location'
    )
  return resolved
}
function owner(stat) {
  check(
    stat.uid === process.getuid() && !(stat.mode & 0o077),
    'Private files need owner-only permissions'
  )
}
export function directory(dir, create = false) {
  if (create && !fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 })
  const stat = fs.lstatSync(dir)
  owner(stat)
  check(stat.isDirectory() && fs.realpathSync(dir) === dir, 'Unsafe private directory')
  return dir
}
export function privatePaths(create = false) {
  const home = external(process.env.BTO_PRIVATE_HOME)
  check(
    !['public', 'dist', '.cloud', '.git'].includes(path.basename(home)) &&
      !fs.existsSync(path.join(home, '.git')),
    'Unsafe private home'
  )
  directory(home, create)
  const subdir = (d) => directory(path.join(home, d), create)
  return { home, exports: subdir('exports'), imports: subdir('imports') }
}
export function separate(file, home, create = false) {
  const target = external(file)
  check(
    !target.startsWith(home + '/') && !home.startsWith(target + '/') && target !== home,
    'Keep secrets and mock storage separate from snapshots'
  )
  directory(path.dirname(target), create)
  return target
}
export function readPrivate(file, max = limit) {
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  )
  try {
    const stat = fs.fstatSync(fd)
    owner(stat)
    check(
      stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= max,
      'Invalid private file or size'
    )
    return fs.readFileSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}
export function writeNew(file, bytes) {
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })
}
export function stage(home) {
  return fs.mkdtempSync(path.join(home, '.stage-'))
}
export function discard(tmp) {
  fs.rmSync(tmp, { recursive: true, force: true })
}

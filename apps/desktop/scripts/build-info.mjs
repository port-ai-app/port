// What git says about the tree being built, shared by the build config and the icon renderer.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const appDir = join(import.meta.dirname, '..')
const git = (...args) => execFileSync('git', args, { cwd: appDir, encoding: 'utf8' }).trim()
const dirty = () => git('status', '--porcelain').length > 0

/** The full commit being built, or `null` when git is unavailable: a build must never fail over a cosmetic version suffix. */
export function buildCommit() {
  try {
    const sha = git('rev-parse', 'HEAD')
    return dirty() ? `${sha}+dirty` : sha
  } catch {
    return null
  }
}

/** True only for a clean tree at the commit tagged `v<package version>`; any failure reads as a non-release build, so a dev build never auto-updates. */
export function releaseBuild() {
  try {
    const { version } = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8'))
    return typeof version === 'string' && git('tag', '--points-at', 'HEAD').split(/\r?\n/).includes(`v${version}`) && !dirty()
  } catch {
    return false
  }
}

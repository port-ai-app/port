// The one place a version and a build commit become display text — every version surface renders this, never its own concatenation.

const DIRTY_SUFFIX = '+dirty'
const SHORT_LENGTH = 7

interface BuildCommit {
  readonly hash: string
  /** The tree had uncommitted changes when the build was made. */
  readonly dirty: boolean
}

/** Splits the compiled-in commit into its hash and dirty mark; `null` when the build has none. */
export function parseBuildCommit(commit: string | null): BuildCommit | null {
  if (commit === null || commit.length === 0) return null
  const dirty = commit.endsWith(DIRTY_SUFFIX)
  return { hash: dirty ? commit.slice(0, -DIRTY_SUFFIX.length) : commit, dirty }
}

/** `'<version> · <short commit>'` only for a non-release build with a commit; `version` unchanged otherwise. */
export function formatAppVersion(version: string, commit: string | null, releaseBuild: boolean): string {
  const parsed = releaseBuild ? null : parseBuildCommit(commit)
  if (parsed === null) return version
  return `${version} · ${parsed.hash.slice(0, SHORT_LENGTH)}${parsed.dirty ? DIRTY_SUFFIX : ''}`
}

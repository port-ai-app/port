// Per-repo installation-token cache: memoises tokens, refreshes before expiry, deduplicates concurrent misses.
import type { Clock } from '@/types/platform'
import type { GithubAuthClient } from '@/types/platform'
import type { InstallationTokenRead, TokenProvider } from '@/types/token'
import type { GitHubRepoRef } from '@/types/github'
import type { IdentityService, UserTokenFailureKind } from '@/types/identity'

/** Defaults to 5 minutes before `expiresAt` — well within GitHub's 1-hour lifetime. */
const DEFAULT_MARGIN_MS = 5 * 60 * 1000

interface CacheEntry {
  readonly token: string
  readonly expiresAt: string
}

export interface TokenCacheOptions {
  readonly identity: IdentityService
  readonly githubAuth: GithubAuthClient
  readonly clock: Clock
  readonly marginMs?: number
}

const USER_FAILURES: Record<UserTokenFailureKind, InstallationTokenRead> = {
  'signed-out': { ok: false, kind: 'signed-out', message: 'Not signed in to GitHub.' },
  'sign-in-expired': { ok: false, kind: 'signed-out', message: 'GitHub session expired — sign in again.' },
  'storage-unavailable': { ok: false, kind: 'storage-unavailable', message: "port can't securely store a GitHub sign-in on this system." },
  'service-unreachable': { ok: false, kind: 'service-unreachable', message: "port's token service is unreachable." },
  'github-unreachable': { ok: false, kind: 'github-unreachable', message: "Couldn't reach GitHub." },
}

function userFailure(kind: UserTokenFailureKind): InstallationTokenRead {
  return USER_FAILURES[kind]
}

function repoKey(repo: GitHubRepoRef): string {
  return `${repo.owner}/${repo.name}`
}

/** Returns a `TokenProvider` that memoises installation tokens per repo and silently refreshes them. */
export function createInstallationTokenCache(options: TokenCacheOptions): TokenProvider {
  const { identity, githubAuth, clock, marginMs = DEFAULT_MARGIN_MS } = options
  const cache = new Map<string, CacheEntry>()
  const inFlight = new Map<string, Promise<InstallationTokenRead>>()

  function isStale(entry: CacheEntry): boolean {
    return new Date(entry.expiresAt).getTime() - clock.now().getTime() < marginMs
  }

  async function fetchFresh(repo: GitHubRepoRef): Promise<InstallationTokenRead> {
    const user = await identity.userToken()
    if (!user.ok) return userFailure(user.kind)
    const first = await githubAuth.mintInstallationToken(user.token, repo.owner, repo.name)
    if (first.ok || first.kind !== 'signed-out') return first
    // The service refused the user token before it expired here.
    const renewed = await identity.tokenRejected(user.token)
    if (!renewed.ok) return userFailure(renewed.kind)
    const second = await githubAuth.mintInstallationToken(renewed.token, repo.owner, repo.name)
    if (!second.ok && second.kind === 'signed-out') await identity.discardSession(renewed.token)
    return second
  }

  async function get(repo: GitHubRepoRef, opts?: { readonly refresh?: boolean }): Promise<InstallationTokenRead> {
    const key = repoKey(repo)

    if (!opts?.refresh) {
      const cached = cache.get(key)
      if (cached !== undefined && !isStale(cached)) {
        return { ok: true, token: cached.token, expiresAt: cached.expiresAt }
      }
    }

    const existing = inFlight.get(key)
    if (existing !== undefined) return existing

    const promise = fetchFresh(repo).then((result) => {
      inFlight.delete(key)
      if (result.ok) {
        cache.set(key, { token: result.token, expiresAt: result.expiresAt })
      } else {
        // On failure, evict the stale entry so the next call retries
        cache.delete(key)
      }
      return result
    })

    inFlight.set(key, promise)
    return promise
  }

  return { get }
}

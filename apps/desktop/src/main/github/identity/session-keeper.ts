// Keeps the stored sign-in live: one refresh at a time, since refresh tokens rotate, and only a revoked one removes the session.
import { refreshTokenExpired, userTokenExpired, type SessionStore } from '@/main/github/identity/session-store'
import type { Clock, GithubAuthClient, TokenPair } from '@/types/platform'
import type { GithubSession } from '@/types/identity'

export type SessionRead =
  | { readonly ok: true; readonly token: string; readonly login: string }
  | { readonly ok: false; readonly kind: 'signed-out' | 'sign-in-expired' | 'storage-unavailable' }
  /** An outage keeps the sign-in. */
  | { readonly ok: false; readonly kind: 'service-unreachable' | 'github-unreachable'; readonly login: string }

export interface SessionKeeper {
  /** `rejected` is a user token the token service refused, which forces a refresh while it is still the stored one. */
  resolve(rejected?: string | null): Promise<SessionRead>
  /** Stores a new sign-in; `false` when it could not be saved. */
  adopt(session: GithubSession): Promise<boolean>
  clear(): Promise<void>
  readonly discard: (token: string) => Promise<void>
  readonly login: () => string | null
}

interface SessionKeeperOptions {
  readonly githubAuth: GithubAuthClient
  readonly store: SessionStore
  readonly clock: Clock
}

const STORAGE_REFUSED: SessionRead = { ok: false, kind: 'storage-unavailable' }

function refreshedSession(session: GithubSession, pair: TokenPair, now: Date): GithubSession {
  return {
    ...session,
    userToken: pair.userToken,
    refreshToken: pair.refreshToken,
    userTokenExpiresAt: new Date(now.getTime() + pair.userTokenExpiresIn * 1000).toISOString(),
    refreshTokenExpiresAt: new Date(now.getTime() + pair.refreshTokenExpiresIn * 1000).toISOString(),
  }
}

export function createSessionKeeper({ githubAuth, store, clock }: SessionKeeperOptions): SessionKeeper {
  let cachedLogin: string | null = null
  // Moves on every sign-in and sign-out, so a refresh that started before one never overwrites it.
  let epoch = 0
  // A refreshed session the store refused: its refresh token is the only live one.
  let unsaved: GithubSession | null = null
  let tail: Promise<unknown> = Promise.resolve()
  let inFlight: { readonly rejected: string | null; readonly result: Promise<SessionRead | null> } | null = null

  function queued<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work)
    tail = next.catch(() => undefined)
    return next
  }

  function save(session: GithubSession, started: number): Promise<boolean> {
    return queued(async () => {
      if (epoch !== started) return true
      const written = await store.write(session)
      if (written.ok) unsaved = null
      return written.ok
    })
  }

  /** `null` when a sign-in or sign-out overtook this read. */
  async function read(rejected: string | null, started: number): Promise<SessionRead | null> {
    if (unsaved !== null && !(await save(unsaved, started))) return STORAGE_REFUSED
    const stored = await queued(() => store.read())
    if (epoch !== started) return null
    if (stored === 'unavailable') return STORAGE_REFUSED
    if (stored === null) {
      cachedLogin = null
      return { ok: false, kind: 'signed-out' }
    }

    const now = clock.now()
    if (stored.userToken !== rejected && !userTokenExpired(stored, now)) {
      cachedLogin = stored.login
      return { ok: true, token: stored.userToken, login: stored.login }
    }
    if (refreshTokenExpired(stored, now)) {
      cachedLogin = null
      return { ok: false, kind: 'sign-in-expired' }
    }

    const reply = await githubAuth.refresh(stored.refreshToken)
    if (epoch !== started) return null
    if (!reply.ok) {
      if (reply.kind === 'sign-in-expired') {
        cachedLogin = null
        await queued(async () => {
          if (epoch === started) await store.remove()
        })
        return { ok: false, kind: reply.kind }
      }
      cachedLogin = stored.login
      return { ok: false, kind: reply.kind, login: stored.login }
    }

    const refreshed = refreshedSession(stored, reply.value, now)
    unsaved = refreshed
    cachedLogin = refreshed.login
    if (!(await save(refreshed, started))) return STORAGE_REFUSED
    return { ok: true, token: refreshed.userToken, login: refreshed.login }
  }

  function begin(rejected: string | null): NonNullable<typeof inFlight> {
    const started = epoch
    const result = read(rejected, started)
      .then((outcome) => (epoch === started ? outcome : null))
      .finally(() => {
        inFlight = null
      })
    return { rejected, result }
  }

  async function resolve(rejected: string | null = null): Promise<SessionRead> {
    for (;;) {
      const run = (inFlight ??= begin(rejected))
      const outcome = await run.result
      if (outcome === null) continue
      // Joined a run that did not know this token was refused.
      if (rejected !== null && run.rejected !== rejected && outcome.ok && outcome.token === rejected) continue
      return outcome
    }
  }

  function replaced(): void {
    epoch += 1
    unsaved = null
    cachedLogin = null
  }

  async function adopt(session: GithubSession): Promise<boolean> {
    replaced()
    const started = epoch
    const written = await queued(() => store.write(session))
    if (written.ok && epoch === started) cachedLogin = session.login
    return written.ok
  }

  async function clear(): Promise<void> {
    replaced()
    await queued(() => store.remove())
  }

  async function discard(token: string): Promise<void> {
    await queued(async () => {
      const current = unsaved ?? (await store.read())
      if (current === null || current === 'unavailable' || current.userToken !== token) return
      replaced()
      await store.remove()
    })
  }

  return { resolve, adopt, clear, discard, login: () => cachedLogin }
}

// The GitHub identity service: device-flow sign-in, silent refresh, sign-out. No token appears in a log line or an IPC reply.
import { nextPollStep } from '@/main/github/identity/flow'
import { createSessionKeeper, type SessionRead } from '@/main/github/identity/session-keeper'
import { createSessionStore } from '@/main/github/identity/session-store'
import type { GithubAuthClient } from '@/types/platform'
import type { SecretStore } from '@/types/linear'
import type { Clock } from '@/types/platform'
import type { DeviceFlowStart, GithubSession, IdentityService, IdentityStatus, UserTokenRead } from '@/types/identity'

export interface IdentityServiceOptions {
  readonly githubAuth: GithubAuthClient
  readonly secrets: SecretStore
  readonly clock: Clock
  /** Called once a new sign-in is stored. */
  readonly onSignedIn?: () => void
}

interface PendingFlow {
  readonly deviceCode: string
  readonly userCode: string
  readonly verificationUri: string
  readonly expiresAt: string
  readonly cancel: () => void
}

function userTokenOf(read: SessionRead): UserTokenRead {
  return read.ok ? { ok: true, token: read.token } : { ok: false, kind: read.kind }
}

export function createIdentityService(options: IdentityServiceOptions): IdentityService {
  const { githubAuth, clock } = options
  const sessions = createSessionKeeper({ githubAuth, clock, store: createSessionStore({ secrets: options.secrets, clock }) })
  let pendingFlow: PendingFlow | null = null
  let flowFailed = false
  let cancelledBySignOut = false

  async function start(): Promise<DeviceFlowStart | { readonly error: string }> {
    cancelledBySignOut = false
    pendingFlow?.cancel()
    pendingFlow = null
    flowFailed = false

    const codeResult = await githubAuth.requestDeviceCode()
    if (!codeResult.ok) {
      flowFailed = true
      return { error: codeResult.message }
    }

    const { userCode, deviceCode, verificationUri, expiresInMs, intervalMs } = codeResult.value
    const expiresAt = new Date(clock.now().getTime() + expiresInMs).toISOString()
    const deadline = clock.now().getTime() + expiresInMs

    let cancelled = false
    const cancel = (): void => { cancelled = true }
    pendingFlow = { deviceCode, userCode, verificationUri, expiresAt, cancel }

    let currentIntervalMs = intervalMs

    // Background poll loop — bounded by the deadline, never busywaits
    const poll = async (): Promise<void> => {
      if (cancelled || cancelledBySignOut) return

      const pollResult = await githubAuth.pollDeviceToken(deviceCode)
      if (cancelled || cancelledBySignOut) return

      if (!pollResult.ok) {
        flowFailed = true
        pendingFlow = null
        return
      }

      const step = nextPollStep(pollResult.value, clock.now(), deadline, currentIntervalMs)

      if (step.kind === 'done') {
        const { accessToken, refreshToken, expiresIn, refreshTokenExpiresIn } = step.tokens
        const userResult = await githubAuth.fetchUser(accessToken)
        if (cancelled || cancelledBySignOut) return
        if (!userResult.ok) {
          pendingFlow = null
          flowFailed = true
          return
        }
        const session: GithubSession = {
          userToken: accessToken,
          refreshToken,
          userTokenExpiresAt: new Date(clock.now().getTime() + expiresIn * 1000).toISOString(),
          refreshTokenExpiresAt: new Date(clock.now().getTime() + refreshTokenExpiresIn * 1000).toISOString(),
          login: userResult.value.login,
          userId: userResult.value.id,
        }
        const saved = await sessions.adopt(session)
        pendingFlow = null
        if (!saved) {
          flowFailed = true
          return
        }
        options.onSignedIn?.()
        return
      }

      if (step.kind === 'slow-down') {
        currentIntervalMs = step.delayMs
        setTimeout(() => void poll(), step.delayMs)
        return
      }

      if (step.kind === 'wait') {
        setTimeout(() => void poll(), step.delayMs)
        return
      }

      pendingFlow = null
      flowFailed = true
    }

    setTimeout(() => void poll(), currentIntervalMs)
    return { userCode, verificationUri, expiresAt }
  }

  async function status(): Promise<IdentityStatus> {
    if (pendingFlow !== null) {
      return { kind: 'authorizing', userCode: pendingFlow.userCode, verificationUri: pendingFlow.verificationUri, expiresAt: pendingFlow.expiresAt }
    }

    if (flowFailed) {
      return { kind: 'failed' }
    }

    const read = await sessions.resolve()
    if (read.ok || read.kind === 'service-unreachable' || read.kind === 'github-unreachable') return { kind: 'signed-in', login: read.login }
    if (read.kind === 'storage-unavailable') return { kind: 'unavailable', message: 'port can\'t securely store a GitHub sign-in on this system.' }
    return { kind: 'signed-out' }
  }

  async function userToken(): Promise<UserTokenRead> {
    return userTokenOf(await sessions.resolve())
  }

  async function tokenRejected(token: string): Promise<UserTokenRead> {
    return userTokenOf(await sessions.resolve(token))
  }

  async function signOut(): Promise<void> {
    cancelledBySignOut = true
    pendingFlow?.cancel()
    pendingFlow = null
    flowFailed = false
    await sessions.clear()
  }

  function tokenServiceReachable(): Promise<boolean> {
    return githubAuth.probeTokenService()
  }

  return { start, status, signOut, identity: sessions.login, userToken, tokenRejected, discardSession: sessions.discard, tokenServiceReachable }
}

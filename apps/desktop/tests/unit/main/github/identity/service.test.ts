import { describe, expect, it, vi } from 'vitest'
import { createIdentityService } from '@/main/github/identity/service'
import { createSessionStore } from '@/main/github/identity/session-store'
import { createInstallationTokenCache } from '@/main/github/identity/token-cache'
import { createSecretStore } from '@/main/platform/secrets'
import type { GithubAuthClient, TokenRefreshResult } from '@/types/platform'
import type { SecretStore } from '@/types/linear'
import { createFakeClock, createFakeFs, fakeCipher, fakeGithubAuth } from '../../../../support/fake-platform'

const NOW = new Date('2026-01-01T12:00:00.000Z')
const at = (offsetMs: number): string => new Date(NOW.getTime() + offsetMs).toISOString()
const PAIR: TokenRefreshResult = { ok: true, value: { userToken: 'new', refreshToken: 'r2', userTokenExpiresIn: 3600, refreshTokenExpiresIn: 7200 } }

/** A service over a stored session whose user token is expired unless `live`. */
async function rig(handler: Partial<GithubAuthClient>, { live = false, wrap = (secrets: SecretStore) => secrets } = {}) {
  const clock = createFakeClock(NOW)
  const secrets = createSecretStore({ fs: createFakeFs(), file: '/data/secrets.json', cipher: fakeCipher() })
  const store = createSessionStore({ secrets, clock })
  await store.write({ userToken: 'old', refreshToken: 'r1', userTokenExpiresAt: at(live ? 3_600_000 : -1), refreshTokenExpiresAt: at(7_200_000), login: 'octo', userId: 1 })
  const githubAuth = fakeGithubAuth(handler)
  const identity = createIdentityService({ githubAuth, secrets: wrap(secrets), clock })
  return { identity, githubAuth, clock, store }
}

describe('refreshing the stored sign-in', () => {
  it('removes a revoked session and reads signed out', async () => {
    const { identity, store } = await rig({ refresh: () => Promise.resolve({ ok: false, kind: 'sign-in-expired', message: 'revoked' }) })

    expect(await identity.userToken()).toEqual({ ok: false, kind: 'sign-in-expired' })
    expect(await store.read()).toBeNull()
    expect(await identity.status()).toEqual({ kind: 'signed-out' })
  })

  it.each(['service-unreachable', 'github-unreachable'] as const)('keeps the session and the login through a %s reply', async (kind) => {
    const { identity, store } = await rig({ refresh: () => Promise.resolve({ ok: false, kind, message: kind }) })

    expect(await identity.userToken()).toEqual({ ok: false, kind })
    expect(await identity.status()).toEqual({ kind: 'signed-in', login: 'octo' })
    expect(identity.identity()).toBe('octo')
    expect(await store.read()).toMatchObject({ refreshToken: 'r1' })
  })

  it('shares one refresh between concurrent callers', async () => {
    const refresh = vi.fn(() => Promise.resolve(PAIR))
    const { identity } = await rig({ refresh })

    const reads = await Promise.all([identity.userToken(), identity.userToken()])

    expect(reads).toEqual([{ ok: true, token: 'new' }, { ok: true, token: 'new' }])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('lets a sign-out during a refresh win over its result', async () => {
    let reply: (result: TokenRefreshResult) => void = () => undefined
    const refresh = vi.fn(() => new Promise<TokenRefreshResult>((resolve) => { reply = resolve }))
    const { identity, store } = await rig({ refresh })

    const read = identity.userToken()
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
    await identity.signOut()
    reply(PAIR)

    expect(await read).toEqual({ ok: false, kind: 'signed-out' })
    expect(await store.read()).toBeNull()
  })

  it('keeps a refreshed session it could not save, and saves it on the next call', async () => {
    let refusing = true
    const refresh = vi.fn(() => Promise.resolve(PAIR))
    const { identity, store } = await rig({ refresh }, {
      wrap: (secrets) => ({ ...secrets, write: (name, value) => (refusing ? Promise.resolve({ ok: false, kind: 'store-unreadable', message: 'no' }) : secrets.write(name, value)) }),
    })

    expect(await identity.userToken()).toEqual({ ok: false, kind: 'storage-unavailable' })
    refusing = false

    expect(await identity.userToken()).toEqual({ ok: true, token: 'new' })
    expect(await store.read()).toMatchObject({ refreshToken: 'r2' })
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('refreshes a rejected token that has not expired, once', async () => {
    const refresh = vi.fn(() => Promise.resolve(PAIR))
    const { identity } = await rig({ refresh }, { live: true })

    expect(await identity.tokenRejected('old')).toEqual({ ok: true, token: 'new' })
    expect(await identity.tokenRejected('old')).toEqual({ ok: true, token: 'new' })
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('a token the service refuses', () => {
  const mint = (accepted: string): GithubAuthClient['mintInstallationToken'] => (userToken) =>
    Promise.resolve(userToken === accepted ? { ok: true, token: 'installation', expiresAt: at(3_600_000) } : { ok: false, kind: 'signed-out', message: 'refused' })

  it.each([
    ['mints again after a refresh', 'new', true, 'signed-in'],
    ['removes the session when the fresh token is refused too', 'none', false, 'signed-out'],
  ] as const)('%s', async (_name, accepted, ok, status) => {
    const { identity, githubAuth, clock } = await rig({ refresh: () => Promise.resolve(PAIR), mintInstallationToken: mint(accepted) }, { live: true })

    const result = await createInstallationTokenCache({ identity, githubAuth, clock }).get({ owner: 'o', name: 'r' })

    expect(result.ok).toBe(ok)
    expect((await identity.status()).kind).toBe(status)
  })
})

describe('a build without a client ID', () => {
  it('reports a sign-in that did not finish', async () => {
    const { identity } = await rig({ requestDeviceCode: () => Promise.resolve({ ok: false, message: 'not set up' }) })

    await identity.start()

    expect(await identity.status()).toEqual({ kind: 'failed' })
  })
})

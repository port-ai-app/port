import { describe, expect, it } from 'vitest'
import { refreshReply, tokenReply, tokenRequestBody } from '@/main/platform/token-wire'

describe('tokenRequestBody', () => {
  it('names the repository as one owner/name field', () => {
    expect(JSON.parse(tokenRequestBody('acme', 'widgets'))).toEqual({ repo: 'acme/widgets' })
  })
})

interface Row {
  readonly name: string
  readonly status: number
  readonly body: unknown
  readonly expected: object
}

describe('tokenReply', () => {
  it.each<Row>([
    { name: 'a token', status: 200, body: { token: 't', expires_at: '2026-01-01T00:00:00Z' }, expected: { ok: true, token: 't', expiresAt: '2026-01-01T00:00:00Z' } },
    { name: 'a 200 without a token', status: 200, body: {}, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'a 200 that is not JSON', status: 200, body: undefined, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'a 401', status: 401, body: { error: 'invalid user token' }, expected: { ok: false, kind: 'signed-out' } },
    { name: 'not installed', status: 403, body: { error: 'not_installed', install_url: 'https://github.com/apps/x' }, expected: { ok: false, kind: 'app-not-installed', installUrl: 'https://github.com/apps/x' } },
    { name: 'not installed without a URL', status: 403, body: { error: 'not_installed' }, expected: { ok: false, kind: 'app-not-installed' } },
    { name: 'no access', status: 403, body: { error: 'no_access' }, expected: { ok: false, kind: 'forbidden', message: 'Your GitHub account needs write access to acme/widgets' } },
    { name: 'read only', status: 403, body: { error: 'insufficient_access' }, expected: { ok: false, kind: 'forbidden' } },
    { name: 'an unknown 403', status: 403, body: undefined, expected: { ok: false, kind: 'forbidden' } },
    { name: 'a 404', status: 404, body: {}, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'a 429', status: 429, body: {}, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'the service failing to reach GitHub', status: 502, body: { error: 'upstream error' }, expected: { ok: false, kind: 'github-unreachable' } },
    { name: 'another 502', status: 502, body: undefined, expected: { ok: false, kind: 'service-unreachable' } },
  ])('$name', ({ status, body, expected }) => {
    expect(tokenReply(status, body, 'acme/widgets')).toMatchObject(expected)
  })
})

describe('refreshReply', () => {
  const pair = { access_token: 'u', refresh_token: 'r', expires_in: 1, refresh_token_expires_in: 2 }

  it.each<Row>([
    { name: 'a new pair', status: 200, body: pair, expected: { ok: true, value: { userToken: 'u', refreshToken: 'r', userTokenExpiresIn: 1, refreshTokenExpiresIn: 2 } } },
    { name: 'a 200 of the wrong shape', status: 200, body: {}, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'a 401', status: 401, body: {}, expected: { ok: false, kind: 'sign-in-expired' } },
    { name: 'a 400, which never signs out', status: 400, body: {}, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'a 500', status: 500, body: undefined, expected: { ok: false, kind: 'service-unreachable' } },
    { name: 'the service failing to reach GitHub', status: 502, body: { error: 'upstream error' }, expected: { ok: false, kind: 'github-unreachable' } },
    { name: 'another 502', status: 502, body: {}, expected: { ok: false, kind: 'service-unreachable' } },
  ])('$name', ({ status, body, expected }) => {
    expect(refreshReply(status, body)).toMatchObject(expected)
  })
})

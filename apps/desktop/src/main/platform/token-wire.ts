// The pure half of the token service calls: the request body `POST /token` reads, and what each `/token` and `/refresh` reply means.
import type { TokenRefreshResult } from '@/types/platform'
import type { InstallationTokenRead } from '@/types/token'

export function tokenRequestBody(owner: string, name: string): string {
  return JSON.stringify({ repo: `${owner}/${name}` })
}

function fieldsOf(body: unknown): Record<string, unknown> {
  return (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
}

/** The service answers this when its own call to GitHub failed. */
function githubDown(status: number, fields: Record<string, unknown>): boolean {
  return status === 502 && fields['error'] === 'upstream error'
}

/** `body` is the parsed reply, or `undefined` when it wasn't JSON. The service's `error` field decides and is never shown. */
export function tokenReply(status: number, body: unknown, repo: string): InstallationTokenRead {
  const fields = fieldsOf(body)
  if (status === 200) {
    if (typeof fields['token'] !== 'string' || typeof fields['expires_at'] !== 'string') {
      return { ok: false, kind: 'service-unreachable', message: 'Unexpected /token response shape.' }
    }
    return { ok: true, token: fields['token'], expiresAt: fields['expires_at'] }
  }
  if (status === 401) return { ok: false, kind: 'signed-out', message: `Not signed in (${status}).` }
  if (status === 403) {
    if (fields['error'] === 'not_installed') {
      const installUrl = typeof fields['install_url'] === 'string' ? fields['install_url'] : undefined
      return { ok: false, kind: 'app-not-installed', message: `port GitHub App is not installed on ${repo}.`, installUrl }
    }
    // Any other 403 is a refusal, so it never offers an install that wouldn't help.
    return { ok: false, kind: 'forbidden', message: `Your GitHub account needs write access to ${repo}` }
  }
  if (githubDown(status, fields)) return { ok: false, kind: 'github-unreachable', message: "Couldn't reach GitHub." }
  return { ok: false, kind: 'service-unreachable', message: `Token service error: ${status}.` }
}

/** Only a 401 signs the user out; every other failure keeps the session. */
export function refreshReply(status: number, body: unknown): TokenRefreshResult {
  const fields = fieldsOf(body)
  if (status === 200) {
    const { access_token: userToken, refresh_token: refreshToken, expires_in: userTokenExpiresIn, refresh_token_expires_in: refreshTokenExpiresIn } = fields
    if (typeof userToken !== 'string' || typeof refreshToken !== 'string' || typeof userTokenExpiresIn !== 'number' || typeof refreshTokenExpiresIn !== 'number') {
      return { ok: false, kind: 'service-unreachable', message: 'Unexpected refresh response shape.' }
    }
    return { ok: true, value: { userToken, refreshToken, userTokenExpiresIn, refreshTokenExpiresIn } }
  }
  if (status === 401) return { ok: false, kind: 'sign-in-expired', message: 'The GitHub sign-in was revoked or expired.' }
  if (githubDown(status, fields)) return { ok: false, kind: 'github-unreachable', message: "Couldn't reach GitHub." }
  return { ok: false, kind: 'service-unreachable', message: `Token service error: ${status}.` }
}

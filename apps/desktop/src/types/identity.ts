import { z } from 'zod'

export const githubSessionSchema = z.object({
  userToken: z.string(),
  refreshToken: z.string(),
  userTokenExpiresAt: z.string(),
  refreshTokenExpiresAt: z.string(),
  login: z.string(),
  userId: z.number(),
})

export type GithubSession = z.infer<typeof githubSessionSchema>

export type IdentityStatus =
  | { readonly kind: 'signed-in'; readonly login: string }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'authorizing'; readonly userCode: string; readonly verificationUri: string; readonly expiresAt: string }
  | { readonly kind: 'unavailable'; readonly message: string }
  | { readonly kind: 'failed' }

export type UserTokenFailureKind = 'signed-out' | 'sign-in-expired' | 'storage-unavailable' | 'service-unreachable' | 'github-unreachable'

export type UserTokenRead = { readonly ok: true; readonly token: string } | { readonly ok: false; readonly kind: UserTokenFailureKind }

export interface DeviceFlowStart {
  readonly userCode: string
  readonly verificationUri: string
  readonly expiresAt: string
}

export interface IdentityService {
  start(): Promise<DeviceFlowStart | { readonly error: string }>
  status(): Promise<IdentityStatus>
  signOut(): Promise<void>
  identity(): string | null
  /** Returns the valid user token (silently refreshed if needed) or a typed failure. Main-only; never surfaced through IPC. */
  userToken(): Promise<UserTokenRead>
  /** The token service refused `token`: refreshes now if it is still the stored one, else returns the current one. */
  tokenRejected(token: string): Promise<UserTokenRead>
  /** Removes the stored session if it still holds `token`, which was refused even after a refresh. */
  discardSession(token: string): Promise<void>
  /** Pings the token service. `true` when any HTTP response is received, `false` on network error or timeout. */
  tokenServiceReachable(): Promise<boolean>
}

// Renderer-safe contract for one repository's access and folder trust; no token or remote url crosses it.

export type RepoAccess =
  | { readonly kind: 'has-access'; readonly repo: string }
  | { readonly kind: 'app-not-installed'; readonly repo: string; readonly installUrl: string | null }
  | { readonly kind: 'no-write-access'; readonly repo: string }
  | { readonly kind: 'origin-missing' }
  | { readonly kind: 'origin-not-github' }
  | { readonly kind: 'unknown'; readonly reason: 'signed-out' | 'service-unreachable' | 'git-failed'; readonly message: string }

export interface RepoAccessStatus {
  readonly checkedAt: string
  readonly path: string
  readonly trust: 'trusted' | 'untrusted' | 'unknown'
  readonly access: RepoAccess
}

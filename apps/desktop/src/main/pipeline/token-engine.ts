// Wraps a StateEngine to pre-resolve an installation token for every GitHub dispatch, short-circuiting typed failures before the worker is involved.
import type { StateEngine } from '@/main/pipeline/context'
import type { InstallationTokenRead, TokenProvider } from '@/types/token'
import type { RefreshOutcome } from '@/types/state'
import type { GitHubRepoRef, PipelineFailureKind } from '@/types/github'

const FAILURE_KINDS: Record<Extract<InstallationTokenRead, { readonly ok: false }>['kind'], PipelineFailureKind> = {
  'app-not-installed': 'app-not-installed',
  'service-unreachable': 'service-unreachable',
  'github-unreachable': 'network',
  'storage-unavailable': 'storage-unavailable',
  'signed-out': 'unauthenticated',
  forbidden: 'forbidden',
}

/** Returns a `RepoTokenedEngine` that resolves the installation token before each GitHub dispatch and short-circuits a failed mint. */
export function withRepoTokens(engine: StateEngine, cache: TokenProvider): StateEngine {
  async function resolveToken(repo: GitHubRepoRef, refresh = false): Promise<{ readonly ok: true; readonly token: string } | { readonly ok: false; readonly message: string; readonly failureKind: PipelineFailureKind }> {
    const result = await cache.get(repo, { refresh })
    if (result.ok) return { ok: true, token: result.token }
    return { ok: false, message: result.message, failureKind: FAILURE_KINDS[result.kind] }
  }

  return {
    ...engine,
    async refreshGithub(params) {
      const at = new Date().toISOString()
      // The board projects from the source cache, so a failed mint has to land there to be named.
      const failed = async (message: string, kind: PipelineFailureKind): Promise<RefreshOutcome> => {
        await engine.recordGithubFailure({ repoId: params.repoId, kind, message, at })
        return { ok: false, at, error: message, failureKind: kind, failedHalf: 'pull-request' }
      }
      const token = await resolveToken(params.repo)
      if (!token.ok) return failed(token.message, token.failureKind)
      const outcome = await engine.refreshGithub({ ...params, token: token.token })
      // GitHub refusing a cached token says little: a fresh mint names why.
      if (outcome.ok || outcome.failureKind !== 'unauthenticated' || outcome.failedHalf !== 'pull-request') return outcome
      const fresh = await resolveToken(params.repo, true)
      if (!fresh.ok) return failed(fresh.message, fresh.failureKind)
      return engine.refreshGithub({ ...params, token: fresh.token })
    },
    async precheckGithub(params) {
      const at = new Date().toISOString()
      const token = await resolveToken(params.repo)
      if (!token.ok) return { ok: false, at, error: token.message }
      return engine.precheckGithub({ ...params, token: token.token })
    },
  }
}

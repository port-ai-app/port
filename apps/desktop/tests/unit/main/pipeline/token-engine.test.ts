import { describe, expect, it } from 'vitest'
import { withRepoTokens } from '@/main/pipeline/token-engine'
import { createInProcessEngine } from '@/main/worker/engine'
import type { TokenProvider } from '@/types/token'
import { engineCtx, readyEntry } from '../../../fixtures/watcher-harness'

const ENTRY = readyEntry('repo-1', '/repo', 'o/r')
const PARAMS = { repoId: ENTRY.id, repo: { owner: 'o', name: 'r' }, vocabulary: ENTRY.config.displayVocabulary, integration: 'dev', openHeads: false }

function provider(kind: 'signed-out' | 'forbidden' | 'github-unreachable' | 'storage-unavailable'): TokenProvider {
  return { get: () => Promise.resolve({ ok: false, kind, message: `token: ${kind}` }) }
}

describe('withRepoTokens — a token that cannot be minted', () => {
  it.each([
    ['signed-out', 'unauthenticated'],
    ['forbidden', 'forbidden'],
    ['github-unreachable', 'network'],
    ['storage-unavailable', 'storage-unavailable'],
  ] as const)('projects a %s first read as %s', async (kind, expected) => {
    const engine = withRepoTokens(createInProcessEngine(engineCtx()), provider(kind))

    const outcome = await engine.refreshGithub(PARAMS)
    const state = await engine.project({ repositories: [ENTRY] })

    expect(outcome).toMatchObject({ ok: false, failureKind: expected })
    expect(state.repositories[0]).toMatchObject({ ok: false, kind: expected, message: `token: ${kind}` })
  })

  it('mints again when GitHub refuses the cached token, and reports why the mint failed', async () => {
    const refusing = createInProcessEngine(engineCtx({ githubHttp: () => Promise.resolve({ ok: false, kind: 'unauthenticated', status: 401, body: '', message: 'Bad credentials' }) }))
    const tokens: TokenProvider = {
      get: (_repo, options) => Promise.resolve(options?.refresh === true ? { ok: false, kind: 'app-not-installed', message: 'gone' } : { ok: true, token: 't', expiresAt: '2030-01-01T00:00:00Z' }),
    }

    const outcome = await withRepoTokens(refusing, tokens).refreshGithub(PARAMS)

    expect(outcome).toMatchObject({ ok: false, failureKind: 'app-not-installed', failedHalf: 'pull-request' })
  })

  it('replaces an earlier failure with the newest one', async () => {
    const inner = createInProcessEngine(engineCtx())

    await withRepoTokens(inner, provider('signed-out')).refreshGithub(PARAMS)
    await withRepoTokens(inner, provider('forbidden')).refreshGithub(PARAMS)
    const state = await inner.project({ repositories: [ENTRY] })

    expect(state.repositories[0]).toMatchObject({ ok: false, kind: 'forbidden' })
  })
})

import { describe, expect, it } from 'vitest'
import { createTestContext, callAction } from '../../../../support/context'
import { readyEntry } from '../../../../support/repo-config'
import type { CommandResult } from '@/types/platform'
import type { TokenProvider } from '@/types/token'
import type { RepositoryEntry } from '@/utils/repos'

const UNCONFIGURED = { ...readyEntry(), config: undefined } as unknown as RepositoryEntry
delete (UNCONFIGURED as { config?: unknown }).config

const url = (stdout: string): CommandResult => ({ ok: true, stdout, stderr: '' })
const exit = (code: number): CommandResult => ({ ok: false, kind: 'nonzero', code, stdout: '', stderr: 'boom' })

type TokenResult = Awaited<ReturnType<TokenProvider['get']>>

const GRANTED = { ok: true, token: 'secret' } as unknown as TokenResult
const refused = (kind: string): TokenResult => ({ ok: false, kind, message: kind }) as unknown as TokenResult

function read(entry: RepositoryEntry, token: TokenResult, origin: CommandResult = url('https://github.com/acme/widgets.git\n')) {
  const base = createTestContext({ repositories: [entry], platform: { git: () => Promise.resolve(origin) } })
  const ctx = { ...base, tokenCache: { get: () => Promise.resolve(token) } }
  return callAction(ctx, 'repos.access', { repoId: entry.id })
}

describe('repos.access', () => {
  it.each([
    { name: 'a granted token', token: GRANTED, access: { kind: 'has-access' } },
    { name: 'the App not installed', token: refused('app-not-installed'), access: { kind: 'app-not-installed' } },
    { name: 'a refusal', token: refused('forbidden'), access: { kind: 'no-write-access' } },
    { name: 'no sign-in', token: refused('signed-out'), access: { kind: 'unknown', reason: 'signed-out' } },
    { name: 'no token service', token: refused('service-unreachable'), access: { kind: 'unknown', reason: 'service-unreachable' } },
  ])('reads $name', async ({ token, access }) => {
    const status = await read(readyEntry(), token)

    expect(status.access).toMatchObject(access)
    expect(JSON.stringify(status)).not.toContain('secret')
  })

  it.each([
    { name: 'no origin', origin: exit(2), access: { kind: 'origin-missing' } },
    { name: 'git failing', origin: exit(1), access: { kind: 'unknown', reason: 'git-failed' } },
    { name: 'an origin elsewhere', origin: url('https://example.com/a/b.git\n'), access: { kind: 'origin-not-github' } },
    { name: 'a GitHub origin', origin: url('git@github.com:acme/widgets.git\n'), access: { kind: 'has-access', repo: 'acme/widgets' } },
  ])('falls back to the remote and reads $name', async ({ origin, access }) => {
    expect((await read(UNCONFIGURED, GRANTED, origin)).access).toMatchObject(access)
  })

  it('reports trust as unknown when Claude’s config cannot be read', async () => {
    expect((await read(readyEntry(), GRANTED)).trust).toBe('unknown')
  })
})

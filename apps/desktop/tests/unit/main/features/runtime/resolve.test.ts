import { describe, expect, it } from 'vitest'
import { probeRuntime } from '@/main/features/runtime/resolve'
import { createSignInStore } from '@/main/sessions/runtime/sign-in'
import type { Platform } from '@/main/platform'
import { createFakePlatform, fakeSdk } from '../../../../support/fake-platform'

function probeContext(overrides: Partial<Platform>) {
  const platform = { ...createFakePlatform(), run: () => Promise.resolve({ ok: true as const, stdout: '2.1.3 (Claude Code)', stderr: '' }), ...overrides }
  return { ...platform, repos: { resolve: () => Promise.reject(new Error('unused')) }, stores: { claudeSignIn: createSignInStore(platform) } }
}

const sdkAnswering = (message: object) =>
  fakeSdk({
    query: (() =>
      (async function* () {
        yield await Promise.resolve(message)
      })()) as never,
  })

describe('probeRuntime', () => {
  it.each([
    { name: 'a successful turn', message: { type: 'result', subtype: 'success', is_error: false, result: 'ok' }, kind: 'verified' },
    { name: 'a failed turn', message: { type: 'result', subtype: 'success', is_error: true, result: 'Invalid API key · Please run /login' }, kind: 'failed' },
  ])('remembers $name', async ({ message, kind }) => {
    const ctx = probeContext({ which: () => Promise.resolve({ ok: true, path: '/bin/claude' }), sdk: sdkAnswering(message) })

    await probeRuntime(ctx, null)

    expect(ctx.stores.claudeSignIn.current()).toMatchObject({ path: '/bin/claude', cliVersion: '2.1.3', outcome: { kind } })
  })

  it('remembers nothing when there is no program to test', async () => {
    const ctx = probeContext({ which: () => Promise.resolve({ ok: false, kind: 'not-found', command: 'claude', searched: [] }) })

    await probeRuntime(ctx, null)

    expect(ctx.stores.claudeSignIn.current()).toBeNull()
  })
})

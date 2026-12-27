import { describe, expect, it, vi } from 'vitest'
import { createSignInStore, SIGN_IN_FILE } from '@/main/sessions/runtime/sign-in'
import type { SignInRecord } from '@/utils/runtime/sign-in'
import { createFakePlatform } from '../../../../support/fake-platform'

const RECORD: SignInRecord = { at: '2026-01-01T00:00:00.000Z', path: '/bin/claude', cliVersion: '2.1.3', credentialsPresent: true, outcome: { kind: 'verified', repo: 'o/a', elapsedMs: 420 } }

describe('createSignInStore', () => {
  it('reads the test from an earlier launch without calling the SDK', async () => {
    const platform = createFakePlatform()
    await createSignInStore(platform).recordTest(RECORD)

    const second = createSignInStore(platform)
    await second.ready

    expect(second.current()).toEqual(RECORD)
  })

  it.each([
    { name: 'malformed', text: '{' },
    { name: 'from a newer version', text: JSON.stringify({ version: 99, test: RECORD }) },
  ])('loads a file that is $name as untested', async ({ text }) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const platform = createFakePlatform()
    await platform.fs.writeText(`${platform.paths.userData}/${SIGN_IN_FILE}`, text)

    const store = createSignInStore(platform)
    await store.ready

    expect(store.current()).toBeNull()
  })

  it('never overwrites a file it could not read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const platform = createFakePlatform()
    const writeJsonAtomic = vi.fn(platform.fs.writeJsonAtomic)
    const store = createSignInStore({ ...platform, fs: { ...platform.fs, writeJsonAtomic, readJson: () => Promise.resolve({ ok: false, kind: 'io', message: 'locked' }) } })

    await store.recordTest(RECORD)

    expect(writeJsonAtomic).not.toHaveBeenCalled()
  })
})

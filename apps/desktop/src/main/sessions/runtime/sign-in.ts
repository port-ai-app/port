// claude-sign-in.json's only writer. A file this build cannot read for an I/O reason is never overwritten; a malformed or newer-version one loads as untested.
import { createJsonStore } from '@/main/platform/json-store'
import { pathOps } from '@/main/platform/paths'
import type { Platform } from '@/main/platform'
import { classifyProbeFailure } from '@/main/sessions/runtime/classify'
import type { HostedSessionSnapshot } from '@/types/hosting'
import { sessionSignal, SIGN_IN_VERSION, signInFileSchema } from '@/utils/runtime/sign-in'
import type { SignInFile, SignInRecord } from '@/utils/runtime/sign-in'

export const SIGN_IN_FILE = 'claude-sign-in.json'

/** Every write resolves to whether the record changed. */
export interface SignInStore {
  readonly ready: Promise<void>
  readonly current: () => SignInRecord | null
  readonly recordTest: (test: SignInRecord) => Promise<boolean>
  readonly observe: (snapshot: HostedSessionSnapshot) => Promise<boolean>
  readonly forget: () => Promise<boolean>
}

export function createSignInStore(ctx: Pick<Platform, 'fs' | 'paths' | 'clock'>): SignInStore {
  const path = pathOps.join(ctx.paths.userData, SIGN_IN_FILE)
  const empty: SignInFile = { version: SIGN_IN_VERSION, test: null }
  const store = createJsonStore({
    file: path,
    version: SIGN_IN_VERSION,
    schema: signInFileSchema,
    initial: empty,
    unreadable: 'reset',
    fs: { readJson: ctx.fs.readJson, writeJsonAtomic: ctx.fs.writeJsonAtomic },
  })
  const handled = new Set<string>()
  let file = empty
  let writable = true

  async function load(): Promise<void> {
    await store.load()
    const status = store.status()
    if (status.kind === 'unreadable') {
      if (status.reason === 'io') {
        writable = false
        console.error(`[claude-sign-in] could not read ${path}: ${status.message} — leaving it untouched this launch`)
      } else {
        console.error(`[claude-sign-in] ${path} is malformed or was written by a newer version of Port — starting over`)
      }
    }
    file = store.value()
  }

  const ready = load()

  async function save(test: SignInRecord | null): Promise<boolean> {
    file = { ...file, test }
    if (writable) {
      const result = await store.write(file)
      if (!result.ok) console.error(`[claude-sign-in] could not write ${path}: ${result.message}`)
    }
    return true
  }

  return {
    ready,
    current: () => file.test,
    async recordTest(test) {
      await ready
      return save(test)
    },
    async observe(snapshot) {
      const signal = sessionSignal(snapshot, (text) => classifyProbeFailure({ text }))
      if (signal === null) return false
      const key = `${snapshot.sessionKey}:${signal.key}`
      if (handled.has(key)) return false
      handled.add(key)
      const at = signal.at ?? ctx.clock.now().toISOString()
      await ready
      const test = file.test
      // A result older than what is recorded says nothing about the login now.
      if (test === null || Date.parse(at) <= Date.parse(test.at)) return false
      if (signal.kind === 'failed') return save({ ...test, at, outcome: { kind: 'failed', diagnosis: signal.diagnosis, detail: signal.detail } })
      return test.outcome.kind === 'failed' ? save(null) : false
    },
    async forget() {
      await ready
      return file.test === null ? false : save(null)
    },
  }
}

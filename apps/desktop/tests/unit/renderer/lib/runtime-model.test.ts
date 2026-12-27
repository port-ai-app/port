import { describe, expect, it } from 'vitest'
import { runtimeDiagnosisModel } from '@/renderer/lib/runtime-model'
import type { RuntimePreflight, SignInFact } from '@/types/runtime'

function preflight(diagnosis: RuntimePreflight['diagnosis'], signIn: SignInFact): RuntimePreflight {
  return { checkedAt: '2026-01-01T00:00:00.000Z', executable: null, version: null, credentials: null, apiKeyInEnvironment: false, diagnosis, detail: null, signIn }
}

const failed: SignInFact = { kind: 'failed', at: '2026-01-01T00:00:00.000Z', diagnosis: 'unauthenticated', detail: null }

describe('runtimeDiagnosisModel banner action', () => {
  it('tests the sign-in when the diagnosis is a remembered failure', () => {
    expect(runtimeDiagnosisModel(preflight('unauthenticated', failed), null, false).bannerAction).toBe('test')
  })

  it('rechecks when something else is wrong', () => {
    expect(runtimeDiagnosisModel(preflight('cli-unusable', failed), null, false).bannerAction).toBe('recheck')
    expect(runtimeDiagnosisModel(preflight('cli-missing', { kind: 'untested' }), null, false).bannerAction).toBe('recheck')
  })
})

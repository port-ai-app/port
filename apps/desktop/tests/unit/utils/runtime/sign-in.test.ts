import { describe, expect, it } from 'vitest'
import { sessionSignal, signInFact } from '@/utils/runtime/sign-in'
import type { SignInProgram, SignInRecord } from '@/utils/runtime/sign-in'
import { classifyProbeFailure } from '@/main/sessions/runtime/classify'
import { sessionSnapshot } from '../../../support/session-snapshot'
import type { HostedSessionSnapshot } from '@/types/hosting'

const AT = '2026-01-01T00:00:00.000Z'
const RECORD: SignInRecord = { at: AT, path: '/bin/claude', cliVersion: '2.1.3', credentialsPresent: true, outcome: { kind: 'verified', repo: 'o/a', elapsedMs: 420 } }
const PROGRAM: SignInProgram = { path: '/bin/claude', cliVersion: '2.1.3', credentialsPresent: true }

describe('signInFact', () => {
  it.each([
    { name: 'no record', record: null, program: PROGRAM, kind: 'untested' },
    { name: 'the same program', record: RECORD, program: PROGRAM, kind: 'verified' },
    { name: 'another path', record: RECORD, program: { ...PROGRAM, path: '/opt/claude' }, kind: 'untested' },
    { name: 'another version', record: RECORD, program: { ...PROGRAM, cliVersion: '2.2.0' }, kind: 'untested' },
    { name: 'an unreadable version', record: RECORD, program: { ...PROGRAM, cliVersion: null }, kind: 'verified' },
    { name: 'a login that is gone', record: RECORD, program: { ...PROGRAM, credentialsPresent: false }, kind: 'untested' },
    { name: 'a login that was never a file', record: { ...RECORD, credentialsPresent: false }, program: { ...PROGRAM, credentialsPresent: false }, kind: 'verified' },
  ])('reads $name as $kind', ({ record, program, kind }) => {
    expect(signInFact(record, program).kind).toBe(kind)
  })
})

describe('sessionSignal', () => {
  const result = (overrides: object): HostedSessionSnapshot['lastResult'] => ({ at: AT, isError: false, subtype: 'success', text: null, ...overrides })

  it.each([
    { name: 'no result yet', end: null, lastResult: null, kind: null },
    { name: 'a successful turn', end: null, lastResult: result({}), kind: 'succeeded' },
    { name: 'a stopped turn', end: null, lastResult: result({ stoppedByOperator: true }), kind: null },
    { name: 'a turn that failed to sign in', end: null, lastResult: result({ isError: true, subtype: 'error', text: 'authentication_error: Invalid API key · Please run /login' }), kind: 'failed' },
    { name: 'a turn that failed for another reason', end: null, lastResult: result({ isError: true, subtype: 'error', text: 'the build broke' }), kind: null },
    { name: 'an end that says signed out', end: { diagnosis: 'unauthenticated', message: 'signed out' }, lastResult: null, kind: 'failed' },
  ])('reads $name', ({ end, lastResult, kind }) => {
    const snapshot = { ...sessionSnapshot({ lastResult }), end: end as HostedSessionSnapshot['end'] }
    expect(sessionSignal(snapshot, (text) => classifyProbeFailure({ text }))?.kind ?? null).toBe(kind)
  })
})

// The remembered Claude sign-in test: its file shape and the pure decisions on it.
import { z } from 'zod'
import type { HostedSessionSnapshot } from '@/types/hosting'
import type { RuntimeDiagnosis, SignInFact } from '@/types/runtime'

export const SIGN_IN_VERSION = 1

const diagnosisSchema = z.enum(['unverified', 'verified', 'cli-missing', 'bundled-fallback', 'cli-unusable', 'unauthenticated', 'token-stale', 'policy-refused', 'probe-failed'])

const outcomeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('verified'), repo: z.string().nullable(), elapsedMs: z.number() }),
  z.object({ kind: z.literal('failed'), diagnosis: diagnosisSchema, detail: z.string().nullable() }),
])

const recordSchema = z.object({ at: z.string(), path: z.string(), cliVersion: z.string(), credentialsPresent: z.boolean(), outcome: outcomeSchema })

export const signInFileSchema = z.object({ version: z.literal(SIGN_IN_VERSION), test: recordSchema.nullable() })

export type SignInRecord = z.infer<typeof recordSchema>
export type SignInFile = z.infer<typeof signInFileSchema>

/** The Claude program as it is now. `cliVersion` is `null` when it couldn't be read. */
export interface SignInProgram {
  readonly path: string
  readonly cliVersion: string | null
  readonly credentialsPresent: boolean
}

/** Whether the record was made against another program or login. An unreadable version is not a change. */
export function isSignInStale(record: SignInRecord, program: SignInProgram): boolean {
  if (record.path !== program.path) return true
  if (program.cliVersion !== null && record.cliVersion !== program.cliVersion) return true
  return record.credentialsPresent && !program.credentialsPresent
}

export function signInFact(record: SignInRecord | null, program: SignInProgram): SignInFact {
  if (record === null || isSignInStale(record, program)) return { kind: 'untested' }
  return { ...record.outcome, at: record.at }
}

/** `at` and `detail` are `null` for a session that ended with no result of its own. `key` names one result, so it is handled once. */
export type SessionSignal =
  | { readonly kind: 'failed'; readonly key: string; readonly at: string | null; readonly diagnosis: RuntimeDiagnosis; readonly detail: string | null }
  | { readonly kind: 'succeeded'; readonly key: string; readonly at: string }

function isSignInFailure(diagnosis: RuntimeDiagnosis): boolean {
  return diagnosis === 'unauthenticated' || diagnosis === 'token-stale'
}

/** A turn can fail while its session stays open, so both the end and the last result are read. */
export function sessionSignal(snapshot: Pick<HostedSessionSnapshot, 'end' | 'lastResult'>, classify: (text: string) => RuntimeDiagnosis): SessionSignal | null {
  const { end, lastResult } = snapshot
  if (end !== null && end.diagnosis !== null && isSignInFailure(end.diagnosis)) {
    return { kind: 'failed', key: 'end', at: null, diagnosis: end.diagnosis, detail: end.message }
  }
  if (lastResult === null || lastResult.stoppedByOperator === true) return null
  if (lastResult.isError) {
    const diagnosis = lastResult.text === null ? null : classify(lastResult.text)
    return diagnosis === null || !isSignInFailure(diagnosis) ? null : { kind: 'failed', key: lastResult.at, at: lastResult.at, diagnosis, detail: lastResult.text }
  }
  return lastResult.subtype === 'success' ? { kind: 'succeeded', key: lastResult.at, at: lastResult.at } : null
}

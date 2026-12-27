import { describe, expect, it } from 'vitest'
import { isFirstOutage, reportedFailure } from '@/utils/github-access'
import { initialHealth } from '@/types/board'
import type { PipelineFailureKind } from '@/types/github'

const health = (consecutiveFailures: number, deferredUntil: string | null = null) => ({ ...initialHealth('github'), consecutiveFailures, deferredUntil })
const RESET = '2026-01-01T00:00:00Z'

describe('reportedFailure', () => {
  it.each<[PipelineFailureKind, number, boolean, string | null, boolean, boolean]>([
    ['unauthenticated', 1, false, null, true, false],
    ['app-not-installed', 1, false, null, true, false],
    ['forbidden', 1, false, null, true, false],
    ['storage-unavailable', 1, false, null, true, false],
    ['network', 1, true, null, false, true],
    ['network', 2, false, null, false, false],
    ['network', 2, true, null, true, false],
    ['service-unreachable', 1, true, null, false, true],
    ['service-unreachable', 2, true, null, true, false],
    ['rate-limited', 1, true, RESET, true, false],
    ['rate-limited', 1, false, RESET, false, false],
    ['unknown', 2, true, null, true, false],
  ])('%s after %i failures, blind %s, deferred %s: reported %s, first outage %s', (kind, failures, blind, deferred, reported, first) => {
    const failure = { kind }
    expect(reportedFailure({ failure, health: health(failures, deferred), blind })).toBe(reported ? failure : null)
    expect(isFirstOutage(kind, health(failures, deferred))).toBe(first)
  })

  it('reports nothing without a failure', () => {
    expect(reportedFailure({ failure: null, health: health(3), blind: true })).toBeNull()
  })
})

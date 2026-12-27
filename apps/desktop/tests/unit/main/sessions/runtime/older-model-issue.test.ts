import { describe, expect, it } from 'vitest'
import { createIssueStore } from '@/main/app/issues'
import { reportOlderModel } from '@/main/sessions/runtime/older-model-issue'
import type { RuntimePreflight } from '@/types/runtime'
import { withReading, type ModelReading } from '@/utils/runtime/models'

const OLD: ModelReading = { requested: 'sonnet', reported: 'claude-sonnet-4-6', cliVersion: '2.1.3', startedAt: '2026-12-01T10:00:00.000Z' }

function preflight(version = '2.1.3'): RuntimePreflight {
  return { diagnosis: 'unverified', version: { raw: version, belowMinimum: false } } as RuntimePreflight
}

function warned() {
  const issues = createIssueStore({ emit: () => undefined })
  reportOlderModel(issues, withReading({}, OLD), preflight())
  return issues
}

describe('reportOlderModel', () => {
  it('raises the warning for an older model', () => {
    expect(warned().list().map((issue) => issue.id)).toEqual(['older-model'])
  })

  it.each([
    { name: 'the model is current', readings: withReading({}, { ...OLD, reported: 'claude-sonnet-5-6' }), check: preflight() },
    { name: 'the CLI version changed', readings: withReading({}, OLD), check: preflight('2.2.0') },
  ])('clears it once $name', ({ readings, check }) => {
    const issues = warned()
    reportOlderModel(issues, readings, check)
    expect(issues.list()).toEqual([])
  })
})

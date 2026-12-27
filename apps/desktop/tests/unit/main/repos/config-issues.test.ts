import { describe, expect, it } from 'vitest'
import { createIssueStore } from '@/main/app/issues'
import { reportConfigVersions } from '@/main/repos/config-issues'
import type { CompatibilityState, RepositoryEntry } from '@/utils/repos'
import { readyEntry } from '../../../support/repo-config'

const entryIn = (state: CompatibilityState): RepositoryEntry => readyEntry({ compatibility: { state, repoVersion: '1.4', appVersion: '1.6' } })

const unversioned = (): RepositoryEntry => {
  const entry: Record<string, unknown> = { ...readyEntry() }
  delete entry['compatibility']
  return entry as unknown as RepositoryEntry
}

const unready = (): RepositoryEntry => {
  const { id, path, displayName } = readyEntry()
  return { id, path, displayName, problem: { kind: 'not-found' } as never, diagnostics: [] }
}

describe('reportConfigVersions', () => {
  it.each<{ name: string; entry: RepositoryEntry; shown: readonly string[]; gate: string }>([
    { name: 'ready', entry: entryIn('ready'), shown: [], gate: 'open' },
    { name: 'upgrade available', entry: entryIn('upgrade-available'), shown: [], gate: 'open' },
    { name: 'upgrade required', entry: entryIn('upgrade-required'), shown: ['config-upgrade-required'], gate: 'blocked' },
    { name: 'update port', entry: entryIn('update-port'), shown: ['port-too-old'], gate: 'blocked' },
    { name: 'no compatibility', entry: unversioned(), shown: ['config-upgrade-required'], gate: 'blocked' },
    { name: 'not ready', entry: unready(), shown: [], gate: 'checking' },
  ])('$name', ({ entry, shown, gate }) => {
    const issues = createIssueStore({ emit: () => undefined })
    // A report from before the change, which this one has to replace.
    reportConfigVersions(issues, [entryIn('upgrade-required')])

    reportConfigVersions(issues, [entry])

    expect(issues.list().map((issue) => issue.id)).toEqual(shown)
    expect(issues.startGate(entry.id).kind).toBe(gate)
  })
})

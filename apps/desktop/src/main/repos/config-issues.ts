import type { IssueStore } from '@/types/issues'
import { holdOf } from '@/utils/repo-hold'
import { isReadyRepo, type RepositoryEntry } from '@/utils/repos'

/** Reports each repository's config version. An entry that isn't ready has no known version, so its checks are unfinished. */
export function reportConfigVersions(issues: Pick<IssueStore, 'set' | 'clear' | 'reset'>, entries: readonly RepositoryEntry[]): void {
  for (const entry of entries) {
    const repoId = entry.id
    if (!isReadyRepo(entry)) {
      issues.reset('config-upgrade-required', { repoId })
      issues.reset('port-too-old', { repoId })
      continue
    }
    const cause = holdOf(entry)
    const values = { repoId, repoVersion: entry.compatibility?.repoVersion ?? null, appVersion: entry.compatibility?.appVersion ?? null }
    if (cause === 'upgrade-required') issues.set('config-upgrade-required', values)
    else issues.clear('config-upgrade-required', { repoId })
    if (cause === 'update-port') issues.set('port-too-old', values)
    else issues.clear('port-too-old', { repoId })
  }
}

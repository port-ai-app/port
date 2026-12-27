// The in-memory store of issues showing now. Nothing is saved: every check runs again at launch.
import { isDeepStrictEqual } from 'node:util'
import type { IssueStore } from '@/types/issues'
import { startGate } from '@/utils/issues/gate'
import { ISSUES, type Issue, type IssueId } from '@/utils/issues/table'
import type { RepoId } from '@/utils/repos'

export function createIssueStore({ emit }: { readonly emit: (event: 'issues.update', issues: readonly Issue[]) => void }): IssueStore {
  const shown = new Map<string, Issue>()
  const finished = new Map<string, RepoId | null>()

  const mark = (id: IssueId, repoId: RepoId | null): string => JSON.stringify([id, repoId])
  const slot = (id: IssueId, repoId: RepoId | null, key: string | null): string => JSON.stringify([id, repoId, key])
  const list = (): readonly Issue[] => [...shown.values()]
  const changed = (): void => emit('issues.update', list())

  function removeWhere(matches: (issue: Issue) => boolean): void {
    let removed = false
    for (const [at, issue] of shown) {
      if (matches(issue)) removed = shown.delete(at)
    }
    if (removed) changed()
  }

  return {
    set(id, params) {
      const { repoId = null, key = null, ...values } = params as { readonly repoId?: RepoId; readonly key?: string }
      finished.set(mark(id, repoId), repoId)
      const at = slot(id, repoId, key)
      const next = { id, repoId, key, values } as Issue
      if (isDeepStrictEqual(shown.get(at), next)) return
      shown.set(at, next)
      changed()
    },
    clear(id, { repoId = null, key = null }) {
      finished.set(mark(id, repoId), repoId)
      if (shown.delete(slot(id, repoId, key))) changed()
    },
    reset(id, { repoId = null }) {
      finished.delete(mark(id, repoId))
      removeWhere((issue) => issue.id === id && issue.repoId === repoId)
    },
    forgetRepo(repoId) {
      for (const [at, owner] of finished) {
        if (owner === repoId) finished.delete(at)
      }
      removeWhere((issue) => issue.repoId === repoId)
    },
    list,
    startGate: (repoId) => startGate(ISSUES, list(), (id, owner) => finished.has(mark(id, owner)), repoId),
  }
}

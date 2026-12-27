// Sorts the issues showing now into the places a screen puts them, from their scope and level alone.
import type { RepoId } from '@/utils/repos'

export interface ScreenRule {
  readonly scope: 'app' | 'repo'
  readonly level: 'error' | 'warning'
  readonly step?: number
}

export interface IssueScreens<T> {
  readonly appErrors: readonly T[]
  readonly appSteps: readonly T[]
  readonly appWarnings: readonly T[]
  readonly repoErrors: readonly T[]
  readonly repoWarnings: readonly T[]
}

/** `repoId` is the repository whose screen is open, or `null` on a screen that belongs to none. */
export function issueScreens<Id extends string, T extends { readonly id: Id; readonly repoId: RepoId | null }>(table: Readonly<Record<Id, ScreenRule>>, issues: readonly T[], repoId: RepoId | null): IssueScreens<T> {
  const app = issues.filter((issue) => table[issue.id].scope === 'app')
  const repo = repoId === null ? [] : issues.filter((issue) => table[issue.id].scope === 'repo' && issue.repoId === repoId)
  const errors = (list: readonly T[]) => list.filter((issue) => table[issue.id].level === 'error')
  const warnings = (list: readonly T[]) => list.filter((issue) => table[issue.id].level === 'warning')
  return {
    appErrors: errors(app).filter((issue) => table[issue.id].step === undefined),
    appSteps: errors(app).filter((issue) => table[issue.id].step !== undefined),
    appWarnings: warnings(app),
    repoErrors: errors(repo),
    repoWarnings: warnings(repo),
  }
}

export function reposWithErrors<Id extends string, T extends { readonly id: Id; readonly repoId: RepoId | null }>(table: Readonly<Record<Id, ScreenRule>>, issues: readonly T[]): ReadonlySet<RepoId> {
  return new Set(issues.flatMap((issue) => (issue.repoId !== null && table[issue.id].level === 'error' ? [issue.repoId] : [])))
}

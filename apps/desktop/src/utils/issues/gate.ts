import type { RepoId } from '@/utils/repos'

export type GateRule = { readonly scope: 'app' | 'repo' } & ({ readonly level: 'error'; readonly required?: true } | { readonly level: 'warning' })

export type GateResult<T> = { readonly kind: 'blocked'; readonly issues: readonly T[] } | { readonly kind: 'checking' } | { readonly kind: 'open' }

/** Whether new work may start in a repository. Fails closed: a required check that hasn't finished holds it. */
export function startGate<Id extends string, T extends { readonly id: Id; readonly repoId: RepoId | null }>(
  table: Readonly<Record<Id, GateRule>>,
  issues: readonly T[],
  finished: (id: Id, repoId: RepoId | null) => boolean,
  repoId: RepoId,
): GateResult<T> {
  const blocking = issues.filter((issue) => table[issue.id].level === 'error' && (issue.repoId === null || issue.repoId === repoId))
  if (blocking.length > 0) return { kind: 'blocked', issues: blocking }

  const pending = (Object.entries(table) as [Id, GateRule][]).some(
    ([id, rule]) => rule.level === 'error' && rule.required === true && !finished(id, rule.scope === 'app' ? null : repoId),
  )
  return pending ? { kind: 'checking' } : { kind: 'open' }
}

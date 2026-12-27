import type { GateResult } from '@/utils/issues/gate'
import type { ISSUES, Issue, IssueId, IssueValues } from '@/utils/issues/table'
import type { RepoId } from '@/utils/repos'

/** A repo issue needs its repository; an app issue refuses one. */
export type IssueTarget<I extends IssueId> = (typeof ISSUES)[I]['scope'] extends 'repo'
  ? { readonly repoId: RepoId; readonly key?: string }
  : { readonly repoId?: never; readonly key?: string }

export interface IssueStore {
  /** Shows the issue, or updates it, and marks its check finished. */
  readonly set: <I extends IssueId>(id: I, params: IssueTarget<I> & IssueValues<I>) => void
  readonly clear: <I extends IssueId>(id: I, target: IssueTarget<I>) => void
  /** Removes the issue under every key and marks its check unfinished. */
  readonly reset: <I extends IssueId>(id: I, target: Pick<IssueTarget<I>, 'repoId'>) => void
  readonly forgetRepo: (repoId: RepoId) => void
  readonly list: () => readonly Issue[]
  readonly startGate: (repoId: RepoId) => GateResult<Issue>
}

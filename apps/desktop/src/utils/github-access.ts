// When a failed GitHub read is worth reporting: lost access on the first clear answer, an outage only once it has stopped new work.
import type { SourceHealth } from '@/types/board'
import type { PipelineFailureKind } from '@/types/github'

const LOST_ACCESS: ReadonlySet<PipelineFailureKind> = new Set(['unauthenticated', 'app-not-installed', 'forbidden', 'storage-unavailable'])

interface ReportParams<T> {
  readonly failure: T | null
  readonly health: SourceHealth
  /** The tick has stopped new work for this repository. */
  readonly blind: boolean
}

export function reportedFailure<T extends { readonly kind: PipelineFailureKind }>({ failure, health, blind }: ReportParams<T>): T | null {
  if (failure === null || LOST_ACCESS.has(failure.kind)) return failure
  return blind && (health.consecutiveFailures >= 2 || health.deferredUntil !== null) ? failure : null
}

/** One failed read of an outage kind, which the screens treat as still loading. */
export function isFirstOutage(kind: PipelineFailureKind, health: SourceHealth): boolean {
  return !LOST_ACCESS.has(kind) && health.consecutiveFailures === 1 && health.deferredUntil === null
}

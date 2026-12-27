// Asks the main process for the issue list on a timer. A main process that stops answering can't
// report that itself, so the window raises the issue into the same cached list every screen reads.
import type { QueryClient } from '@tanstack/react-query'
import type { Issue } from '@/utils/issues/table'
import { invoke } from '@/renderer/data/invoke'
import { ipcQueryOptions } from '@/renderer/data/query'

export const HEARTBEAT_INTERVAL_MS = 5_000
/** Counted in ticks, not elapsed time, so a sleeping machine doesn't raise it on waking. */
const MISSED_TICKS = 3

const NOT_RESPONDING: Issue = { id: 'main-not-responding', repoId: null, key: null, values: {} }

export interface Heartbeat {
  readonly tick: () => void
}

export function createHeartbeat(client: QueryClient, ask: () => Promise<readonly Issue[]> = () => invoke('issues.list')): Heartbeat {
  const { queryKey } = ipcQueryOptions('issues.list')
  let waiting = false
  let missed = 0

  function raised(): boolean {
    return client.getQueryData(queryKey)?.some((issue) => issue.id === NOT_RESPONDING.id) === true
  }

  function answered(issues: readonly Issue[] | null): void {
    waiting = false
    if (!raised()) return
    client.setQueryData(queryKey, (known) => [...(issues ?? known?.filter((issue) => issue.id !== NOT_RESPONDING.id) ?? [])])
  }

  return {
    tick: () => {
      if (waiting) {
        missed += 1
        if (missed >= MISSED_TICKS && !raised()) client.setQueryData(queryKey, (known) => [...(known ?? []), NOT_RESPONDING])
        return
      }
      waiting = true
      missed = 0
      // A rejection is an answer too: the main process was there to refuse.
      void ask().then(answered, () => answered(null))
    },
  }
}

export function startHeartbeat(client: QueryClient): void {
  const heartbeat = createHeartbeat(client)
  setInterval(heartbeat.tick, HEARTBEAT_INTERVAL_MS)
}

import type { QueryClient } from '@tanstack/react-query'
import type { Issue } from '@/utils/issues/table'
import { ipcQueryOptions, useIpcQuery } from '@/renderer/data/query'

const NONE: readonly Issue[] = []

export function useIssues(): readonly Issue[] {
  return useIpcQuery('issues.list').data ?? NONE
}

/** For callers outside React, such as the keyboard map. */
export function currentIssues(client: QueryClient): readonly Issue[] {
  return client.getQueryData(ipcQueryOptions('issues.list').queryKey) ?? NONE
}

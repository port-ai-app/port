import type { IssueStore } from '@/types/issues'
import type { RuntimePreflight } from '@/types/runtime'
import { modelName, olderModels, type ModelReadings } from '@/utils/runtime/models'

export function reportOlderModel(issues: IssueStore, readings: ModelReadings, preflight: RuntimePreflight): void {
  const older = olderModels(readings, preflight)
  if (older.length === 0) {
    issues.clear('older-model', {})
    return
  }
  issues.set('older-model', { running: older.map((entry) => modelName(entry.reported)), newest: older.map((entry) => modelName(entry.newest)) })
}

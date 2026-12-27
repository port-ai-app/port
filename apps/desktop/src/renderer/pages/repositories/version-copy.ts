// Every string for the upgrade section.
import type { RepoCompatibility } from '@/utils/repos'

const LEGACY_VERSION = '0.0'

export function isLegacyConfig(compatibility: RepoCompatibility): boolean {
  return compatibility.repoVersion === LEGACY_VERSION
}

export const UPGRADE_RETRY = 'Try again'
export const OPEN_PR_LABEL = 'Open PR'

export function upgradeCardTitle(to: string): string {
  return `Upgrade config to ${to}`
}

export function upgradeCardDescription(from: string, to: string, legacy: boolean): string {
  return legacy ? 'This config predates port 2.0.' : `Config ${from} → ${to}.`
}

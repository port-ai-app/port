// The one table of app-wide and repo-wide problems. An entry says what is wrong, never how a screen shows it.
import type { IssueActionName } from '@/utils/issues/actions'
import type { RepoId } from '@/utils/repos'
import { listOf } from '@/utils/runtime/models'

export type IssueDefinition = {
  readonly scope: 'app' | 'repo'
  readonly title: string
  readonly text: (values: never) => string
  /** The setup step this issue belongs to, when it is one. */
  readonly step?: number
  // `required` marks a check that must finish before work starts.
} & ({ readonly level: 'error'; readonly required?: true } | { readonly level: 'warning' }) &
  ({ readonly actions: readonly Exclude<IssueActionName, 'copy-command'>[]; readonly command?: never } | { readonly actions: readonly IssueActionName[]; readonly command: string })

type VersionValues = { readonly repoVersion: string | null; readonly appVersion: string | null }

const notRespondingText: (values: object) => string = () => 'Port stopped responding. Quit and reopen it.'

export const ISSUES = {
  'config-upgrade-required': {
    scope: 'repo',
    level: 'error',
    required: true,
    title: 'Config upgrade required',
    text: ({ repoVersion, appVersion }: VersionValues) =>
      repoVersion === null || appVersion === null
        ? "This repository's config is out of date. Upgrade the repository config to continue."
        : `This repository's config is out of date on ${repoVersion}. Port requires ${appVersion}. Upgrade the repository config to continue.`,
    actions: ['review-upgrade'],
  },
  'port-too-old': {
    scope: 'repo',
    level: 'error',
    required: true,
    title: 'Port too old for this repository',
    text: ({ repoVersion }: VersionValues) =>
      repoVersion === null ? "This repository uses a config this version of port can't run." : `This repository uses config ${repoVersion}, which this version of port can't run.`,
    actions: ['update-port'],
  },
  'older-model': {
    scope: 'app',
    level: 'warning',
    title: 'A newer model is available',
    text: ({ running, newest }: { readonly running: readonly string[]; readonly newest: readonly string[] }) =>
      `Claude Code is running ${listOf(running)}, but ${listOf(newest)} ${newest.length > 1 ? 'are' : 'is'} available. Run \`claude update\` in a terminal.`,
    actions: ['copy-command'],
    command: 'claude update',
  },
  // Raised by the window alone: a main process that has stopped answering can't report it.
  'main-not-responding': {
    scope: 'app',
    level: 'error',
    title: 'Port stopped responding',
    text: notRespondingText,
    actions: [],
  },
} as const satisfies Record<string, IssueDefinition>

export type IssueId = keyof typeof ISSUES

export type IssueValues<I extends IssueId> = Parameters<(typeof ISSUES)[I]['text']>[0]

/** One issue showing now. `repoId` is null for an app issue. */
export type Issue = {
  [I in IssueId]: { readonly id: I; readonly repoId: RepoId | null; readonly key: string | null; readonly values: IssueValues<I> }
}[IssueId]

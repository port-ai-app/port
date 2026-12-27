import { describe, expect, it } from 'vitest'
import type { RepoId } from '@/utils/repos'
import { issueScreens, reposWithErrors, type IssueScreens, type ScreenRule } from '@/utils/issues/screens'

const REPO = 'repo-a' as RepoId
const OTHER = 'repo-b' as RepoId

const TABLE = {
  appError: { scope: 'app', level: 'error' },
  appStep: { scope: 'app', level: 'error', step: 1 },
  appWarning: { scope: 'app', level: 'warning' },
  repoError: { scope: 'repo', level: 'error' },
  repoWarning: { scope: 'repo', level: 'warning' },
} as const satisfies Record<string, ScreenRule>

type Id = keyof typeof TABLE

function issue(id: Id, repoId: RepoId | null = null) {
  return { id, repoId }
}

const NONE: IssueScreens<ReturnType<typeof issue>> = { appErrors: [], appSteps: [], appWarnings: [], repoErrors: [], repoWarnings: [] }

describe('issueScreens', () => {
  it.each([
    { name: 'an app error', shown: issue('appError'), place: 'appErrors' },
    { name: 'a setup step', shown: issue('appStep'), place: 'appSteps' },
    { name: 'an app warning', shown: issue('appWarning'), place: 'appWarnings' },
    { name: 'a repository error', shown: issue('repoError', REPO), place: 'repoErrors' },
    { name: 'a repository warning', shown: issue('repoWarning', REPO), place: 'repoWarnings' },
  ] as const)('puts $name in $place', ({ shown, place }) => {
    expect(issueScreens(TABLE, [shown], REPO)).toEqual({ ...NONE, [place]: [shown] })
  })

  it('leaves out another repository', () => {
    expect(issueScreens(TABLE, [issue('repoError', OTHER), issue('repoWarning', OTHER)], REPO)).toEqual(NONE)
  })

  it('leaves out every repository on a screen that belongs to none', () => {
    expect(issueScreens(TABLE, [issue('repoError', REPO)], null)).toEqual(NONE)
  })

  it('keeps two at once, in order', () => {
    const both = [issue('appError'), issue('appError')]
    expect(issueScreens(TABLE, both, null).appErrors).toEqual(both)
  })
})

describe('reposWithErrors', () => {
  it('names only the repositories with an error', () => {
    expect([...reposWithErrors(TABLE, [issue('repoError', REPO), issue('repoWarning', OTHER), issue('appError')])]).toEqual([REPO])
  })
})

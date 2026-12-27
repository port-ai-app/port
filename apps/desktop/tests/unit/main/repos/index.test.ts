import { describe, expect, it } from 'vitest'
import { createIssueStore } from '@/main/app/issues'
import type { Platform } from '@/main/platform'
import { createRepos } from '@/main/repos'
import { writeRegistry } from '@/main/repos/registry-store'
import type { CommandResult } from '@/types/platform'
import legacy from '../../../fixtures/port-config/0.0.json'
import pkg from '../../../../package.json'
import { createFakePlatform } from '../../../support/fake-platform'

const git = (args: readonly string[], cwd?: string): Promise<CommandResult> => {
  if (args[0] === 'rev-parse') return Promise.resolve({ ok: true, stdout: args[1] === '--show-toplevel' ? `${cwd}\n` : 'abc\n', stderr: '' })
  if (args[0] === 'show' && args[1] === 'refs/remotes/origin/HEAD:.claude/port.config.json') {
    return Promise.resolve({ ok: true, stdout: JSON.stringify(legacy), stderr: '' })
  }
  return Promise.resolve({ ok: false, kind: 'nonzero', code: 128, stdout: '', stderr: 'path does not exist' })
}

describe('createRepos add', () => {
  it('does not bring back the issue of a repository removed while the folder dialog was open', async () => {
    const base = createFakePlatform()
    const issues = createIssueStore({ emit: () => undefined })
    let whileOpen: () => Promise<string> = () => Promise.resolve('/work/kept')
    const platform = {
      ...base,
      git,
      fs: { ...base.fs, stat: () => Promise.resolve({ ok: true, value: { kind: 'directory' } }) },
      info: () => ({ ...base.info(), app: pkg.version }),
      dialogs: { ...base.dialogs, chooseDirectory: () => whileOpen() },
    } as unknown as Platform
    await writeRegistry(platform, platform.paths.userData, ['/work/gone', '/work/kept'])
    const repos = createRepos(platform, issues)
    const listed = await repos.list()
    const [gone, kept] = (listed.ok ? listed.repositories.map((entry) => entry.id) : [])
    expect(issues.list()).toHaveLength(2)

    whileOpen = async () => {
      await repos.remove(gone!)
      issues.forgetRepo(gone!)
      return '/work/kept'
    }
    const added = await repos.add()

    expect(added).toMatchObject({ ok: true, outcome: 'already-registered' })
    expect(issues.list().map((issue) => issue.repoId)).toEqual([kept])
  })
})

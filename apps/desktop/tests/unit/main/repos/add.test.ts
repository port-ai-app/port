import { describe, expect, it, vi } from 'vitest'
import { createRepos } from '@/main/repos'
import type { CommandResult } from '@/types/platform'
import { createFakePlatform } from '../../../support/fake-platform'

const ROOT = '/work/demo'

const failure = (code: number, stderr: string): CommandResult => ({ ok: false, kind: 'nonzero', code, stdout: '', stderr })

function reposWith(toplevel: CommandResult) {
  const platform = createFakePlatform()
  const writeJsonAtomic = vi.fn(platform.fs.writeJsonAtomic)
  const repos = createRepos(
    {
      ...platform,
      fs: { ...platform.fs, writeJsonAtomic },
      dialogs: { ...platform.dialogs, chooseDirectory: () => Promise.resolve(`${ROOT}/src`) },
      git: (args) => Promise.resolve(args[1] === '--show-toplevel' ? toplevel : failure(128, 'no such ref')),
    },
    { set: () => {}, clear: () => {}, reset: () => {} } as never,
  )
  return { repos, writeJsonAtomic }
}

describe('repos.add', () => {
  it.each([
    { name: 'a folder without Git', toplevel: failure(128, 'fatal: not a git repository'), kind: 'no-git-repository' },
    { name: 'a folder owned by another user', toplevel: failure(128, 'fatal: add it to safe.directory'), kind: 'git-failed' },
    { name: 'Git not installed', toplevel: { ok: false, kind: 'not-found', command: 'git', searched: [] } as const, kind: 'git-failed' },
  ])('refuses $name and writes nothing', async ({ toplevel, kind }) => {
    const { repos, writeJsonAtomic } = reposWith(toplevel)

    expect(await repos.add()).toMatchObject({ ok: false, kind })
    expect(writeJsonAtomic).not.toHaveBeenCalled()
  })

  it('registers the repository root when a subfolder is picked', async () => {
    const { repos } = reposWith({ ok: true, stdout: `${ROOT}\n`, stderr: '' })

    const result = await repos.add()

    expect(result.ok && result.outcome === 'added' && result.repositories.map((entry) => entry.path.replace(/\\/g, '/'))).toEqual([ROOT])
  })
})

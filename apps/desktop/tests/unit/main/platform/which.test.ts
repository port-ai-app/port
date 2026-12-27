import { describe, expect, it } from 'vitest'
import { createWhich } from '@/main/platform/which'

const probeOf = (...present: readonly string[]) => (candidate: string) => Promise.resolve(present.includes(candidate))

describe('which', () => {
  it.each([
    {
      platform: 'win32' as const,
      env: { PATH: 'C:\\port\\node_modules\\.bin;C:\\Users\\me\\.local\\bin', PATHEXT: '.EXE;.CMD' },
      project: 'C:\\port\\node_modules\\.bin\\claude.cmd',
      installed: 'C:\\Users\\me\\.local\\bin\\claude.exe',
    },
    {
      platform: 'linux' as const,
      env: { PATH: '/port/node_modules/.bin:/home/me/.local/bin' },
      project: '/port/node_modules/.bin/claude',
      installed: '/home/me/.local/bin/claude',
    },
  ])("skips a project's own copy on $platform", async ({ platform, env, project, installed }) => {
    expect(await createWhich().which({ command: 'claude', env, platform, probe: probeOf(project, installed) })).toEqual({ ok: true, path: installed })
    expect(await createWhich().which({ command: 'claude', env, platform, probe: probeOf(project) })).toMatchObject({ ok: false, kind: 'not-found' })
  })

  it('still honours an explicit override inside a project', async () => {
    const path = '/port/node_modules/.bin/claude'
    expect(await createWhich().which({ command: 'claude', env: { PATH: '', PORT_CLAUDE_PATH: path }, platform: 'linux', probe: probeOf(path) })).toEqual({ ok: true, path })
  })
})

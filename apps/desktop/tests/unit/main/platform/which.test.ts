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

  it('searches again once a found program is gone', async () => {
    const lookup = createWhich()
    const find = (...present: readonly string[]) => lookup.which({ command: 'gh', env: { PATH: '/a:/b' }, platform: 'linux', probe: probeOf(...present) })
    await find('/a/gh')

    expect(await find('/b/gh')).toEqual({ ok: true, path: '/b/gh' })
    expect(await find()).toMatchObject({ ok: false, kind: 'not-found' })
  })

  it('still honours an explicit override inside a project', async () => {
    const path = '/port/node_modules/.bin/claude'
    expect(await createWhich().which({ command: 'claude', env: { PATH: '', PORT_CLAUDE_PATH: path }, platform: 'linux', probe: probeOf(path) })).toEqual({ ok: true, path })
  })
})

describe('which with a Windows launcher', () => {
  const NPM = 'C:\\npm\\claude.cmd'
  const NATIVE = 'C:\\native\\claude.exe'
  const NPM_TEXT = '@ECHO off\r\nSETLOCAL\r\nCALL :find_dp0\r\n"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*\r\n'
  const NPM_EXE = 'C:\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe'
  const PNPM_TEXT = '@SETLOCAL\r\n@"%~dp0\\..\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*\r\n'
  const PNPM_EXE = 'C:\\@anthropic-ai\\claude-code\\bin\\claude.exe'
  const SCRIPT_TEXT = 'IF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\n"%dp0%\\node.exe" "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n'

  const find = (text: string | null, present: readonly string[], env: Record<string, string> = {}) =>
    createWhich().which({
      command: 'claude',
      env: { PATH: 'C:\\npm;C:\\native', PATHEXT: '.EXE;.CMD', ...env },
      platform: 'win32',
      probe: probeOf(...present),
      readLauncher: () => Promise.resolve(text),
    })

  it.each([
    { name: 'npm', text: NPM_TEXT, present: [NPM, NPM_EXE, NATIVE], path: NPM_EXE },
    { name: 'pnpm', text: PNPM_TEXT, present: [NPM, PNPM_EXE, NATIVE], path: PNPM_EXE },
    { name: 'a launcher whose program is missing, with another install', text: NPM_TEXT, present: [NPM, NATIVE], path: NATIVE },
    { name: 'a launcher that runs a script, with another install', text: SCRIPT_TEXT, present: [NPM, 'C:\\npm\\node.exe', NATIVE], path: NATIVE },
    { name: 'a launcher that runs a script, alone', text: SCRIPT_TEXT, present: [NPM, 'C:\\npm\\node.exe'], path: NPM },
    { name: 'an unreadable launcher, alone', text: null, present: [NPM], path: NPM },
  ])('resolves $name', async ({ text, present, path }) => {
    expect(await find(text, present)).toEqual({ ok: true, path })
  })

  it('follows an override that names a launcher', async () => {
    expect(await find(NPM_TEXT, [NPM, NPM_EXE, NATIVE], { PORT_CLAUDE_PATH: NPM })).toEqual({ ok: true, path: NPM_EXE })
  })
})

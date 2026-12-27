import { access as fsAccess, constants, readFile } from 'node:fs/promises'
import { posix as posixImpl, win32 as win32Impl } from 'node:path'
import type { WhichResult, WhichOptions, WhichEnv } from '@/types/platform'

type WhichPlatform = 'darwin' | 'linux' | 'win32'

// A GUI-launched process inherits no login-shell `PATH`; a login shell is never spawned to harvest
// one — that is exactly the POSIX-only shell-out this layer forbids.
const FALLBACK_DIRS: Readonly<Record<WhichPlatform, readonly string[]>> = {
  darwin: ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'],
  linux: ['/usr/local/bin', '/usr/bin'],
  win32: ['C:\\Program Files\\Git\\cmd', 'C:\\Program Files\\Git\\bin', 'C:\\Program Files\\GitHub CLI', 'C:\\Program Files\\nodejs'],
}

/** Derived from the injected `env`, never `os.homedir()` — the latter would leak the host's real
 *  home directory into a simulated test. */
const COMMAND_FALLBACK_DIRS: Readonly<Record<string, (env: WhichEnv, platform: WhichPlatform) => readonly string[]>> = {
  claude: (env, platform) => {
    const impl = pathImplFor(platform)
    if (platform === 'win32') {
      const dirs: string[] = []
      const localAppData = env.LOCALAPPDATA
      if (localAppData !== undefined && localAppData !== '') {
        dirs.push(impl.join(localAppData, 'Programs', 'claude'), impl.join(localAppData, 'claude'))
      }
      const appData = env.APPDATA
      if (appData !== undefined && appData !== '') dirs.push(impl.join(appData, 'npm'))
      const userProfile = env.USERPROFILE
      if (userProfile !== undefined && userProfile !== '') dirs.push(impl.join(userProfile, '.local', 'bin'))
      return dirs
    }
    const home = env.HOME
    if (home === undefined || home === '') return []
    return [impl.join(home, '.local', 'bin'), impl.join(home, '.claude', 'local'), impl.join(home, '.bun', 'bin'), impl.join(home, '.npm-global', 'bin')]
  },
}

function normalizePlatform(platform: NodeJS.Platform): WhichPlatform {
  if (platform === 'win32') return 'win32'
  if (platform === 'darwin') return 'darwin'
  return 'linux'
}

/** The target platform's own `path.join` — never the host's, since `which` is exercised against
 *  a simulated platform from either test host. */
function pathImplFor(platform: WhichPlatform) {
  return platform === 'win32' ? win32Impl : posixImpl
}

function delimiterFor(platform: WhichPlatform): string {
  return platform === 'win32' ? ';' : ':'
}

/** A package manager puts these first on `PATH` for a script such as `pnpm dev`; they hold a project's own tools, never the operator's install. */
function isProjectBin(dir: string): boolean {
  return /[\\/]node_modules[\\/]\.bin[\\/]?$/.test(dir)
}

function overrideEnvName(command: string): string {
  return `PORT_${command.toUpperCase()}_PATH`
}

function candidateNames(command: string, platform: WhichPlatform, env: WhichEnv): readonly string[] {
  if (platform !== 'win32') return [command]
  const pathext = env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD'
  const exts = pathext.split(';').filter((ext) => ext !== '')
  return exts.map((ext) => `${command}${ext.toLowerCase()}`)
}

async function defaultProbe(candidate: string): Promise<boolean> {
  try {
    await fsAccess(candidate, constants.X_OK)
    return true
  } catch {
    return false
  }
}

async function defaultReadLauncher(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

/** The `<command>.exe` an npm or pnpm launcher runs, relative to the launcher's folder, or `null`. An older launcher that runs `node.exe` with a script has none. */
function launcherTarget(text: string, command: string): string | null {
  for (const [, target = ''] of text.matchAll(/"%~?dp0%?\\([^"%]+\.exe)"/gi)) {
    if (win32Impl.basename(target).toLowerCase() === `${command}.exe`) return target
  }
  return null
}

// `createWhich()` gives tests a fresh cache; the default export is the one process-lifetime instance.
export function createWhich(): { which: (options: WhichOptions) => Promise<WhichResult> } {
  const cache = new Map<string, string>()

  async function which(options: WhichOptions): Promise<WhichResult> {
    const platform = normalizePlatform(options.platform)
    const cacheKey = `${platform}:${options.command}`
    const probe = options.probe ?? defaultProbe
    const cached = cache.get(cacheKey)
    if (cached !== undefined) {
      // An uninstalled program is searched for again.
      if (await probe(cached)) return { ok: true, path: cached }
      cache.delete(cacheKey)
    }

    const readLauncher = options.readLauncher ?? defaultReadLauncher
    const searched: string[] = []

    // Commands are spawned without a shell, which can't run a Windows `.cmd` or `.bat` file.
    async function runnable(candidate: string): Promise<string | null> {
      if (platform !== 'win32' || !/\.(cmd|bat)$/i.test(candidate)) return candidate
      const target = launcherTarget((await readLauncher(candidate)) ?? '', options.command)
      if (target === null) return null
      const path = win32Impl.join(win32Impl.dirname(candidate), target)
      return (await probe(path)) ? path : null
    }
    let launcher: string | null = null

    const override = options.env[overrideEnvName(options.command)]
    if (override !== undefined && override !== '') {
      searched.push(override)
      if (await probe(override)) {
        const path = (await runnable(override)) ?? override
        cache.set(cacheKey, path)
        return { ok: true, path }
      }
    }

    const names = candidateNames(options.command, platform, options.env)
    const impl = pathImplFor(platform)
    const pathDirs = (options.env.PATH ?? '').split(delimiterFor(platform)).filter((dir) => dir !== '' && !isProjectBin(dir))
    const commandFallbacks = COMMAND_FALLBACK_DIRS[options.command]?.(options.env, platform) ?? []
    const dirs = [...pathDirs, ...FALLBACK_DIRS[platform], ...commandFallbacks]

    for (const dir of dirs) {
      for (const name of names) {
        const candidate = impl.join(dir, name)
        searched.push(candidate)
        if (await probe(candidate)) {
          const path = await runnable(candidate)
          if (path !== null) {
            cache.set(cacheKey, path)
            return { ok: true, path }
          }
          launcher ??= candidate
        }
      }
    }

    // Reported rather than hidden, so the caller can say it was found but doesn't run.
    if (launcher !== null) return { ok: true, path: launcher }
    return { ok: false, kind: 'not-found', command: options.command, searched }
  }

  return { which }
}

const defaultWhich = createWhich()

export const which: (options: WhichOptions) => Promise<WhichResult> = defaultWhich.which

import { describe, expect, it } from 'vitest'
import type { BoardSnapshot } from '@/types/board'
import type { GitHubTransport } from '@/types/platform'
import type { InstallationTokenRead, TokenProvider } from '@/types/token'
import { fakeGit, offlineGithub, readyEntry, readyItemTransport, watcherRig } from '../fixtures/watcher-harness'

const ENTRY = readyEntry('repo-1', '/repo', 'o/a')
const GRANTED: InstallationTokenRead = { ok: true, token: 't', expiresAt: '2030-01-01T00:00:00Z' }

/** A watcher whose mint and GitHub replies a test switches between reads. */
function rig() {
  const world: { mint: InstallationTokenRead; github: GitHubTransport } = { mint: GRANTED, github: readyItemTransport('octo', ['octo'], undefined, ['port', 'ready']) }
  const tokens: TokenProvider = { get: () => Promise.resolve(world.mint) }
  const github: GitHubTransport = (request) => world.github(request)
  // The issue half is read in main, the pull half by the engine: both see the same GitHub.
  const harness = watcherRig({ repositories: [ENTRY], tokens, github, platform: { githubHttp: github, git: fakeGit({ worktreeList: 0 }) } })
  const snapshots: BoardSnapshot[] = []
  const watcher = harness.watch({ onSnapshot: (snapshot) => snapshots.push(snapshot) })
  const read = async (afterMs: number): Promise<BoardSnapshot> => {
    harness.clock.advance(afterMs)
    return watcher.refresh({ source: 'github' })
  }
  return { world, read, snapshots }
}

const failureOf = (snapshot: BoardSnapshot) => snapshot.health[0]?.githubFailure
const itemsOf = (snapshot: BoardSnapshot) => {
  const repository = snapshot.state.repositories[0]
  return repository?.ok === true ? repository.items : []
}

describe('lost GitHub access', () => {
  it('keeps the last good items and names an App removed during use', async () => {
    const { world, read } = rig()
    const first = await read(0)
    expect(first.state.repositories[0]).toMatchObject({ ok: true, items: [{ number: 42 }] })
    world.mint = { ok: false, kind: 'app-not-installed', message: 'gone' }

    const snapshot = await read(61_000)

    expect(itemsOf(snapshot)).toHaveLength(1)
    expect(failureOf(snapshot)?.kind).toBe('app-not-installed')
  })

  it('says nothing about one failed read, even once the data is stale', async () => {
    const { world, read, snapshots } = rig()
    await read(0)
    const good = world.github
    world.github = offlineGithub
    await read(91_000)
    world.github = good
    await read(1_000)

    expect(snapshots.filter((snapshot) => failureOf(snapshot) !== undefined)).toEqual([])
  })

  it('does not report a rejected Linear key as a GitHub sign-out', async () => {
    const linear = { ...ENTRY, config: { ...ENTRY.config, tracker: 'linear' as const } }
    const harness = watcherRig({
      repositories: [linear],
      platform: { githubHttp: offlineGithub, git: fakeGit({ worktreeList: 0 }) },
      engine: { refreshGithub: () => Promise.resolve({ ok: false, at: '2026-01-01T00:00:00Z', error: 'key rejected', failureKind: 'unauthenticated', failedHalf: 'issue' }) },
    })

    const snapshot = await harness.watch().refresh({ source: 'github' })

    expect(failureOf(snapshot)).toBeUndefined()
  })

  it('drops an earlier GitHub failure once only the Linear half fails', async () => {
    const linear = { ...ENTRY, config: { ...ENTRY.config, tracker: 'linear' as const } }
    let failedHalf: 'issue' | 'pull-request' = 'pull-request'
    const harness = watcherRig({
      repositories: [linear],
      platform: { githubHttp: offlineGithub, git: fakeGit({ worktreeList: 0 }) },
      engine: { refreshGithub: () => Promise.resolve({ ok: false, at: '2026-01-01T00:00:00Z', error: 'gone', failureKind: 'app-not-installed', failedHalf }) },
    })
    const watcher = harness.watch()
    expect(failureOf(await watcher.refresh({ source: 'github' }))?.kind).toBe('app-not-installed')
    failedHalf = 'issue'
    harness.clock.advance(61_000)

    expect(failureOf(await watcher.refresh({ source: 'github' }))).toBeUndefined()
  })

  it('reports an outage that fails twice and clears it on the next good read', async () => {
    const { world, read } = rig()
    await read(0)
    const good = world.github
    world.github = offlineGithub
    await read(91_000)

    expect(failureOf(await read(61_000))?.kind).toBe('network')

    world.github = good
    expect(failureOf(await read(61_000))).toBeUndefined()
  })
})

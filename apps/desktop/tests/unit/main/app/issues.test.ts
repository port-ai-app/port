import { describe, expect, it } from 'vitest'
import { createIssueStore } from '@/main/app/issues'
import type { IssueStore } from '@/types/issues'
import type { RepoId } from '@/utils/repos'
import { callAction, watcherContext } from '../../../support/context'
import { readyEntry } from '../../../support/repo-config'

const REPO = 'repo-a' as RepoId
const OTHER = 'repo-b' as RepoId
const OLD = { repoVersion: '1.4', appVersion: '1.6' }
const NEW = { repoVersion: '1.5', appVersion: '1.6' }

const ID = 'config-upgrade-required'
const setAt = (store: IssueStore, repoId: RepoId, key?: string) => store.set(ID, { repoId, ...(key === undefined ? {} : { key }), ...OLD })
const shownOf = (store: IssueStore) => store.list().map(({ repoId, key, values }) => [repoId, key, (values as typeof OLD).repoVersion])

describe('createIssueStore', () => {
  it.each<{ name: string; run: (store: IssueStore) => void; shown: readonly unknown[]; emits: number }>([
    { name: 'set', run: (store) => setAt(store, REPO), shown: [[REPO, null, '1.4']], emits: 1 },
    {
      name: 'update in place',
      run: (store) => {
        setAt(store, REPO)
        setAt(store, OTHER)
        store.set(ID, { repoId: REPO, ...NEW })
      },
      shown: [[REPO, null, '1.5'], [OTHER, null, '1.4']],
      emits: 3,
    },
    {
      name: 'an unchanged set',
      run: (store) => {
        setAt(store, REPO)
        setAt(store, REPO)
      },
      shown: [[REPO, null, '1.4']],
      emits: 1,
    },
    {
      name: 'clear',
      run: (store) => {
        setAt(store, REPO)
        store.clear(ID, { repoId: REPO })
        store.clear(ID, { repoId: REPO })
      },
      shown: [],
      emits: 2,
    },
    {
      name: 'two keys in one repository',
      run: (store) => {
        setAt(store, REPO, 'a')
        setAt(store, REPO, 'b')
        store.clear(ID, { repoId: REPO, key: 'a' })
      },
      shown: [[REPO, 'b', '1.4']],
      emits: 3,
    },
    {
      name: 'reset removes every key',
      run: (store) => {
        setAt(store, REPO, 'a')
        setAt(store, REPO, 'b')
        store.reset(ID, { repoId: REPO })
      },
      shown: [],
      emits: 3,
    },
  ])('$name', ({ run, shown, emits }) => {
    const events: unknown[] = []
    const store = createIssueStore({ emit: (_event, issues) => events.push(issues) })

    run(store)

    expect(shownOf(store)).toEqual(shown)
    expect(events).toHaveLength(emits)
  })

  it("leaves only the other repository's issues once one is removed", async () => {
    const compatibility = { state: 'upgrade-required', repoVersion: '1.4', appVersion: '1.6' } as const
    const ctx = watcherContext({ repositories: [readyEntry({ id: REPO, compatibility }), readyEntry({ id: OTHER, compatibility })], engine: { forgetRepo: () => Promise.resolve() } })
    await ctx.ready
    await ctx.repos.list()

    await callAction(ctx, 'repos.remove', { id: REPO })

    expect((await callAction(ctx, 'issues.list')).map((issue) => issue.repoId)).toEqual([OTHER])
  })
})

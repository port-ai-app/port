import { describe, expect, it } from 'vitest'
import { startGate, type GateRule } from '@/utils/issues/gate'
import type { RepoId } from '@/utils/repos'

const REPO = 'repo-a' as RepoId
const OTHER = 'repo-b' as RepoId

type Id = 'app-error' | 'app-warning' | 'repo-error' | 'repo-warning' | 'repo-required' | 'app-required'

const TABLE: Record<Id, GateRule> = {
  'app-error': { scope: 'app', level: 'error' },
  'app-warning': { scope: 'app', level: 'warning' },
  'repo-error': { scope: 'repo', level: 'error' },
  'repo-warning': { scope: 'repo', level: 'warning' },
  'repo-required': { scope: 'repo', level: 'error', required: true },
  'app-required': { scope: 'app', level: 'error', required: true },
}

const ALL_FINISHED = [`app-required:null`, `repo-required:${REPO}`]

describe('startGate', () => {
  it.each<{ name: string; issues: readonly { id: Id; repoId: RepoId | null }[]; finished?: readonly string[]; kind: string }>([
    { name: 'nothing showing', issues: [], kind: 'open' },
    { name: 'an app error', issues: [{ id: 'app-error', repoId: null }], kind: 'blocked' },
    { name: 'an app warning', issues: [{ id: 'app-warning', repoId: null }], kind: 'open' },
    { name: "this repository's error", issues: [{ id: 'repo-error', repoId: REPO }], kind: 'blocked' },
    { name: "this repository's warning", issues: [{ id: 'repo-warning', repoId: REPO }], kind: 'open' },
    { name: "another repository's error", issues: [{ id: 'repo-error', repoId: OTHER }], kind: 'open' },
    { name: 'an unfinished repo check', issues: [], finished: ['app-required:null', `repo-required:${OTHER}`], kind: 'checking' },
    { name: 'an unfinished app check', issues: [], finished: [`repo-required:${REPO}`], kind: 'checking' },
    { name: 'an error beside an unfinished check', issues: [{ id: 'app-error', repoId: null }], finished: [], kind: 'blocked' },
  ])('$name is $kind', ({ issues, finished = ALL_FINISHED, kind }) => {
    expect(startGate(TABLE, issues, (id, repoId) => finished.includes(`${id}:${repoId}`), REPO).kind).toBe(kind)
  })
})

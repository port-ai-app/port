// Whether Port can write to a registered repository, and whether Claude trusts its folder. The token itself is dropped here.
import type { AppContext } from '@/main/app/context'
import { readOrigin } from '@/main/repos/config/harness'
import { folderTrustOf } from '@/main/repos/config/trust'
import { repoSlugOf } from '@/main/repos/adopt/detect'
import type { RepoAccess, RepoAccessStatus } from '@/types/repo-access'
import type { RepoId, RepositoryEntry } from '@/utils/repos'

type AccessContext = Pick<AppContext, 'repos' | 'git' | 'fs' | 'claudeConfigFile' | 'tokenCache' | 'clock'>

async function accessOf(ctx: AccessContext, entry: RepositoryEntry): Promise<RepoAccess> {
  let repo: string
  if ('config' in entry) {
    repo = entry.config.repo
  } else {
    const origin = await readOrigin(ctx, entry.path)
    if (origin.kind === 'failed') return { kind: 'unknown', reason: 'git-failed', message: origin.message }
    if (origin.kind === 'missing') return { kind: 'origin-missing' }
    const slug = repoSlugOf(origin.url)
    if (slug === null) return { kind: 'origin-not-github' }
    repo = slug
  }

  const [owner = '', name = ''] = repo.split('/')
  const token = await ctx.tokenCache.get({ owner, name }, { refresh: true })
  if (token.ok) return { kind: 'has-access', repo }
  switch (token.kind) {
    case 'app-not-installed':
      return { kind: 'app-not-installed', repo, installUrl: token.installUrl ?? null }
    case 'forbidden':
      return { kind: 'no-write-access', repo }
    case 'signed-out':
    case 'service-unreachable':
      return { kind: 'unknown', reason: token.kind, message: token.message }
  }
}

export async function readRepoAccess(ctx: AccessContext, repoId: RepoId): Promise<RepoAccessStatus> {
  const checkedAt = ctx.clock.now().toISOString()
  const list = await ctx.repos.list()
  if (!list.ok) throw new Error(`'repos.access' ${list.message}`)
  const entry = list.repositories.find((repository) => repository.id === repoId)
  if (entry === undefined) throw new Error(`'repos.access' no repository is registered with id '${repoId}'`)

  return { checkedAt, path: entry.path, trust: await folderTrustOf(ctx, entry.path), access: await accessOf(ctx, entry) }
}

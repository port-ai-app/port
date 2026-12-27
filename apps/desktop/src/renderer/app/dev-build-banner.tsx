// The window-wide banner that marks a build not made from a release tag. It cannot be dismissed.
import { ErrorBanner } from '@/renderer/components/error-banner'
import { useIpcQuery } from '@/renderer/data/query'
import { parseBuildCommit } from '@/utils/about/version'

export function DevBuildBanner() {
  const query = useIpcQuery('app.info')
  if (query.status !== 'success' || query.data.releaseBuild) return null
  const commit = parseBuildCommit(query.data.commit)
  const source = commit === null ? 'commit unknown' : `commit ${commit.hash}${commit.dirty ? ' with uncommitted changes' : ''}`
  return <ErrorBanner tone="attention" className="shrink-0 rounded-none justify-center border-0 bg-dev-build px-4 text-dev-build-foreground select-text [&>div]:flex-initial" message={`Development version, ${source}`} />
}

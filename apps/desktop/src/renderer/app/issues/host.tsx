// The one place issues reach the screen: warning banners above the page, the error page in place of a
// repository screen, and the pop-up beside the app.
import { useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { AppErrorDialog } from '@/renderer/app/issues/app-error-dialog'
import { IssueActions, IssueText } from '@/renderer/app/issues/issue-parts'
import { RepoErrorPage } from '@/renderer/app/issues/repo-error-page'
import { activeRepoScreen } from '@/renderer/app/repo-nav-model'
import { ErrorBanner } from '@/renderer/components/error-banner'
import { useIssues } from '@/renderer/data/issues'
import { useIpcQuery } from '@/renderer/data/query'
import { issueScreens } from '@/utils/issues/screens'
import { ISSUES } from '@/utils/issues/table'
import { isReadyRepo, type RepoId } from '@/utils/repos'

function useRepoName(repoId: RepoId | null): string {
  const repos = useIpcQuery('repos.list')
  const entry = repos.data?.ok === true ? repos.data.repositories.find((candidate) => candidate.id === repoId) : undefined
  if (entry === undefined) return ''
  return isReadyRepo(entry) ? entry.config.repo : entry.displayName
}

export function IssueHost({ children }: { readonly children: ReactNode }) {
  const location = useLocation()
  const searchRepo = (location.search as { readonly repo?: RepoId | null }).repo
  const repoId = activeRepoScreen(location.pathname, searchRepo)?.repoId ?? null
  const issues = useIssues()
  const name = useRepoName(repoId)
  const { appErrors, appWarnings, repoErrors, repoWarnings } = issueScreens(ISSUES, issues, repoId)
  const warnings = [...appWarnings, ...repoWarnings]
  return (
    <>
      {warnings.length === 0 ? null : (
        <div data-slot="issue-warnings" className="shrink-0 divide-y divide-border border-b border-border">
          {warnings.map((issue) => (
            <ErrorBanner key={`${issue.id}:${issue.repoId ?? ''}:${issue.key ?? ''}`} tone="attention" className="rounded-none border-0 px-4" message={<IssueText issue={issue} />} actions={<IssueActions issue={issue} variant="attention-outline" />} />
          ))}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-auto">{repoErrors.length > 0 ? <RepoErrorPage name={name} errors={repoErrors} /> : children}</div>
      <AppErrorDialog errors={appErrors} open={appErrors.length > 0} />
    </>
  )
}

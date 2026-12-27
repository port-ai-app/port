// What a repository's four screens show in place of the page while the repository has an error.
import { CircleAlert } from 'lucide-react'
import { ERROR_PILL, repoErrorSubtitle, repoErrorTitle } from '@/renderer/app/issues/copy'
import { IssueActions, IssueText } from '@/renderer/app/issues/issue-parts'
import { ScreenHeader } from '@/renderer/components/screen-header'
import { StatusPill } from '@/renderer/components/status-pill'
import { ISSUES, type Issue } from '@/utils/issues/table'

export function RepoErrorPage({ name, errors }: { readonly name: string; readonly errors: readonly Issue[] }) {
  return (
    <div data-slot="repo-error-page" className="flex min-h-0 flex-1 flex-col">
      <ScreenHeader className="gap-2">
        <span className="min-w-0 truncate">{name}</span>
        <StatusPill status="danger" label={ERROR_PILL} />
      </ScreenHeader>
      <div className="min-h-0 flex-1 overflow-auto p-6">
        <div className="mx-auto flex w-full max-w-182 flex-col gap-4 wrap-anywhere">
          <div className="flex flex-col gap-1">
            <h1 className="text-heading font-medium text-foreground">{repoErrorTitle(name)}</h1>
            <p className="text-body text-foreground-secondary">{repoErrorSubtitle(errors.length)}</p>
          </div>
          {errors.map((issue) => (
            <section key={`${issue.id}:${issue.key ?? ''}`} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
              <h2 className="flex items-center gap-2 text-body font-semibold text-foreground">
                <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-danger-pill-foreground" />
                {ISSUES[issue.id].title}
              </h2>
              <p className="text-body text-foreground-secondary">
                <IssueText issue={issue} />
              </p>
              <div className="flex justify-end">
                <IssueActions issue={issue} variant="default" />
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

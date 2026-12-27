// The pop-up over the whole window for app-wide errors. It has no close control: it goes when the errors do.
import { useState, type ReactNode } from 'react'
import { APP_ERROR_TITLE, appErrorSubtitle } from '@/renderer/app/issues/copy'
import { IssueActions, IssueText } from '@/renderer/app/issues/issue-parts'
import { ErrorBanner } from '@/renderer/components/error-banner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/renderer/components/ui/dialog'
import type { Issue } from '@/utils/issues/table'

interface AppErrorDialogProps {
  readonly errors: readonly Issue[]
  /** Unmet setup steps, listed under the errors. */
  readonly steps?: ReactNode
  readonly open: boolean
}

export function AppErrorDialog({ errors, steps, open }: AppErrorDialogProps) {
  // Keeps the last errors on screen while the pop-up fades out.
  const [shown, setShown] = useState(errors)
  if (open && errors !== shown) setShown(errors)

  return (
    <Dialog open={open}>
      <DialogContent data-slot="app-error-dialog" showCloseButton={false} onEscapeKeyDown={(event) => event.preventDefault()} onInteractOutside={(event) => event.preventDefault()} className="sm:max-w-160">
        <DialogHeader>
          <DialogTitle>{APP_ERROR_TITLE}</DialogTitle>
          <DialogDescription>{appErrorSubtitle(shown.length)}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {shown.map((issue) => (
            <ErrorBanner key={`${issue.id}:${issue.key ?? ''}`} message={<IssueText issue={issue} />} actions={<IssueActions issue={issue} variant="danger-outline" />} />
          ))}
          {steps}
        </div>
      </DialogContent>
    </Dialog>
  )
}

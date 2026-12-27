// The words and buttons of one issue, shared by the pop-up, the repository error page and the warning banners.
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button, type ButtonVariant } from '@/renderer/components/ui/button'
import { COMMAND_COPIED, commandNotCopied } from '@/renderer/app/issues/copy'
import { ROUTE_IDS } from '@/renderer/app/routes'
import { updatePort, useUpdateCheckPending } from '@/renderer/app/update/actions'
import { DownloadControls } from '@/renderer/app/update/download-controls'
import { downloadViewOf, statusOf } from '@/renderer/app/update/model'
import { useUpdateDownload } from '@/renderer/app/update/use-update-download'
import { useUpdateState } from '@/renderer/app/update/use-update-state'
import { ISSUE_ACTIONS, type IssueActionName } from '@/utils/issues/actions'
import { ISSUES, type Issue, type IssueDefinition } from '@/utils/issues/table'
import type { RepoId } from '@/utils/repos'

/** Backticked parts of an issue's text are commands, set in mono. */
export function IssueText({ issue }: { readonly issue: Issue }) {
  const text = ISSUES[issue.id].text(issue.values as never)
  return text.split('`').map((part, index) =>
    index % 2 === 1 ? (
      <code key={index} className="font-mono">
        {part}
      </code>
    ) : (
      part
    ),
  )
}

interface ActionProps {
  readonly variant: ButtonVariant
}

function ReviewUpgrade({ repoId, variant }: ActionProps & { readonly repoId: RepoId | null }) {
  const navigate = useNavigate()
  return (
    <Button size="small" variant={variant} onClick={() => void navigate({ to: ROUTE_IDS.settings, search: { section: 'repositories', repo: repoId } })}>
      {ISSUE_ACTIONS['review-upgrade']}
    </Button>
  )
}

function UpdatePort({ variant }: ActionProps) {
  const client = useQueryClient()
  const checking = useUpdateCheckPending()
  const state = useUpdateState().data
  const download = useUpdateDownload().data
  const [now] = useState(() => Date.now())
  const status = state === undefined ? null : statusOf(state, now)
  const release = status?.release ?? null
  const view = release === null ? null : downloadViewOf(release, download)
  if (release !== null && view !== null && view.kind !== 'idle') return <DownloadControls view={view} release={release} />
  const answer = status !== null && (status.kind === 'up-to-date' || status.kind === 'error' || status.kind === 'disabled') ? status.text : null
  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="small" variant={variant} disabled={checking} onClick={() => void updatePort(client)}>
        {checking ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
        {ISSUE_ACTIONS['update-port']}
      </Button>
      {answer === null ? null : <span className="text-meta">{answer}</span>}
    </div>
  )
}

function CopyCommand({ command, variant }: ActionProps & { readonly command: string }) {
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(command)
      toast.success(COMMAND_COPIED)
    } catch (error) {
      console.error('Could not copy the command', error)
      toast.error(commandNotCopied(command))
    }
  }
  return (
    <Button size="small" variant={variant} onClick={() => void copy()}>
      {ISSUE_ACTIONS['copy-command']}
    </Button>
  )
}

export function IssueActions({ issue, variant }: ActionProps & { readonly issue: Issue }) {
  const definition: IssueDefinition = ISSUES[issue.id]
  const render: Record<IssueActionName, () => ReactNode> = {
    'review-upgrade': () => <ReviewUpgrade key="review-upgrade" repoId={issue.repoId} variant={variant} />,
    'update-port': () => <UpdatePort key="update-port" variant={variant} />,
    'copy-command': () => <CopyCommand key="copy-command" command={definition.command ?? ''} variant={variant} />,
  }
  return definition.actions.map((action) => render[action]())
}

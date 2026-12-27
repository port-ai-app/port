/** Every button an issue may offer. An entry refers to one by name. */
export const ISSUE_ACTIONS = {
  'review-upgrade': 'Review upgrade',
  'update-port': 'Update port',
  'copy-command': 'Copy command',
} as const

export type IssueActionName = keyof typeof ISSUE_ACTIONS

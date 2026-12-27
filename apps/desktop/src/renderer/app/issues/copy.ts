export const APP_ERROR_TITLE = "Port can't run"

export const appErrorSubtitle = (count: number): string => `Fix the ${count === 1 ? 'problem' : 'problems'} below. No new work starts until then.`

export const repoErrorTitle = (name: string): string => `Port can't work on ${name}`

export const repoErrorSubtitle = (count: number): string => `Fix the ${count === 1 ? 'problem' : 'problems'} below. No new work starts here until then.`

export const ERROR_PILL = 'Error'

export const COMMAND_COPIED = 'Command copied'

export const commandNotCopied = (command: string): string => `Couldn't copy the command. Run ${command} in a terminal.`

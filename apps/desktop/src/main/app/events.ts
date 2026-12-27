import { defineEvent } from '@/main/app/define'
import type { BoardSnapshot } from '@/types/board'
import type { HostedSessionSnapshot, SessionEntriesDelta } from '@/types/hosting'
import type { Issue } from '@/utils/issues/table'
import type { ModelReadings } from '@/utils/runtime/models'
import type { AppCommand } from '@/utils/shell/commands'

export const boardUpdate = defineEvent<BoardSnapshot>()('board.update')
/** This app's own typed snapshot, on every phase change — never a delta. */
export const sessionStatus = defineEvent<HostedSessionSnapshot>()('session.status')
/** The live projector's own delta — narrowed, renderer-safe values. */
export const sessionEntries = defineEvent<SessionEntriesDelta>()('session.entries')
/** The app menu's own click, and a notification's own `click`. */
export const appCommand = defineEvent<AppCommand>()('app.command')

/** The stored model readings, only when a session's reading changed them. */
export const runtimeModelReadings = defineEvent<ModelReadings>()('runtime.modelReadings')

/** A session changed what is remembered about the Claude sign-in; the renderer reads it again. */
export const runtimeSignIn = defineEvent<null>()('runtime.signIn')

/** The full issue list, so a missed event is repaired by the next one. */
export const issuesUpdate = defineEvent<readonly Issue[]>()('issues.update')

export const events = [boardUpdate, sessionStatus, sessionEntries, appCommand, runtimeModelReadings, runtimeSignIn, issuesUpdate] as const

type AnyEvent = (typeof events)[number]

export type EventMap = { [E in AnyEvent as E['name']]: NonNullable<E['payload']> }
export type EventName = keyof EventMap

// Build-time constants for the port GitHub App — public values only. A missing GITHUB_CLIENT_ID fails sign-in and is named in the main log, never a crash. The token service has no built-in address: its URL is never committed.

/** The GitHub login port's bot identity writes as. Used as a fallback when the board snapshot hasn't resolved a writer yet. */
export const PORT_BOT_LOGIN = 'port-agent[bot]'

export const GITHUB_CLIENT_ID: string | null =
  typeof __PORT_GITHUB_CLIENT_ID__ === 'string' && __PORT_GITHUB_CLIENT_ID__ !== ''
    ? __PORT_GITHUB_CLIENT_ID__
    : null

export const TOKEN_SERVICE_URL: string | null =
  typeof __PORT_TOKEN_SERVICE_URL__ === 'string' && __PORT_TOKEN_SERVICE_URL__ !== ''
    ? __PORT_TOKEN_SERVICE_URL__
    : null

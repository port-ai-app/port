/** Logs why a request failed; the caller only gets a generic error. Errors passed here must never hold a token or key. */
export function logFailure(step: string, error: unknown): void {
  console.error(`[token-service] ${step}: ${error instanceof Error ? error.message : 'unknown error'}`)
}

/** GitHub's own reason for a refusal, for an error message. */
export async function refusal(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: unknown } | null
  return typeof body?.message === 'string' ? `${res.status} ${body.message}` : String(res.status)
}

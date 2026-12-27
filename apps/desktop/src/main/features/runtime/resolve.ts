import type { RuntimeProbe } from '@/types/runtime'
import { runtimeProbe } from '@/main/sessions/runtime/preflight'
import { readCredentialsTell } from '@/main/sessions/runtime/credentials'
import { resolveClaudeExecutable } from '@/main/sessions/runtime/locate'
import { readClaudeVersion } from '@/main/sessions/runtime/version'
import type { SignInStore } from '@/main/sessions/runtime/sign-in'
import { pathOps } from '@/main/platform/paths'
import type { Platform } from '@/main/platform'
import type { RepoId } from '@/utils/repos'

type ProbeContext = Parameters<typeof runtimeProbe>[0] & Pick<Platform, 'paths' | 'run' | 'claudeHome'> & { readonly stores: { readonly claudeSignIn: SignInStore } }

/** The program the test is about to run against, or `null` when it is missing or can't run. */
async function testedProgram(ctx: ProbeContext): Promise<{ readonly path: string; readonly cliVersion: string; readonly credentialsPresent: boolean } | null> {
  const located = await resolveClaudeExecutable(ctx)
  if (!located.ok) return null
  const version = await readClaudeVersion(ctx)
  if (!version.ok) return null
  const credentials = await readCredentialsTell(ctx)
  return { path: located.path, cliVersion: version.raw, credentialsPresent: credentials.present }
}

/** Repository-free mode (`repoId: null`) never touches the registry at all. Each test that ran is remembered. */
export async function probeRuntime(ctx: ProbeContext, repoId: RepoId | null): Promise<RuntimeProbe> {
  // Read before the turn, so a program updated while it ran reads as changed.
  const program = await testedProgram(ctx)
  const result = await runtimeProbe(ctx, { repoId, probeDir: pathOps.join(ctx.paths.userData, 'runtime-probe') })
  if (program === null || result.diagnosis === 'cli-missing' || result.diagnosis === 'bundled-fallback') return result

  const outcome =
    result.diagnosis === 'verified'
      ? ({ kind: 'verified', repo: result.repo, elapsedMs: result.elapsedMs } as const)
      : ({ kind: 'failed', diagnosis: result.diagnosis, detail: result.detail } as const)
  await ctx.stores.claudeSignIn.recordTest({ ...program, at: ctx.clock.now().toISOString(), outcome })
  return result
}

import { defineAction } from '@/main/app/define'
import { noInput } from '@/main/app/schemas'
import { reportOlderModel } from '@/main/sessions/runtime/older-model-issue'
import { runtimePreflight } from '@/main/sessions/runtime/preflight'
import { claudePreflight } from '@/utils/telemetry/funnel'

export const runtimePreflightAction = defineAction({
  name: 'runtime.preflight',
  kind: 'query',
  input: noInput,
  run: async (ctx) => {
    const result = await runtimePreflight(ctx, ctx.stores.claudeSignIn)
    ctx.funnel.preflight(claudePreflight(result.diagnosis, result.version?.belowMinimum ?? false))
    await ctx.stores.modelReadings.ready
    reportOlderModel(ctx.issues, ctx.stores.modelReadings.list(), result)
    return result
  },
})

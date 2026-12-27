import { defineAction } from '@/main/app/define'
import { noInput } from '@/main/app/schemas'

export const issuesList = defineAction({
  name: 'issues.list',
  kind: 'query',
  input: noInput,
  run: (ctx) => Promise.resolve(ctx.issues.list()),
})

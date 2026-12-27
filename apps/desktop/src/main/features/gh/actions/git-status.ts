import { defineAction } from '@/main/app/define'
import { noInput } from '@/main/app/schemas'
import { readGitStatus } from '@/main/features/gh/resolve'

export const gitStatus = defineAction({
  name: 'git.status',
  kind: 'query',
  input: noInput,
  run: (ctx) => readGitStatus(ctx),
})

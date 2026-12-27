import { z } from 'zod'
import { defineAction } from '@/main/app/define'
import { repoId } from '@/main/app/schemas'
import { readRepoAccess } from '@/main/features/repos/access'

export const reposAccess = defineAction({
  name: 'repos.access',
  kind: 'query',
  input: z.object({ repoId }),
  run: (ctx, input) => readRepoAccess(ctx, input.repoId),
})

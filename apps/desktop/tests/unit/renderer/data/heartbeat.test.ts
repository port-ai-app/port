import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { createHeartbeat } from '@/renderer/data/heartbeat'
import { ipcQueryOptions } from '@/renderer/data/query'
import type { Issue } from '@/utils/issues/table'

const { queryKey } = ipcQueryOptions('issues.list')

interface Ask {
  readonly resolve: (issues: readonly Issue[]) => void
  readonly reject: (error: Error) => void
}

function setup() {
  const client = new QueryClient()
  const asked: Ask[] = []
  const heartbeat = createHeartbeat(client, () => new Promise<readonly Issue[]>((resolve, reject) => asked.push({ resolve, reject })))
  const tick = (times: number) => {
    for (let i = 0; i < times; i += 1) heartbeat.tick()
  }
  const shown = () => client.getQueryData(queryKey)?.map((issue) => issue.id) ?? []
  return { asked, tick, shown }
}

describe('createHeartbeat', () => {
  it('stays quiet after two missed ticks', () => {
    const { tick, shown } = setup()
    tick(3)
    expect(shown()).toEqual([])
  })

  it('raises after three missed ticks, once', () => {
    const { tick, shown } = setup()
    tick(6)
    expect(shown()).toEqual(['main-not-responding'])
  })

  it.each([
    { name: 'an answer', settle: (ask: Ask) => ask.resolve([]) },
    { name: 'a rejection', settle: (ask: Ask) => ask.reject(new Error('refused')) },
  ])('is cleared by $name', async ({ settle }) => {
    const { asked, tick, shown } = setup()
    tick(4)
    const [first] = asked
    if (first === undefined) throw new Error('nothing was asked')
    settle(first)
    await new Promise((done) => setTimeout(done))
    expect(shown()).toEqual([])
  })
})

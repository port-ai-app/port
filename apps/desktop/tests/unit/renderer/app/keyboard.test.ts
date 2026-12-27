import { describe, expect, it, vi } from 'vitest'
import { runAppCommand } from '@/renderer/app/keyboard'
import type { KeyboardDeps } from '@/types/shell'

describe('runAppCommand', () => {
  it.each([
    { blocked: true, opened: 0 },
    { blocked: false, opened: 1 },
  ])('runs a menu command unless blocked ($blocked)', ({ blocked, opened }) => {
    const openPalette = vi.fn()
    runAppCommand({ kind: 'palette' }, { blocked: () => blocked, openPalette } as unknown as KeyboardDeps)
    expect(openPalette).toHaveBeenCalledTimes(opened)
  })
})

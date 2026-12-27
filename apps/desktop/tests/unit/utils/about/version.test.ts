import { describe, expect, it } from 'vitest'
import { formatAppVersion, parseBuildCommit } from '@/utils/about/version'

const HASH = '7f6035b85991b12203eb7ed77e354e8199968471'

describe('parseBuildCommit', () => {
  it.each([
    { commit: null, parsed: null },
    { commit: '', parsed: null },
    { commit: HASH, parsed: { hash: HASH, dirty: false } },
    { commit: `${HASH}+dirty`, parsed: { hash: HASH, dirty: true } },
  ])('reads $commit', ({ commit, parsed }) => {
    expect(parseBuildCommit(commit)).toEqual(parsed)
  })
})

describe('formatAppVersion', () => {
  it.each([
    { commit: HASH, release: false, text: '1.2.3 · 7f6035b' },
    { commit: `${HASH}+dirty`, release: false, text: '1.2.3 · 7f6035b+dirty' },
    { commit: null, release: false, text: '1.2.3' },
    { commit: HASH, release: true, text: '1.2.3' },
  ])('shows $text for release=$release', ({ commit, release, text }) => {
    expect(formatAppVersion('1.2.3', commit, release)).toBe(text)
  })
})

import { expect, it } from 'vitest'
import { ACHIEVEMENTS } from '../../data/achievements'
import { BANNERS, bannerOf, bannerOpen } from '../banners'

it('every banner is earned by an achievement that exists, and one is free', () => {
  expect(new Set(BANNERS.map((b) => b.id)).size).toBe(BANNERS.length)
  for (const b of BANNERS) if (b.earnedBy !== null) expect(ACHIEVEMENTS.map((a) => a.id)).toContain(b.earnedBy)
  expect(BANNERS.filter((b) => bannerOpen(b, [])).map((b) => b.id)).toEqual(['watch'])
  expect(BANNERS.filter((b) => bannerOpen(b, ['first_victory'])).map((b) => b.id)).toEqual(['watch', 'cycle'])
})

it('an unknown saved banner falls back to the first', () => {
  expect(bannerOf('gone').id).toBe('watch')
})

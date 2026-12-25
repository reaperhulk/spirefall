import { expect, it } from 'vitest'
import { BIOME_IDS } from '../../data/biomes'
import { createMeta, createRun } from '../../engine/meta'
import { SKY, weatherAmount, weatherNow } from '../weather'

it('is clear to begin with, changes every third wave, and is the same for the same seed', () => {
  const seeds = Array.from({ length: 40 }, (_, i) => `sky-${i}`)
  for (const seed of seeds) {
    const days = Array.from({ length: 24 }, (_, i) => weatherAmount(seed, i + 1))
    expect(days.slice(0, 3)).toEqual([0, 0, 0])
    for (let i = 0; i < 24; i += 3) expect(new Set(days.slice(i, i + 3)).size).toBe(1)
    expect(days).toEqual(Array.from({ length: 24 }, (_, i) => weatherAmount(seed, i + 1)))
  }
  const all = seeds.flatMap((seed) => [4, 7, 10, 13].map((wave) => weatherAmount(seed, wave)))
  expect(new Set(all)).toEqual(new Set([0, 0.5, 1]))
})

it('shows the sky of the wave being planned, and every battlefield has one', () => {
  const s = { ...createRun(createMeta(), 'sky', 'verdant'), wave: 6 }
  expect(weatherNow(s)).toBe(weatherAmount('sky', 7))
  expect(weatherNow({ ...s, phase: 'wave' })).toBe(weatherAmount('sky', 6))
  for (const biome of BIOME_IDS) expect(SKY[biome]).toBeTruthy()
})

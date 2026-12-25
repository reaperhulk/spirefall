import { expect, it } from 'vitest'
import { createMeta, createRun } from '../../engine/meta'
import { DAY_WAVES, hourOf, lightAt } from '../daylight'

it('a run is one day: light at noon, dark at the last wave, and dawn again after it', () => {
  expect(lightAt(9).depth).toBeLessThan(0.05)
  expect(lightAt(DAY_WAVES).lamps).toBe(1)
  expect(lightAt(DAY_WAVES + 1)).toEqual(lightAt(1))
  for (let wave = 1; wave < 120; wave += 0.25) {
    const { tint, depth, lamps } = lightAt(wave)
    expect(depth).toBeLessThanOrEqual(0.45) // the ground must stay readable
    expect(lamps).toBeLessThanOrEqual(1)
    expect(tint.every((c) => c >= 0 && c <= 255)).toBe(true)
  }
})

it('building already stands in the light of the wave to come', () => {
  const run = createRun(createMeta(), 'hour')
  expect(hourOf(run)).toBe(1)
  expect(hourOf({ ...run, wave: 6 })).toBe(7)
  expect(hourOf({ ...run, wave: 6, phase: 'wave' })).toBe(6)
  expect(hourOf({ ...run, stand: 'witching_hour' })).toBe(DAY_WAVES)
})

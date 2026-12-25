import { describe, expect, it } from 'vitest'
import { highTide } from '../../data/biomes'
import { MAP_HEIGHT } from '../../data/maps'
import { assertInvariants } from '../invariants'
import { blockedGrid, canPlaceTower, cellIndex, distanceField, pathFrom } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { step } from '../step'

const shore = (i: number, wave: number, phase = 'wave') =>
  getRunMap({ mapId: 0, biome: 'shore', mapSeed: `shore-${i}`, layoutVersion: 3, wave, phase })

describe('the Drowned Shore', () => {
  it('turns every two waves, and shows the next water while you build', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(highTide)).toEqual([false, false, true, true, false, false, true, true])
    expect(shore(0, 2, 'wave').marsh.some(Boolean)).toBe(true)
    expect(shore(0, 2, 'build')).toBe(shore(0, 3, 'wave'))
    expect(shore(0, 2, 'build').marsh.some(Boolean)).toBe(false)
  })

  it('lets the horde over the sand at low water and round it at high, on every layout', () => {
    for (let i = 0; i < 60; i++) {
      const low = shore(i, 1)
      const high = shore(i, 3)
      const walk = (map: typeof low) => pathFrom(map, distanceField(map, blockedGrid(map, [])), map.spawn)
      const wades = walk(low).filter((c) => low.tidal![cellIndex(low, c)]).length
      expect(wades, `shore-${i} low`).toBeGreaterThan(0)
      expect(walk(high).some((c) => high.tidal![cellIndex(high, c)]), `shore-${i} high`).toBe(false)
      expect(walk(high).length, `shore-${i}`).toBeGreaterThan(walk(low).length)
    }
  })

  it('refuses a wall that only the other tide would turn into a trap', () => {
    const run = createRun(createMeta(), 'shore-wall', 'shore')
    run.gold = 100_000
    const map = getRunMap(run) // low water: the sand itself is open
    const mid = map.tidal!.findIndex(Boolean) % map.width
    let refused = ''
    let s = run
    for (let cy = 0; cy < MAP_HEIGHT; cy++) {
      const cell = { cx: mid, cy }
      if (map.tidal![cellIndex(map, cell)]) continue
      const verdict = canPlaceTower(s, map, cell)
      if (verdict.ok) s = step(s, [{ type: 'place_tower', tower: 'arrow', cell }]).state
      else if (verdict.reason.includes('tide')) refused = verdict.reason
    }
    expect(refused).toBe('would block the path when the tide turns')
    const high = map.otherTide!
    expect(distanceField(high, blockedGrid(high, s.towers))[cellIndex(high, high.spawn)]).toBeGreaterThan(0)
  })

  it('plays through a turn of the tide with nobody stranded', () => {
    let s = createRun(createMeta(), 'shore-turn', 'shore')
    s.spireHp = s.spireMaxHp = 10_000
    for (let i = 0; i < 30_000 && s.wave < 5; i++) {
      s = step(s, s.phase === 'build' ? [...(s.relicOffer ? [{ type: 'choose_relic', relic: null } as const] : []), { type: 'start_wave' }] : []).state
      if (i % 200 === 0) assertInvariants(s)
    }
    expect(s.wave).toBe(5)
  })
})

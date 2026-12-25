import { describe, expect, it } from 'vitest'
import { BIOME_IDS } from '../../data/biomes'
import { validRun } from '../../ui/validation'
import { cacheUnder, CLEAR_COST, CLEAR_COST_STEP, isLooseRock } from '../clearing'
import { canPlaceTower, cellIndex } from '../grid'
import { assertInvariants } from '../invariants'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { navigation } from '../navigation'
import { step } from '../step'
import type { CellPos, RunState } from '../types'

const rocks = (s: RunState): CellPos[] => {
  const map = getRunMap(s)
  return map.rocks.flatMap((_, i) => {
    const cell = { cx: i % map.width, cy: Math.floor(i / map.width) }
    return isLooseRock(map, cell) ? [cell] : []
  })
}
const rich = (seed: string, biome: RunState['biome'] = 'verdant'): RunState => ({ ...createRun(createMeta(), seed, biome), gold: 2_000 })
const reason = (s: RunState, cell: CellPos): string | undefined => {
  const e = step(s, [{ type: 'clear_rock', cell }]).events.find((x) => x.type === 'command_rejected')
  return e?.type === 'command_rejected' ? e.reason : undefined
}

describe('clearing ground', () => {
  it('opens the cell to towers and to the horde, for a price that climbs', () => {
    const run = rich('clear')
    const [first, second] = rocks(run)
    expect(canPlaceTower(run, getRunMap(run), first!).reason).toBe('blocked by rock')
    let { state, events } = step(run, [{ type: 'clear_rock', cell: first! }])
    expect(state.gold).toBe(run.gold - CLEAR_COST)
    expect(events).toContainEqual({ type: 'rock_cleared', cell: first, cost: CLEAR_COST })
    expect(getRunMap(state).rocks[cellIndex(getRunMap(state), first!)]).toBe(false)
    expect(getRunMap(run).rocks[cellIndex(getRunMap(run), first!)]).toBe(true) // the generated field is untouched
    expect(canPlaceTower(state, getRunMap(state), first!).ok).toBe(true)
    ;({ state, events } = step(state, [{ type: 'clear_rock', cell: second! }]))
    expect(state.gold).toBe(run.gold - 2 * CLEAR_COST - CLEAR_COST_STEP)
    expect(getRunMap(state)).toBe(getRunMap(JSON.parse(JSON.stringify(state)))) // one identity: the caches hold
    expect(validRun(JSON.parse(JSON.stringify(state)))).toBe(true)
    expect('cleared' in run).toBe(false)
  })

  it('sometimes turns up buried gold, the same every time for the same field', () => {
    let found = 0
    let looked = 0
    for (let n = 0; n < 12; n++) {
      const run = rich(`cache-${n}`)
      for (const cell of rocks(run)) {
        const gold = cacheUnder(run, cellIndex(getRunMap(run), cell))
        looked += 1
        if (gold === 0) continue
        found += 1
        expect(gold).toBeGreaterThanOrEqual(60)
        const { state, events } = step(run, [{ type: 'clear_rock', cell }])
        expect(state.gold).toBe(run.gold - CLEAR_COST + gold)
        expect(state.cachesFound).toBe(1)
        expect(events).toContainEqual({ type: 'rock_cleared', cell, cost: CLEAR_COST, cache: gold })
      }
    }
    expect(found / looked).toBeGreaterThan(0.08)
    expect(found / looked).toBeLessThan(0.28)
  })

  it('refuses in a wave, in a stand, without the gold, and where there is no rock', () => {
    const run = rich('refuse')
    const cell = rocks(run)[0]!
    expect(reason({ ...run, gold: CLEAR_COST - 1 }, cell)).toBe('not enough gold')
    expect(reason({ ...run, stand: 'flood' }, cell)).toBe('the ground here is fixed')
    expect(reason(step(run, [{ type: 'start_wave' }]).state, cell)).toBe('ground is cleared between waves')
    expect(reason(run, navigation(getRunMap(run), []).path[4]!)).toBe('nothing to clear here')
    expect(reason(run, { cx: -1, cy: 3 })).toBe('nothing to clear here')
    expect(reason(step(run, [{ type: 'clear_rock', cell }]).state, cell)).toBe('nothing to clear here')
  })

  it('leaves gorges, cairns and the sea alone', () => {
    for (const biome of ['riftlands', 'barrows', 'shore'] as const) {
      const map = getRunMap(rich('fixed', biome))
      for (const cell of rocks(rich('fixed', biome))) {
        const i = cellIndex(map, cell)
        expect(map.chasm?.[i] || map.cairns?.includes(i) || map.tidal?.[i]).toBeFalsy()
      }
    }
  })

  it('holds on both tides, and the horde walks the opened field in every biome', () => {
    for (const biome of BIOME_IDS) {
      let s = rich('walk', biome)
      for (let n = 0; n < 6 && rocks(s).length > 0; n++) s = step(s, [{ type: 'clear_rock', cell: rocks(s)[Math.floor(rocks(s).length / 2)]! }]).state
      const cleared = s.cleared ?? []
      const map = getRunMap(s)
      for (const m of [map, ...(map.otherTide ? [map.otherTide] : [])]) for (const i of cleared) expect(m.rocks[i], biome).toBe(false)
      if (map.otherTide) expect(map.otherTide.otherTide).toBe(map)
      s = step(s, [{ type: 'start_wave' }]).state
      for (let i = 0; i < 900; i++) s = step(s, []).state
      assertInvariants(s)
    }
  })
})

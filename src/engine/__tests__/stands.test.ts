import { describe, expect, it } from 'vitest'
import { TOWER_SPECS } from '../../data/content'
import { validRun } from '../../ui/validation'
import { canPlaceTower } from '../grid'
import { assertInvariants } from '../invariants'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { settleStand, STANDS, STAND_IDS, standOpen, standSeed, standWave, starCount, starsFor } from '../stands'
import { previewNextWave, step } from '../step'
import type { MetaState, RunState, StandId } from '../types'

const take = (id: StandId) => createRun(createMeta(), standSeed(id))
const won = (id: StandId, over: Partial<RunState> = {}): RunState => ({ ...take(id), phase: 'victory', victoryClaimed: true, ...over })

function fight(s: RunState): RunState {
  s = step(s, [{ type: 'start_wave' }]).state
  for (let i = 0; i < 20_000 && s.phase === 'wave'; i++) s = step(s, []).state
  return s
}

describe('last stands', () => {
  it.each(STAND_IDS)('%s fields what it was written with, on ground that can be built on', (id) => {
    const def = STANDS[id]
    const s = take(id)
    assertInvariants(s)
    expect(s).toMatchObject({ stand: id, gold: def.gold, spireMaxHp: def.spireHp, availableTowers: def.towers, relicOffer: null, boonOffer: null })
    const map = getRunMap(s)
    const free = Array.from({ length: map.width * map.height }, (_, i) => canPlaceTower(s, map, { cx: i % map.width, cy: Math.floor(i / map.width) }).ok).filter(Boolean)
    expect(free.length).toBeGreaterThan(60)
    expect(previewNextWave(s)!.total).toBe(standWave(def, 1).length)
    expect(s.towers.map((t) => [t.type, t.cell.cx, t.cell.cy, t.tier])).toEqual(def.garrison ?? [])
    const after = fight(s)
    expect(after.phase === 'defeat' || after.wave === 1).toBe(true)
    expect(validRun(JSON.parse(JSON.stringify(after)))).toBe(true)
  })

  it('is the same for every account, and brings nothing in from one', () => {
    const rich: MetaState = { ...createMeta(), upgrades: { tower_damage: 8, starting_gold: 4 }, crucibleUnlocked: 5, crucibleRank: 5 }
    const mine = createRun(rich, standSeed('flood'), 'frostfen', ['famine'])
    expect({ ...mine, frontierWave: 0 }).toEqual({ ...take('flood'), frontierWave: 0 })
  })

  it('ends when its last wave is cleared, pays no Sparks of its own and offers nothing on the way', () => {
    let s: RunState = { ...take('narrow_road'), gold: 100_000, spireHp: 10_000, spireMaxHp: 10_000 }
    for (let wave = 1; wave <= 3; wave++) {
      expect(s.phase).toBe('build')
      expect([s.relicOffer, s.boonOffer, s.assaultOffer, s.peddler]).toEqual([null, null, false, undefined])
      s = fight(s)
    }
    expect(s).toMatchObject({ phase: 'victory', wavesCleared: 3, sparksEarned: 0 })
    expect(step(take('narrow_road'), [{ type: 'choose_doctrine', doctrine: 'storm' }]).state.doctrine).toBeNull()
  })

  it('gives a star for holding, one for a clean hold, one for few towers', () => {
    const tower = { id: 1 } as RunState['towers'][number]
    const leak = { tick: 1, wave: 1, enemy: 'runner' as const, damage: 1 }
    expect(starsFor({ ...take('narrow_road'), phase: 'defeat' })).toBe(0)
    expect(starsFor(won('narrow_road'))).toBe(7)
    expect(starsFor(won('narrow_road', { leaks: [leak] }))).toBe(5)
    expect(starsFor(won('narrow_road', { towers: Array(5).fill(tower) as RunState['towers'] }))).toBe(3)
  })

  it('pays each star once, adds them up over attempts, and moves no record', () => {
    const leak = { tick: 1, wave: 1, enemy: 'runner' as const, damage: 1 }
    const first = settleStand(createMeta(), won('rookery', { leaks: [leak] }))
    expect(first).toMatchObject({ stars: 5, sparks: 50, earned: [] })
    const second = settleStand(first.meta, won('rookery'))
    expect(second).toMatchObject({ fresh: 2, sparks: 25 })
    expect(starCount(second.meta.stands!.rookery!)).toBe(3)
    expect(settleStand(second.meta, won('rookery')).meta).toBe(second.meta)
    expect(second.meta).toMatchObject({ runs: 0, victories: 0, bestWave: 0, history: [] })
    const nearly = { ...createMeta(), stands: Object.fromEntries(STAND_IDS.slice(1).map((id) => [id, 7])) }
    expect(settleStand(nearly, won('narrow_road')).earned).toEqual(['Stand Fast', 'Constellation'])
  })

  it('opens the hard ones by stars, never more than can be had without them', () => {
    expect(standOpen(createMeta(), 'flood')).toBe(true)
    expect(standOpen(createMeta(), 'last_light')).toBe(false)
    expect(standOpen({ ...createMeta(), stands: { flood: 7, rookery: 7, paupers: 7 } }, 'old_garrison')).toBe(true)
    for (const id of STAND_IDS) expect(STANDS[id].needs ?? 0).toBeLessThanOrEqual(3 * STAND_IDS.filter((other) => (STANDS[other].needs ?? 0) < (STANDS[id].needs ?? 0)).length)
  })

  it('names only towers, paths and seeds the game has', () => {
    for (const id of STAND_IDS) for (const t of STANDS[id].towers) expect(t === 'mint' || t === 'beacon' || TOWER_SPECS[t]!.length > 0).toBe(true)
    expect(createRun(createMeta(), 'stand-nowhere').stand).toBeUndefined()
  })
})

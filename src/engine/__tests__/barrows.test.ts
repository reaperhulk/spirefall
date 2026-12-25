import { describe, expect, it } from 'vitest'
import { CAIRN_PCT, CAIRN_SOULS, CAIRN_STRIKE } from '../../data/biomes'
import { cairnNear, feedCairns } from '../cairns'
import { blockedGrid, cellCenter, cellIndex, distanceField, distSq, pathFrom } from '../grid'
import { assertInvariants } from '../invariants'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { step } from '../step'
import type { Enemy, GameEvent } from '../types'

const barrows = (seed: string) => createRun(createMeta(), seed, 'barrows')
const at = (cell: number) => cellCenter({ cx: cell % 24, cy: Math.floor(cell / 24) })

describe('the Barrows', () => {
  it('raises cairns the road passes, and never on it, on every layout', () => {
    for (let i = 0; i < 60; i++) {
      const map = getRunMap(barrows(`barrow-${i}`))
      const road = pathFrom(map, distanceField(map, blockedGrid(map, [])), map.spawn)
      expect(road.length, `barrow-${i}`).toBeGreaterThan(10)
      expect(map.cairns!.length, `barrow-${i}`).toBeGreaterThanOrEqual(2)
      for (const cell of map.cairns!) {
        expect(map.rocks[cell]).toBe(true)
        expect(road.some((c) => cellIndex(map, c) === cell)).toBe(false)
      }
      // Somewhere on the road each one is fed.
      const fed = new Set(road.map((c) => cairnNear(map, cellCenter(c))))
      expect(map.cairns!.every((_, k) => fed.has(k)), `barrow-${i}`).toBe(true)
    }
  })

  it('a full cairn burns a share of full health from everyone around, past any armor', () => {
    const s = barrows('fire')
    const map = getRunMap(s)
    const here = at(map.cairns![0]!)
    const foe = (id: number, type: Enemy['type'], dx: number): Enemy => ({ id, type, hp: 1000, maxHp: 1000, armor: 99, shield: 99, pos: { x: here.x + dx, y: here.y } }) as Enemy
    s.enemies = [foe(1, 'brute', 500), foe(2, 'boss', 900), foe(3, 'flier', CAIRN_STRIKE), foe(4, 'brute', CAIRN_STRIKE + 10)]
    const events: GameEvent[] = []
    for (let i = 1; i < CAIRN_SOULS; i++) feedCairns(s, map, [here], events)
    expect(events).toEqual([])
    expect(s.cairns![0]).toBe(CAIRN_SOULS - 1)
    feedCairns(s, map, [here, here], events)
    expect(events).toEqual([{ type: 'cairn_woke', at: here, struck: 3 }])
    expect(s.cairns![0]).toBe(1) // what is over the brim is kept
    expect(s.enemies.map((e) => e.hp)).toEqual([1000 - CAIRN_PCT.foe * 10, 1000 - CAIRN_PCT.guardian * 10, 1000 - CAIRN_PCT.foe * 10, 1000])
  })

  it('what falls out of reach feeds nothing, and other battlefields have no cairns', () => {
    const s = barrows('far')
    const map = getRunMap(s)
    const far = pathFrom(map, distanceField(map, blockedGrid(map, [])), map.spawn).map(cellCenter).find((p) => cairnNear(map, p) < 0)!
    expect(map.cairns!.every((c) => distSq(at(c), far) > 0)).toBe(true)
    feedCairns(s, map, [far], [])
    expect(s.cairns!.every((n) => n === 0)).toBe(true)
    expect(getRunMap(createRun(createMeta(), 'far', 'verdant')).cairns).toBeUndefined()
  })

  it('plays on through a save, with what was gathered still there', () => {
    let s = barrows('keep')
    s.spireHp = s.spireMaxHp = 10_000
    s.cairns = [5, 0, 7]
    s = step(JSON.parse(JSON.stringify(s)), [{ type: 'start_wave' }]).state
    for (let i = 0; i < 4000 && s.phase === 'wave'; i++) s = step(s, []).state
    assertInvariants(s)
    expect(s.cairns).toEqual([5, 0, 7])
  })
})

import { describe, expect, it } from 'vitest'
import { ABILITIES } from '../../data/content'
import { castAbility, tickStatuses, towersFire, underStandard } from '../combat'
import { STANDARD_CONTRACTS } from '../contracts'
import { blockedGrid, cellCenter, distanceField } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { step } from '../step'
import type { GameEvent, RunState, Tower } from '../types'

const tower = (id: number, cx: number, cy: number): Tower => ({
  id, type: 'arrow', tier: 1, spec: null, enhance: 0, cell: { cx, cy }, cooldown: 0, targeting: 'nearest', kills: 0, damageDealt: 0, shots: 0,
})

function lab(): RunState {
  const s = createRun({ ...createMeta(), contractsKept: STANDARD_CONTRACTS }, 'standard-lab')
  s.phase = 'wave'
  return s
}

describe('Battle Standard', () => {
  it('is earned by keeping contracts, and only then', () => {
    expect('battle_standard' in createRun({ ...createMeta(), contractsKept: STANDARD_CONTRACTS - 1 }, 'a').abilities).toBe(false)
    expect(lab().abilities.battle_standard).toBe(0)
  })

  it('makes towers in reach reload half again as fast, and no others', () => {
    const s = lab()
    const map = getRunMap(s)
    s.towers = [tower(1, 5, 5), tower(2, 15, 5)]
    s.towers.forEach((t) => (t.cooldown = 600))
    s.enemies = []
    castAbility(s, 'battle_standard', { cx: 5, cy: 6 }, [])
    const field = distanceField(map, blockedGrid(map, []))
    for (let i = 0; i < 60; i++) {
      towersFire(s, map, field, [])
      tickStatuses(s)
    }
    expect(600 - s.towers[1]!.cooldown).toBe(60)
    expect(600 - s.towers[0]!.cooldown).toBe(60 + (60 * ABILITIES.battle_standard.hastePct!) / 100)
  })

  it('frees jammed towers in reach, then falls when its time is up', () => {
    const s = lab()
    s.towers = [tower(1, 5, 5), tower(2, 15, 5)]
    s.towers.forEach((t) => (t.jamTicks = 40))
    const events: GameEvent[] = []
    castAbility(s, 'battle_standard', { cx: 5, cy: 6 }, events)
    expect(s.towers.map((t) => t.jamTicks)).toEqual([0, 40])
    expect(events.filter((e) => e.type === 'jam_cleared')).toEqual([{ type: 'jam_cleared', id: 1, at: cellCenter({ cx: 5, cy: 5 }) }])
    for (let i = 0; i < ABILITIES.battle_standard.durationTicks!; i++) {
      expect(underStandard(s, s.towers[0]!)).toBe(true)
      tickStatuses(s)
    }
    expect(s.standard).toBeUndefined()
  })

  it('survives a save in the middle of its time', () => {
    let s = lab()
    s.phase = 'build'
    s = step(s, [{ type: 'start_wave' }]).state
    s = step(s, [{ type: 'cast_ability', ability: 'battle_standard', cell: { cx: 6, cy: 6 } }]).state
    expect(s.standard).toBeDefined()
    let copy = JSON.parse(JSON.stringify(s)) as RunState
    for (let i = 0; i < 200; i++) {
      s = step(s, []).state
      copy = step(copy, []).state
    }
    expect(copy).toEqual(s)
    expect(s.standard).toBeUndefined()
  })
})

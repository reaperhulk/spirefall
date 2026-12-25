import { describe, expect, it } from 'vitest'
import { placementPreview } from '../../ui/placementPreview'
import { validCommand, validRun } from '../../ui/validation'
import { towerInvested } from '../../data/content'
import { canPlaceTower, sameCell } from '../grid'
import { assertInvariants } from '../invariants'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { moveCost, step } from '../step'
import type { CellPos, RunState } from '../types'

const openCells = (s: RunState, type: 'arrow' | 'spikes' = 'arrow'): CellPos[] => {
  const map = getRunMap(s)
  return Array.from({ length: map.width * map.height }, (_, i) => ({ cx: i % map.width, cy: Math.floor(i / map.width) })).filter((c) => canPlaceTower(s, map, c, type).ok)
}
const refusal = (s: RunState, id: number, cell: CellPos): string | undefined => {
  const e = step(s, [{ type: 'move_tower', id, cell }]).events.find((x) => x.type === 'command_rejected')
  return e?.type === 'command_rejected' ? e.reason : undefined
}
const veteran = (): { run: RunState; id: number; to: CellPos } => {
  const fresh: RunState = { ...createRun(createMeta(), 'cart', 'verdant'), gold: 2_000 }
  const [from, to] = openCells(fresh)
  const run = step(fresh, [{ type: 'place_tower', tower: 'arrow', cell: from! }]).state
  Object.assign(run.towers[0]!, { tier: 3, spec: 'volley', enhance: 2, kills: 400, shots: 900 })
  return { run, id: run.towers[0]!.id, to: to! }
}

describe('moving a tower', () => {
  it('carries everything it has earned, for what a sale would have lost', () => {
    const { run, id, to } = veteran()
    const { state, events } = step(run, [{ type: 'move_tower', id, cell: to }])
    const cost = moveCost(run, run.towers[0]!)
    expect(cost).toBe(Math.ceil(towerInvested('arrow', 3) * 0.3))
    expect(state.gold).toBe(run.gold - cost)
    expect(state.towers[0]).toMatchObject({ id, cell: to, tier: 3, spec: 'volley', enhance: 2, kills: 400 })
    expect(events).toContainEqual({ type: 'tower_moved', id, from: run.towers[0]!.cell, cell: to, cost })
    expect(sameCell(run.towers[0]!.cell, to)).toBe(false) // the state before is untouched
    expect(validRun(JSON.parse(JSON.stringify(state)))).toBe(true)
    assertInvariants(state)
  })

  it('is free for a tower that has never fired, and with the Caravan', () => {
    const { run } = veteran()
    expect(moveCost(run, { ...run.towers[0]!, shots: 0 })).toBe(0)
    expect(moveCost({ ...run, relics: ['caravan'] }, run.towers[0]!)).toBe(0)
  })

  it('refuses a live wave, its own cell, a taken cell and an empty purse', () => {
    const { run, id, to } = veteran()
    expect(refusal(run, id, run.towers[0]!.cell)).toBe('it already stands there')
    expect(refusal({ ...run, gold: 3 }, id, to)).toBe('not enough gold')
    expect(refusal(run, 999, to)).toBe('no such tower')
    expect(refusal(run, id, getRunMap(run).spire)).toBe('cannot build on gate or Spire')
    const two = step(run, [{ type: 'place_tower', tower: 'arrow', cell: to }]).state
    expect(refusal(two, id, to)).toBe('cell occupied by tower')
    expect(refusal(step(run, [{ type: 'start_wave' }]).state, id, to)).toBe('towers move between waves')
    expect(validCommand({ type: 'move_tower', id, cell: to })).toBe(true)
    expect(validCommand({ type: 'move_tower', id, cell: { cx: 99, cy: 0 } })).toBe(false)
  })

  it('previews exactly what the engine will allow', () => {
    const { run, id } = veteran()
    const map = getRunMap(run)
    for (let i = 0; i < map.width * map.height; i++) {
      const cell = { cx: i % map.width, cy: Math.floor(i / map.width) }
      expect(placementPreview(run, 'arrow', cell, run.towers[0]).ok).toBe(refusal(run, id, cell) === undefined)
    }
  })
})

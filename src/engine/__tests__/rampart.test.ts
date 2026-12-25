import { describe, expect, it } from 'vitest'
import { ABILITIES } from '../../data/content'
import { blockedGrid, canPlaceTower, cellCenter, cellOf, distanceField, pathFrom, sameCell } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { RAMPART_CONTRACTS } from '../rampart'
import { step } from '../step'
import type { CellPos, Enemy, EnemyType, RunState, Tower } from '../types'

const lab = () => createRun({ ...createMeta(), contractsKept: RAMPART_CONTRACTS }, 'rampart-lab', 'verdant')
const foe = (type: EnemyType, at: CellPos, id = 900): Enemy => ({
  id, type, pos: cellCenter(at), hp: 1e6, maxHp: 1e6, speed: 100, slowFactor: 100, slowTicks: 0, bounty: 0, damage: 0,
  shield: 0, armor: 0, healCooldown: 0, burnTicks: 0, burnPerTick: 0, overcharge: 0, mechCooldown: 9999, mechActiveTicks: 0,
  brittleTicks: 0, broodCooldown: 0, phased: false, phaseCooldown: 0, targetCell: null,
})
const fight = (s: RunState, enemies: Enemy[]): RunState => ({ ...s, phase: 'wave', wave: 3, pendingSpawns: [], enemies })
const road = (s: RunState): CellPos[] => {
  const map = getRunMap(s)
  return pathFrom(map, distanceField(map, blockedGrid(map, s.towers)), map.spawn)
}
const raise = (s: RunState, cell: CellPos) => step(s, [{ type: 'cast_ability', ability: 'rampart', cell }])
const run = (s: RunState, ticks: number): RunState => {
  for (let i = 0; i < ticks; i++) s = step(s, []).state
  return s
}
const post = (id: number, cell: CellPos): Tower => ({
  id, type: 'mint', tier: 1, spec: null, enhance: 0, cell, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0,
})

describe('the Rampart', () => {
  it('is earned by keeping contracts', () => {
    expect('rampart' in createRun({ ...createMeta(), contractsKept: RAMPART_CONTRACTS - 1 }, 'a').abilities).toBe(false)
    expect(lab().abilities.rampart).toBe(0)
  })

  it('turns the horde aside, and stands for five seconds', () => {
    const s = lab()
    const path = road(s)
    let at = raise(fight(s, [foe('brute', path[1]!)]), path[4]!).state
    expect(at.rampart).toBeDefined()
    for (let i = 1; i < ABILITIES.rampart.durationTicks! - 1; i++) {
      at = step(at, []).state
      expect(sameCell(cellOf(at.enemies[0]!.pos), path[4]!)).toBe(false)
    }
    expect(at.enemies[0]!.pos).not.toEqual(cellCenter(path[1]!))
    const end = step(at, [])
    expect(end.state.rampart).toBeUndefined()
    expect(end.events).toContainEqual(expect.objectContaining({ type: 'rampart_fell', smashed: false }))
  })

  it('holds them where there is no way round, then lets them go', () => {
    const s = lab()
    const map = getRunMap(s)
    const path = road(s)
    const gap = path[6]!
    // A line of buildings from edge to edge with one gap, on the road.
    const open = blockedGrid(map, [])
    for (let cy = 0; cy < map.height; cy++) if (cy !== gap.cy && !open[cy * map.width + gap.cx]) s.towers.push(post(100 + cy, { cx: gap.cx, cy }))
    let at = raise(fight(s, [foe('runner', path[1]!), foe('flier', path[1]!, 901)]), gap).state
    const from = { ...at.enemies[0]!.pos }
    at = run(at, 60)
    expect(at.enemies[0]!.pos).toEqual(from)
    expect(at.enemies[1]!.pos).not.toEqual(from)
    at = run(at, 200)
    expect(at.enemies.some((e) => e.id === 900 && e.pos.x === from.x)).toBe(false)
  })

  it('lets out whoever stands where it rises', () => {
    const s = lab()
    const cell = road(s)[5]!
    const at = run(raise(fight(s, [foe('brute', cell)]), cell).state, 20)
    expect(at.rampart).toBeDefined()
    expect(sameCell(cellOf(at.enemies[0]!.pos), cell)).toBe(false)
  })

  it('is broken at once by a guardian', () => {
    const s = lab()
    const path = road(s)
    const { state, events } = raise(fight(s, [foe('boss', path[3]!)]), path[4]!)
    expect(state.rampart).toBeUndefined()
    expect(events).toContainEqual(expect.objectContaining({ type: 'rampart_fell', smashed: true }))
  })

  it('needs open ground, and keeps it while it stands', () => {
    const s = fight(lab(), [foe('brute', road(lab())[1]!)])
    const map = getRunMap(s)
    const rock = map.rocks.findIndex(Boolean)
    const refused = raise(s, { cx: rock % map.width, cy: Math.floor(rock / map.width) })
    expect(refused.state.rampart).toBeUndefined()
    expect(refused.state.abilities.rampart).toBe(0)
    const cell = road(s)[8]!
    const up = raise(s, cell).state
    expect(canPlaceTower(up, map, cell, 'arrow').ok).toBe(false)
    expect(JSON.parse(JSON.stringify(up))).toEqual(up)
  })
})

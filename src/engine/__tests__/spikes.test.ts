import { describe, expect, it } from 'vitest'
import { MANTRAP_HOLD_TICKS, MANTRAP_IMMUNE_TICKS, towerTier } from '../../data/content'
import { createMeta, createRun } from '../meta'
import { canPlaceTower, cellCenter } from '../grid'
import { getRunMap } from '../mapgen'
import { navigation } from '../navigation'
import { step } from '../step'
import type { TowerSpecId } from '../../data/content'
import type { CellPos, Enemy, EnemyType, RunState, Tower } from '../types'

function board(): { run: RunState; road: CellPos[] } {
  const run = createRun(createMeta(), 'spikes', 'verdant')
  run.gold = 5000
  return { run, road: navigation(getRunMap(run), run.towers).path }
}

function plate(cell: CellPos, spec: TowerSpecId | null = null): Tower {
  return {
    id: 500, type: 'spikes', tier: spec ? 3 : 1, spec, enhance: 0, cell, cooldown: 0,
    targeting: 'first', kills: 0, damageDealt: 0, shots: 0,
  }
}

function walker(id: number, cell: CellPos, over: Partial<Enemy> = {}): Enemy {
  return {
    id, type: 'brute' as EnemyType, hp: 5000, maxHp: 5000, speed: 20, bounty: 10, damage: 1, armor: 0, shield: 0,
    pos: cellCenter(cell), targetCell: null, slowTicks: 0, slowFactor: 100, burnTicks: 0, burnPerTick: 0,
    overcharge: 0, phased: false, healCooldown: 0, broodCooldown: 0, phaseCooldown: 0, mechCooldown: 0,
    mechActiveTicks: 0, brittleTicks: 0, ...over,
  }
}

function fight(run: RunState, towers: Tower[], enemies: Enemy[]): RunState {
  return { ...run, phase: 'wave', wave: 1, towers, enemies, nextEntityId: 1000 }
}

describe('Spikes', () => {
  it('lie on the road without moving it, and may be laid under a walker', () => {
    const { run, road } = board()
    const at = road[4]!
    const laid = step(run, [{ type: 'place_tower', tower: 'spikes', cell: at }]).state
    expect(laid.towers.map((t) => t.type)).toEqual(['spikes'])
    expect(navigation(getRunMap(laid), laid.towers).path).toEqual(road)
    // Nothing else can share the cell, and an ordinary tower still cannot
    // be dropped on somebody's head.
    expect(canPlaceTower(laid, getRunMap(laid), at, 'arrow').reason).toBe('cell occupied by tower')
    const crowded = fight(run, [], [walker(900, at)])
    expect(canPlaceTower(crowded, getRunMap(run), at, 'arrow').ok).toBe(false)
    expect(canPlaceTower(crowded, getRunMap(run), at, 'spikes').ok).toBe(true)
  })

  it('strike everything on the plate past its armor, and nothing that flies', () => {
    const { run, road } = board()
    const at = road[4]!
    const s = fight(run, [plate(at)], [
      walker(900, at, { armor: 15 }), walker(901, at), walker(902, at, { type: 'flier' }), walker(903, road[8]!),
    ])
    const after = step(s, []).state
    const lost = after.enemies.map((e) => 5000 - e.hp)
    expect(lost[0]).toBe(towerTier('spikes', 1).damage)
    expect(lost[1]).toBeGreaterThan(0)
    expect(lost[1]).toBeLessThan(lost[0]!)
    expect(lost.slice(2)).toEqual([0, 0])
  })

  it('a Mantrap holds the toughest body once, then lets it walk on past the next', () => {
    const { run, road } = board()
    const at = road[4]!
    let s = fight(run, [plate(at, 'mantrap')], [walker(900, at, { hp: 4000 }), walker(901, at), walker(902, at, { type: 'boss', hp: 9000, maxHp: 9000 })])
    s = step(s, []).state
    expect(s.enemies.map((e) => e.heldTicks ?? 0)).toEqual([0, MANTRAP_HOLD_TICKS + MANTRAP_IMMUNE_TICKS - 1, 0]) // one tick already spent
    const held = { ...s.enemies[1]!.pos }
    for (let i = 0; i < MANTRAP_HOLD_TICKS - 2; i++) s = step(s, []).state
    expect(s.enemies.find((e) => e.id === 901)!.pos).toEqual(held)
    // Shaken loose, it is immune: another set of jaws takes someone else.
    s = step({ ...s, towers: [plate(at, 'mantrap')] }, []).state
    for (let i = 0; i < 5; i++) s = step(s, []).state
    expect(s.enemies.find((e) => e.id === 901)!.pos).not.toEqual(held)
  })

  it('Caltrops leave the wounded limping', () => {
    const { run, road } = board()
    const s = step(fight(run, [plate(road[4]!, 'caltrops')], [walker(900, road[4]!)]), []).state
    expect(s.enemies[0]!.slowFactor).toBe(55)
  })

  it('are beneath a Sapper\'s notice', () => {
    const { run, road } = board()
    const s = step(fight(run, [plate(road[4]!)], [walker(900, road[4]!, { type: 'sapper' })]), []).state
    expect(s.towers[0]!.jamTicks ?? 0).toBe(0)
  })
})

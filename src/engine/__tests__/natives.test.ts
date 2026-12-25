import { describe, expect, it } from 'vitest'
import { BIOME_IDS, type BiomeId } from '../../data/biomes'
import { ENEMIES } from '../../data/content'
import { cairnNear } from '../cairns'
import { applyHit } from '../combat'
import { cellCenter, cellIndex, distanceField, blockedGrid, pathFrom } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { NATIVES, nativePacePct, recastNatives, SHELL_PLATES } from '../natives'
import { step } from '../step'
import type { CellPos, Enemy, EnemyType, PendingSpawn, RunState } from '../types'

const run = (biome: BiomeId, seed = 'natives') => createRun(createMeta(), seed, biome)
const foe = (type: EnemyType, at: CellPos, extra: Partial<Enemy> = {}): Enemy => ({
  id: 900, type, pos: cellCenter(at), hp: 1000, maxHp: 1000, speed: 60, slowFactor: 100, slowTicks: 0, bounty: 0, damage: 0,
  shield: 0, armor: 0, healCooldown: 0, burnTicks: 0, burnPerTick: 0, overcharge: 0, mechCooldown: 0, mechActiveTicks: 0,
  brittleTicks: 0, broodCooldown: 0, phased: false, phaseCooldown: 0, targetCell: null, ...extra,
})
const fight = (s: RunState, enemies: Enemy[]): RunState => ({ ...s, phase: 'wave', wave: 7, pendingSpawns: [], enemies })
const road = (s: RunState): CellPos[] => {
  const map = getRunMap(s)
  return pathFrom(map, distanceField(map, blockedGrid(map, [])), map.spawn)
}
// How far one enemy walks in a second.
function walked(s: RunState, e: Enemy): number {
  let at = fight(s, [e])
  const from = at.enemies[0]!.pos
  let total = 0
  let last = from
  for (let i = 0; i < 30; i++) {
    at = step(at, []).state
    const now = at.enemies[0]!.pos
    total += Math.abs(now.x - last.x) + Math.abs(now.y - last.y)
    last = now
  }
  return total
}

describe('natives', () => {
  const brutes: PendingSpawn[] = Array.from({ length: 6 }, (_, i) => ({ type: 'brute', tick: i }))

  it('stand in for every other Brute, each in its own battlefield', () => {
    for (const biome of BIOME_IDS) {
      const native = NATIVES[biome]
      const cast = recastNatives(run(biome), brutes, 7)
      expect(cast.map((p) => p.type)).toEqual([native, 'brute', native, 'brute', native, 'brute'])
      expect(ENEMIES[native].cost).toBe(ENEMIES.brute.cost)
      expect(recastNatives(run(biome), brutes, 6)).toEqual(brutes)
      expect(recastNatives({ ...run(biome), rulesVersion: 12 }, brutes, 7)).toEqual(brutes)
    }
    expect(new Set(Object.values(NATIVES)).size).toBe(BIOME_IDS.length)
  })

  it('a Thornhog rolls once half dead, until something slows it', () => {
    const s = run('verdant')
    const at = road(s)[1]!
    const whole = walked(s, foe('thornhog', at))
    expect(walked(s, foe('thornhog', at, { hp: 500 }))).toBeGreaterThan(whole * 1.6)
    expect(walked(s, foe('thornhog', at, { hp: 500, slowTicks: 200, slowFactor: 60 }))).toBeLessThan(whole)
  })

  it('a Rimestrider walks through frost and pools at its own pace', () => {
    const s = run('frostfen')
    const at = road(s)[1]!
    const pace = walked(s, foe('rimestrider', at))
    expect(walked(s, foe('rimestrider', at, { slowTicks: 200, slowFactor: 30 }))).toBe(pace)
    expect(walked(s, foe('brute', at, { slowTicks: 200, slowFactor: 30 }))).toBeLessThan(pace / 2)
  })

  it('a fissure mends a Slagback and sears everyone else', () => {
    const s = run('emberwaste')
    const map = getRunMap(s)
    const vent = { cx: map.vents[0]! % map.width, cy: Math.floor(map.vents[0]! / map.width) }
    const still = { hp: 400, heldTicks: 600 }
    let at = fight(s, [foe('slagback', vent, still), foe('brute', vent, { ...still, id: 901 })])
    for (let i = 0; i < 300; i++) at = step(at, []).state
    expect(at.enemies[0]!.hp).toBeGreaterThan(400)
    expect(at.enemies[1]!.hp).toBeLessThan(400)
  })

  it('a Cliff Ram gathers speed on the straight and loses it at a corner', () => {
    const s = run('highlands')
    const path = [getRunMap(s).spawn, ...road(s)]
    let at = fight(s, [foe('cliff_ram', path[0]!, { speed: 200 })])
    let corners = 0
    let fastest = 0
    let previous = 0
    for (let i = 0; i < 400 && at.enemies.length > 0; i++) {
      const stride = at.enemies[0]!.stride ?? 0
      if (stride < previous) corners++
      previous = stride
      fastest = Math.max(fastest, nativePacePct(at.enemies[0]!))
      at = step(at, []).state
    }
    const turns = path.filter((c, i) => i > 1 && (c.cx - path[i - 1]!.cx !== path[i - 1]!.cx - path[i - 2]!.cx)).length
    expect(turns).toBeGreaterThan(0)
    expect(corners).toBeGreaterThan(0)
    expect(corners).toBeLessThanOrEqual(turns)
    expect(fastest).toBeGreaterThan(130)
  })

  it('a Riftshade keeps its veil until it sets foot on a bridge', () => {
    const s = run('riftlands')
    const map = getRunMap(s)
    const shade = foe('riftshade', road(s)[0]!)
    expect(applyHit(shade, 100)).toBe(50)
    const bridge = road(s).find((c) => map.bridge![cellIndex(map, c)])!
    let at = fight(s, [foe('riftshade', bridge)])
    at = step(step(at, []).state, []).state
    expect(at.enemies[0]!.crossed).toBe(true)
    expect(applyHit({ ...at.enemies[0]!, exposed: false }, 100)).toBe(100)
  })

  it('a Wight gets up once, at half health, unless a cairn has it', () => {
    const s = run('barrows')
    const map = getRunMap(s)
    const far = road(s).find((c) => cairnNear(map, cellCenter(c)) < 0)!
    let at = step(fight(s, [foe('wight', far, { hp: 0, heldTicks: 600 })]), [])
    expect(at.events.map((e) => e.type)).toContain('wight_rose')
    expect(at.state.enemies[0]).toMatchObject({ hp: 500, risen: true })
    expect(at.state.kills).toBe(0)
    at.state.enemies[0]!.hp = 0
    at = step(at.state, [])
    expect(at.state.kills).toBe(1)
    const near = road(s).find((c) => cairnNear(map, cellCenter(c)) >= 0)!
    expect(step(fight(s, [foe('wight', near, { hp: 0 })]), []).state.kills).toBe(1)
  })

  it('a Shellback sheds a fixed number of hits, whatever their size', () => {
    const crab = foe('shellback', { cx: 1, cy: 1 }, { plates: SHELL_PLATES })
    for (let i = 0; i < SHELL_PLATES; i++) expect(applyHit(crab, i === 0 ? 5000 : 1, true)).toBe(0)
    expect(applyHit(crab, 40)).toBe(40)
  })
})

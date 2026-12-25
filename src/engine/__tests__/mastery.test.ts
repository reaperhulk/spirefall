import { describe, expect, it } from 'vitest'
import { BACKLASH_PCT, GLACIER_EVERY_SHOTS, MANTRAP_IMMUNE_TICKS, SKYHOOK_TICKS, TOWER_SPECS, TROPHY_MAX, TROPHY_PCT, type TowerSpecId } from '../../data/content'
import { damageBreakdown, towersFire } from '../combat'
import { countWave, MASTERY_TOWERS, MASTERY_WAVES, mastered, openPaths } from '../mastery'
import { getRunMap } from '../mapgen'
import { createMeta, createRun, settleRun } from '../meta'
import { navigation } from '../navigation'
import { step } from '../step'
import type { Enemy, GameEvent, RunState, Tower } from '../types'

let next = 9000
function fighting(): RunState {
  const s = structuredClone(step(createRun(createMeta(), 'mastery', 'verdant'), [{ type: 'start_wave' }]).state)
  s.pendingSpawns = []
  return s
}
function enemy(s: RunState, x: number, over: Partial<Enemy> = {}): Enemy {
  const base = { type: 'runner', hp: 100000, maxHp: 100000, speed: 20, slowFactor: 100, slowTicks: 0, bounty: 10, damage: 1, shield: 0, armor: 0, healCooldown: 0, broodCooldown: 0, phased: false, phaseCooldown: 0, burnTicks: 0, burnPerTick: 0, overcharge: 0, mechCooldown: 0, mechActiveTicks: 0, brittleTicks: 0, targetCell: null }
  const e = { ...base, ...over, id: next++, pos: { x, y: 4500 } } as Enemy
  s.enemies.push(e)
  return e
}
function tower(s: RunState, type: Tower['type'], spec: TowerSpecId | null, over: Partial<Tower> = {}): Tower {
  const t = { id: next++, type, tier: 3, spec, enhance: 0, cell: { cx: 5, cy: 4 }, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0, ...over } as Tower
  s.towers.push(t)
  return t
}
function fire(s: RunState): GameEvent[] {
  const events: GameEvent[] = []
  for (const t of s.towers) t.cooldown = 0
  const map = getRunMap(s)
  towersFire(s, map, navigation(map, s.towers).field, events)
  return events
}

describe('third paths', () => {
  it('every fighting tower has two open paths and one to earn', () => {
    for (const type of MASTERY_TOWERS) {
      const specs = TOWER_SPECS[type]!
      expect(specs.map((sp) => sp.mastery === true)).toEqual([false, false, true])
      const s = fighting()
      expect(openPaths(s, type)).toHaveLength(2)
      s.masteries = [type]
      expect(openPaths(s, type)).toHaveLength(3)
      s.rulesVersion = 17
      expect(openPaths(s, type)).toHaveLength(2)
    }
  })

  it('refuses a path that is not open, and takes it once it is', () => {
    const s = fighting()
    s.gold = 5000
    const t = tower(s, 'arrow', null)
    const order = { type: 'specialize_tower' as const, id: t.id, spec: 'skyhook' as const }
    expect(step(s, [order]).events).toContainEqual(expect.objectContaining({ type: 'command_rejected', reason: 'this path is not open yet' }))
    s.masteries = ['arrow']
    expect(step(s, [order]).state.towers.find((x) => x.id === t.id)!.spec).toBe('skyhook')
  })

  it('counts cleared waves for each kind standing, banks them, and opens the path to the next run', () => {
    const s = fighting()
    tower(s, 'frost', null)
    tower(s, 'frost', null, { cell: { cx: 7, cy: 4 } })
    tower(s, 'mint', null, { cell: { cx: 8, cy: 4 } })
    countWave(s)
    countWave(s)
    expect(s.wavesByTower).toEqual({ frost: 2 })
    const meta = { ...createMeta(), towerWaves: { frost: MASTERY_WAVES - 2 } }
    expect(mastered(meta)).toEqual([])
    const settled = settleRun(meta, { ...s, phase: 'defeat' })
    expect(settled.meta.towerWaves).toEqual({ frost: MASTERY_WAVES })
    expect(settled.summary.mastered).toEqual(['frost'])
    expect(createRun(settled.meta, 'after').masteries).toEqual(['frost'])
    expect(settleRun(settled.meta, { ...s, phase: 'defeat' }).summary.mastered).toBeUndefined()
  })

  it('a daily opens every path for everyone', () => {
    expect(createRun(createMeta(), 'daily-2026-12-25').masteries).toEqual([...MASTERY_TOWERS])
  })

  it('Skyhook drags a flier down where a cannon can reach it', () => {
    const s = fighting()
    const flier = enemy(s, 6000, { type: 'flier' })
    const cannon = tower(s, 'cannon', null)
    fire(s)
    expect(cannon.shots).toBe(0)
    tower(s, 'arrow', 'skyhook', { cell: { cx: 7, cy: 4 } })
    fire(s)
    expect(flier.hookTicks).toBe(SKYHOOK_TICKS)
    expect(flier.slowTicks).toBeGreaterThan(0)
    fire(s)
    expect(cannon.shots).toBe(1)
  })

  it('Thunderclap staggers everything in the blast but a guardian, and not twice in a row', () => {
    const s = fighting()
    tower(s, 'cannon', 'thunderclap')
    const [a, b, boss] = [enemy(s, 5600), enemy(s, 5900), enemy(s, 5700, { type: 'boss' })]
    fire(s)
    expect(a.heldTicks).toBeGreaterThan(MANTRAP_IMMUNE_TICKS)
    expect(b.heldTicks).toBeGreaterThan(MANTRAP_IMMUNE_TICKS)
    expect(boss.heldTicks ?? 0).toBe(0)
    a.heldTicks = 40 // shaking it off
    fire(s)
    expect(a.heldTicks).toBe(40)
  })

  it('Glacier freezes on its third shot', () => {
    const s = fighting()
    tower(s, 'frost', 'glacier')
    const e = enemy(s, 5600)
    for (let shot = 1; shot <= GLACIER_EVERY_SHOTS; shot++) {
      expect(e.heldTicks ?? 0).toBe(0)
      fire(s)
    }
    expect(e.heldTicks).toBeGreaterThan(MANTRAP_IMMUNE_TICKS)
  })

  it('Backlash spends the jumps it could not make on the last enemy it found', () => {
    const hurt = (spec: TowerSpecId | null, bodies: number) => {
      const s = fighting()
      tower(s, 'tesla', spec)
      const foes = Array.from({ length: bodies }, (_, i) => enemy(s, 5600 + i * 200))
      fire(s)
      return foes.reduce((sum, e) => sum + e.maxHp - e.hp, 0)
    }
    expect(BACKLASH_PCT).toBeLessThan(100)
    expect(hurt('backlash', 1)).toBeGreaterThan(hurt(null, 1))
    expect(hurt('backlash', 12)).toBe(hurt(null, 12)) // a full crowd leaves nothing over
  })

  it('Trophy Hunter grows with every elite, to a limit, and the breakdown shows it', () => {
    const s = fighting()
    const t = tower(s, 'sniper', 'trophy')
    const before = damageBreakdown(s, t).totalPct
    enemy(s, 5600, { type: 'brute', hp: 1 })
    fire(s)
    expect(t.trophies).toBe(1)
    expect(damageBreakdown(s, t).totalPct).toBe(before + TROPHY_PCT)
    s.enemies = []
    enemy(s, 5600, { hp: 1 }) // no elite, no trophy
    fire(s)
    expect(t.trophies).toBe(1)
    t.trophies = TROPHY_MAX
    s.enemies = []
    enemy(s, 5600, { type: 'brute', hp: 1 })
    fire(s)
    expect(t.trophies).toBe(TROPHY_MAX)
  })

  it('Impaler takes a share of what is left, less from a guardian, and never kills with it', () => {
    const hurt = (spec: TowerSpecId | null, type: Enemy['type']) => {
      const s = fighting()
      tower(s, 'spikes', spec)
      const e = enemy(s, 5500, { type })
      fire(s)
      expect(e.hp).toBeGreaterThan(0)
      return e.maxHp - e.hp
    }
    const share = (type: Enemy['type']) => hurt('impaler', type) - hurt(null, type)
    expect(share('runner')).toBeGreaterThan(3900)
    expect(share('boss')).toBeGreaterThan(900)
    expect(share('boss')).toBeLessThan(1100)
  })

  it('Sunlance burns what stands in the way, only at full ramp', () => {
    const s = fighting()
    const t = tower(s, 'lance', 'sunlance', { targeting: 'strongest' })
    const between = enemy(s, 6200, { hp: 500, maxHp: 500 })
    const mark = enemy(s, 7000)
    t.rampTarget = mark.id
    t.rampStacks = 3
    fire(s)
    expect(between.hp).toBe(500)
    t.rampStacks = 10
    fire(s)
    expect(between.hp).toBeLessThan(500)
  })
})

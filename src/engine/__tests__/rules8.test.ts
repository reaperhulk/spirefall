import { describe, expect, it } from 'vitest'
import { ENEMIES } from '../../data/content'
import { cellCenter } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { deriveStream } from '../rng'
import { step } from '../step'
import { generateWave } from '../waves'
import type { CellPos, Enemy, EnemyType, RunState, Tower } from '../types'

// Rules 8: Sappers jam towers, Hornbearers drive the ground horde on.

function enemy(id: number, type: EnemyType, at: CellPos, over: Partial<Enemy> = {}): Enemy {
  const def = ENEMIES[type]
  return {
    id, type, pos: cellCenter(at), hp: 500, maxHp: 500, speed: def.speed, slowFactor: 100, slowTicks: 0, bounty: def.bounty,
    damage: def.damage, shield: 0, armor: 0, healCooldown: 0, broodCooldown: 0, phased: false, phaseCooldown: 0, burnTicks: 0,
    burnPerTick: 0, overcharge: 0, mechCooldown: 0, mechActiveTicks: 0, brittleTicks: 0, targetCell: null, ...over,
  }
}

function tower(id: number, cell: CellPos, type: Tower['type'] = 'arrow'): Tower {
  return { id, type, tier: 1, spec: null, enhance: 0, cell, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0 }
}

function lab(): { s: RunState; start: CellPos } {
  const s = createRun(createMeta(), 'rules8-lab', 'verdant')
  s.phase = 'wave'
  s.wave = 10
  s.pendingSpawns = [{ type: 'runner', tick: 1_000_000 }]
  s.nextEntityId = 100
  return { s, start: getRunMap(s).spawn }
}

const near = (c: CellPos, dy: number): CellPos => ({ cx: c.cx + 1, cy: c.cy + dy })

describe('Sappers', () => {
  it('jam the nearest fighting tower, which holds its fire until the charge burns out', () => {
    const { s, start } = lab()
    s.enemies = [enemy(1, 'sapper', start, { speed: 1, jamCooldown: 0 })]
    s.towers = [tower(2, near(start, 1)), tower(3, near(start, -2)), tower(4, near(start, 0), 'mint')]
    let r = step(s, [])
    expect(r.events.filter((e) => e.type === 'tower_jammed').map((e) => e.id)).toEqual([2])
    const { durationTicks } = ENEMIES.sapper.jam!
    let quiet = 0
    while (!r.events.some((e) => e.type === 'tower_fired' && e.id === 2)) {
      r = step(r.state, [])
      quiet += 1
      expect(quiet).toBeLessThan(200)
    }
    expect(quiet).toBe(durationTicks)
    expect(r.state.towers[1]!.shots).toBeGreaterThan(1) // the rest fight on
  })

  it('an overcharge burns the charge off at once', () => {
    const { s, start } = lab()
    s.enemies = [enemy(1, 'sapper', start, { speed: 1, jamCooldown: 100 })]
    s.towers = [{ ...tower(2, near(start, 1)), jamTicks: 50 }]
    const { state, events } = step(s, [{ type: 'overcharge_tower', id: 2 }])
    expect(events.some((e) => e.type === 'jam_cleared')).toBe(true)
    expect(events.some((e) => e.type === 'tower_fired' && e.id === 2)).toBe(true)
    expect(state.towers[0]!.jamTicks).toBe(0)
  })

  it('hold the charge while no tower is in reach', () => {
    const { s, start } = lab()
    s.enemies = [enemy(1, 'sapper', start, { speed: 1, jamCooldown: 0 })]
    s.towers = [tower(2, { cx: 20, cy: 1 })]
    const { state, events } = step(s, [])
    expect(events.some((e) => e.type === 'tower_jammed')).toBe(false)
    expect(state.enemies[0]!.jamCooldown).toBe(0)
  })
})

describe('Hornbearers', () => {
  const moved = (over: Partial<Enemy>, horn: boolean, type: EnemyType = 'brute'): number => {
    const { s, start } = lab()
    s.enemies = [enemy(1, type, start, over), ...(horn ? [enemy(2, 'herald', start)] : [])]
    const after = step(s, []).state.enemies[0]!
    const from = cellCenter(start)
    return Math.abs(after.pos.x - from.x) + Math.abs(after.pos.y - from.y)
  }

  it('hurry ground allies in earshot, but never slowed ones or fliers', () => {
    expect(moved({}, true)).toBe(Math.floor((moved({}, false) * ENEMIES.herald.rally!.speedPct) / 100))
    expect(moved({ slowTicks: 30, slowFactor: 60 }, true)).toBe(moved({ slowTicks: 30, slowFactor: 60 }, false))
    expect(moved({}, true, 'flier')).toBe(moved({}, false, 'flier'))
  })

  it('rout their followers when they fall', () => {
    const { s, start } = lab()
    const far = { cx: 20, cy: 1 }
    s.enemies = [enemy(1, 'brute', start), enemy(2, 'herald', start, { hp: 0 }), enemy(3, 'brute', far)]
    const { state, events } = step(s, [])
    expect(events.find((e) => e.type === 'horde_routed')).toMatchObject({ count: 1 })
    const [close, distant] = state.enemies
    expect(close!.slowFactor).toBe(ENEMIES.herald.rally!.routPct)
    expect(close!.slowTicks).toBeGreaterThan(0)
    expect(distant!.slowTicks).toBe(0)
  })
})

it('the new roster stands in for Brutes and changes nothing else about a wave', () => {
  for (const wave of [8, 9, 13, 14, 20]) {
    const at = (roster: boolean) => generateWave(deriveStream(`same${wave}`, 'waves'), wave, 2500, roster)
    const [before, after] = [at(false), at(true)]
    expect(after.rng).toEqual(before.rng)
    expect(after.spawns.map((p) => p.tick)).toEqual(before.spawns.map((p) => p.tick))
    after.spawns.forEach((p, i) => {
      if (p.type !== before.spawns[i]!.type) expect(before.spawns[i]!.type).toBe('brute')
      expect(ENEMIES[p.type].unlockWave).toBeLessThanOrEqual(wave)
    })
  }
})

it('older rules never draw the new roster', () => {
  const seen = (roster: boolean) => {
    const types = new Set<EnemyType>()
    for (let wave = 9; wave < 24; wave++) for (const p of generateWave(deriveStream(`w${wave}`, 'waves'), wave, 2500, roster).spawns) types.add(p.type)
    return types
  }
  expect(seen(true).has('sapper') && seen(true).has('herald')).toBe(true)
  expect(seen(false).has('sapper') || seen(false).has('herald')).toBe(false)
  // and a run saved under rules 7 still fields the wave it scouted
  const s = createRun(createMeta(), 'old-roster')
  s.rulesVersion = 7
  s.wave = 13
  const { state } = step(s, [{ type: 'start_wave' }])
  expect(state.pendingSpawns.some((p) => p.type === 'sapper' || p.type === 'herald')).toBe(false)
})

import { describe, expect, it } from 'vitest'
import { RELIC_IDS, RELICS } from '../../data/content'
import { BOND_DAMAGE_PCT, BOND_IDS, BONDS, bonded, bondsCompletedBy, bondsHeld, callPartner } from '../bonds'
import { collectDead, damageBreakdown, effectiveDamagePct, formationPct, towersFire } from '../combat'
import { cellCenter } from '../grid'
import { getRunMap } from '../mapgen'
import { navigation } from '../navigation'
import { relicPool } from '../campaign'
import { createMeta, createRun } from '../meta'
import { step } from '../step'
import type { Enemy, GameEvent, RelicId, RunState, Tower } from '../types'

function fighting(...relics: RelicId[]): RunState {
  const s = structuredClone(step(createRun(createMeta(), 'bonds', 'verdant'), [{ type: 'start_wave' }]).state)
  s.relics = relics
  s.pendingSpawns = []
  s.gold = 1000
  return s
}
let next = 9000
function enemy(s: RunState, x: number, over: Partial<Enemy> = {}): Enemy {
  const base = { type: 'runner', hp: 1000, maxHp: 1000, speed: 20, slowFactor: 100, slowTicks: 0, bounty: 10, damage: 1, shield: 0, armor: 0, healCooldown: 0, broodCooldown: 0, phased: false, phaseCooldown: 0, burnTicks: 0, burnPerTick: 0, overcharge: 0, mechCooldown: 0, mechActiveTicks: 0, brittleTicks: 0, targetCell: null }
  const e = { ...base, ...over, id: next++, pos: { x, y: 3500 } } as Enemy
  s.enemies.push(e)
  return e
}
function tower(s: RunState, type: Tower['type'], over: Partial<Tower> = {}): Tower {
  const t = { id: next++, type, tier: 1, spec: null, enhance: 0, cell: { cx: 5, cy: 4 }, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0, ...over } as Tower
  s.towers.push(t)
  return t
}

function volley(s: RunState, events: GameEvent[]): void {
  const map = getRunMap(s)
  towersFire(s, map, navigation(map, s.towers).field, events)
}

describe('relic bonds', () => {
  it('pairs two different real relics, each pair once', () => {
    const keys = BOND_IDS.map((id) => [...BONDS[id].relics].sort().join('+'))
    expect(new Set(keys).size).toBe(keys.length)
    for (const id of BOND_IDS) {
      expect(BONDS[id].relics[0]).not.toBe(BONDS[id].relics[1])
      for (const r of BONDS[id].relics) expect(RELICS[r]).toBeDefined()
    }
  })

  it('needs both halves, and rules 16', () => {
    const s = fighting('winters_grip')
    expect(bondsHeld(s)).toEqual([])
    expect(bondsCompletedBy(s, 'shatter')).toEqual(['deep_winter'])
    s.relics.push('shatter')
    expect(bondsHeld(s)).toEqual(['deep_winter'])
    s.rulesVersion = 15
    expect(bonded(s, 'deep_winter')).toBe(false)
  })

  it('sharpens every tower for each bond held, and the breakdown says so', () => {
    const s = fighting('winters_grip')
    const t = tower(s, 'arrow')
    const before = effectiveDamagePct(s, 'arrow')
    s.relics.push('shatter', 'shatterheart')
    expect(effectiveDamagePct(s, 'arrow')).toBe(before + 2 * BOND_DAMAGE_PCT)
    expect(damageBreakdown(s, t).totalPct).toBe(effectiveDamagePct(s, 'arrow'))
  })

  it('announces a bond the moment its second half is taken', () => {
    const s = fighting('stoneskin')
    s.phase = 'build'
    s.enemies = []
    s.relicOffer = ['field_medicine']
    const { events } = step(s, [{ type: 'choose_relic', relic: 'field_medicine' }])
    expect(events).toContainEqual({ type: 'bond_formed', bond: 'bedrock' })
  })

  it('calls a partner to about a third of the offers that lack one, and leaves the other cards alone', () => {
    let called = 0
    const offer: RelicId[] = ['colossus', 'caravan', 'phalanx']
    for (let i = 0; i < 300; i++) {
      const s = fighting('winters_grip')
      s.seed = `call-${i}`
      const out = callPartner(s, offer, RELIC_IDS.filter((r) => r !== 'winters_grip'))
      expect(out.slice(0, 2)).toEqual(offer.slice(0, 2))
      if (out[2] !== 'phalanx') {
        expect(['shatter', 'shatterheart']).toContain(out[2])
        called++
      }
    }
    expect(called).toBeGreaterThan(70)
    expect(called).toBeLessThan(130)
  })

  it('never calls a relic whose seal is unbroken', () => {
    for (let i = 0; i < 40; i++) {
      const s = fighting('heavy_powder') // its partner is sealed on a new account
      s.seed = `sealed-${i}`
      expect(callPartner(s, ['colossus'], relicPool(s))).toEqual(['colossus'])
    }
  })

  it('Splinterstorm bounces an arrow twice', () => {
    const shot = (...relics: RelicId[]) => {
      const s = fighting(...relics)
      tower(s, 'arrow')
      for (const x of [5500, 6000, 6500, 7000]) enemy(s, x)
      const events: GameEvent[] = []
      volley(s, events)
      return events.find((e) => e.type === 'tower_fired')
    }
    expect(shot('ricochet_strings')).toMatchObject({ targets: { length: 2 } })
    expect(shot('ricochet_strings', 'piercing_arrows')).toMatchObject({ targets: { length: 3 } })
  })

  it('Wildfire passes a cooler fire to those near a burning death', () => {
    const s = fighting('heavy_powder', 'cinder_shells')
    enemy(s, 5000, { hp: 0, burnTicks: 10, burnPerTick: 10 })
    const near = enemy(s, 5900)
    const far = enemy(s, 8000)
    const events: GameEvent[] = []
    collectDead(s, events)
    expect(near).toMatchObject({ burnPerTick: 6 })
    expect(near.burnTicks).toBeGreaterThan(0)
    expect(far.burnTicks).toBe(0)
    expect(events.some((e) => e.type === 'fire_spread')).toBe(true)
  })

  it('Midas pays a lucky kill three times over', () => {
    const paid = (...relics: RelicId[]) => {
      const s = fighting('fortune_idol', ...relics)
      for (let i = 0; i < 60; i++) enemy(s, 5000, { hp: 0, bounty: 10 })
      const events: GameEvent[] = []
      collectDead(s, events)
      const lucky = events.find((e) => e.type === 'enemy_killed' && e.lucky)
      return lucky?.type === 'enemy_killed' ? lucky.bounty : 0
    }
    expect(paid()).toBe(20)
    expect(paid('golden_touch')).toBe(36) // (10 + 2) x 3
  })

  it('Bedrock turns the first blow of a wave, but not the second and not a guardian', () => {
    const arrive = (types: Enemy['type'][]) => {
      let s = fighting('stoneskin', 'field_medicine')
      s.spireHp = s.spireMaxHp = 30
      const map = getRunMap(s)
      const gate = cellCenter(map.spire)
      const hurt: number[] = []
      for (const type of types) {
        const e = enemy(s, 5000, { type, damage: 3 })
        e.pos = { x: gate.x - 1000, y: gate.y }
        e.targetCell = null
      }
      for (let i = 0; i < 1200 && s.enemies.length > 0 && s.phase === 'wave'; i++) {
        const r = step(s, [])
        s = r.state
        for (const ev of r.events) if (ev.type === 'enemy_reached_spire') hurt.push(ev.damage)
      }
      return hurt
    }
    expect(arrive(['runner', 'runner'])).toEqual([0, 2])
    expect(arrive(['boss'])).toEqual([2])
  })

  it('The Brink holds Last Stand from three quarters health', () => {
    const at = (hp: number, ...relics: RelicId[]) => {
      const s = fighting(...relics)
      s.spireMaxHp = 100
      s.spireHp = hp
      return effectiveDamagePct(s, 'arrow')
    }
    expect(at(75, 'last_stand')).toBe(at(100, 'last_stand'))
    expect(at(75, 'last_stand', 'glass_cannon')).toBe(at(100, 'last_stand', 'glass_cannon') + 30)
    expect(at(76, 'last_stand', 'glass_cannon')).toBe(at(100, 'last_stand', 'glass_cannon'))
  })

  it('Hermitage pays towers that stand alone, and only them', () => {
    const s = fighting('lone_sentinel', 'longsight')
    const alone = tower(s, 'arrow')
    expect(formationPct(s, alone)).toBe(55)
    tower(s, 'cannon', { cell: { cx: 6, cy: 4 } })
    expect(formationPct(s, alone)).toBe(0)
  })

  it('Rolling Thunder slows what a tesla touches, and High Noon keeps a lance at full climb', () => {
    const s = fighting('overcharge', 'echo_chamber')
    tower(s, 'tesla')
    const hit = enemy(s, 5500)
    volley(s, [])
    expect(hit).toMatchObject({ slowFactor: 85, slowTicks: 15 })

    const l = fighting('duelists_oath', 'burning_glass')
    const lance = tower(l, 'lance', { rampStacks: 6, rampTarget: 1 })
    enemy(l, 5500)
    volley(l, [])
    expect(lance.rampStacks).toBe(6)
  })

  it('The Red Thread puts critical hits through a shield', () => {
    const hurt = (...relics: RelicId[]) => {
      const s = fighting(...relics)
      s.mods.critChancePct = 100
      tower(s, 'arrow')
      const e = enemy(s, 5500, { shield: 500 })
      volley(s, [])
      return e.maxHp - e.hp
    }
    expect(hurt('keen_sights')).toBe(0)
    expect(hurt('keen_sights', 'executioners_seal')).toBeGreaterThan(0)
  })

  it('Axe and Hourglass halves the blade’s recovery', () => {
    const wait = (...relics: RelicId[]) => {
      const s = fighting(...relics)
      const e = enemy(s, 5000, { hp: 10 })
      return step(s, [{ type: 'execute_enemy', id: e.id }]).state.executeCd
    }
    const slow = wait('overclock')
    expect(slow).toBeGreaterThan(0)
    expect(Math.abs(wait('overclock', 'headsmans_due') * 2 - slow)).toBeLessThanOrEqual(2)
  })
})

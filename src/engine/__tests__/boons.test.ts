import { describe, expect, it } from 'vitest'
import {
  BOON_BOUNTY_GOLD,
  BOON_CRIT_PCT,
  BOON_DAMAGE_PCT,
  BOON_IDS,
  BOON_MASONS_HP,
  BOON_RANGE_PCT,
  BOON_RUST_SHIELD,
  BOON_SLOW_PCT,
  ENEMIES,
  FIRST_BOONS,
  type BoonId,
} from '../../data/content'
import { boonPool } from '../campaign'
import { effectiveDamagePct, towerCritChancePct, towerRangeOnBoard } from '../combat'
import { cellCenter } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { step } from '../step'
import type { Enemy, RunState, Tower } from '../types'

// Wave boons: two single-wave perks offered every build phase. Never a
// gate, nothing outlives its wave, every effect exact.

function makeEnemy(state: RunState, overrides: Partial<Enemy> & { id: number }): Enemy {
  const def = ENEMIES.runner
  return {
    type: 'runner',
    pos: cellCenter({ cx: 10, cy: 6 }),
    hp: def.hp,
    maxHp: def.hp,
    speed: def.speed,
    slowFactor: 100,
    slowTicks: 0,
    bounty: 1,
    damage: 1,
    shield: 0,
    armor: 0,
    healCooldown: 0,
    broodCooldown: 0,
    phased: false,
    phaseCooldown: 0,
    burnTicks: 0,
    burnPerTick: 0,
    overcharge: 0,
    mechCooldown: 0,
    mechActiveTicks: 0,
    brittleTicks: 0,
    targetCell: null,
    ...overrides,
  }
}

describe('wave boons', () => {
  it('the first offer is on the table at run start — two distinct boons', () => {
    const s = createRun(createMeta(), 'boon-lab')
    expect(s.boonOffer).toHaveLength(2)
    expect(s.boonOffer![0]).not.toBe(s.boonOffer![1])
    for (const b of s.boonOffer!) expect(BOON_IDS).toContain(b)
  })

  it('choosing applies for the coming wave; starting unchosen forfeits', () => {
    let s = createRun(createMeta(), 'boon-lab')
    const pick = s.boonOffer![0]!
    let r = step(s, [{ type: 'choose_boon', boon: pick }])
    expect(r.state.activeBoon).toBe(pick)
    expect(r.state.boonOffer).toBeNull()
    expect(r.events.some((e) => e.type === 'boon_chosen')).toBe(true)
    // An un-offered boon is refused.
    s = createRun(createMeta(), 'boon-lab')
    const notOffered = BOON_IDS.find((b) => !s.boonOffer!.includes(b))!
    r = step(s, [{ type: 'choose_boon', boon: notOffered }])
    expect(r.events.some((e) => e.type === 'command_rejected')).toBe(true)
    // Skipping: start the wave and the offer is gone, no boon active.
    s = createRun(createMeta(), 'boon-lab')
    r = step(s, [{ type: 'start_wave' }])
    expect(r.state.boonOffer).toBeNull()
    expect(r.state.activeBoon).toBeNull()
  })

  it('the blessing dies with its wave, and the next offer appears', () => {
    let s = createRun(createMeta(), 'boon-lab')
    s.activeBoon = 'sharpened'
    s.phase = 'wave'
    s.wave = 1
    s.enemies = []
    s.pendingSpawns = []
    s = step(s, []).state // wave clears this tick
    expect(s.phase).toBe('build')
    expect(s.activeBoon).toBeNull()
    expect(s.boonOffer).toHaveLength(2)
  })

  it('Sharpened Steel: exactly +15% while active', () => {
    const s = createRun(createMeta(), 'boon-lab')
    expect(effectiveDamagePct(s, 'arrow')).toBe(100)
    s.activeBoon = 'sharpened'
    expect(effectiveDamagePct(s, 'arrow')).toBe(100 + BOON_DAMAGE_PCT)
  })

  it('War Levy: +2 gold per kill, this wave only', () => {
    let s = createRun(createMeta(), 'boon-lab')
    s.phase = 'wave'
    s.wave = 1
    s.pendingSpawns = [{ type: 'runner', tick: 1_000_000 }]
    s.activeBoon = 'bounty'
    s.enemies = [makeEnemy(s, { id: 1, hp: 0 })]
    s.collectAt = cellCenter({ cx: 10, cy: 6 }) // the levy drops as a coin; catch it
    const before = s.gold
    s = step(s, []).state
    expect(s.gold).toBe(before + 1 + BOON_BOUNTY_GOLD)
  })

  it('Quickened Air: +1 ability recovery per tick', () => {
    let s = createRun(createMeta(), 'boon-lab')
    s.phase = 'wave'
    s.wave = 1
    s.pendingSpawns = [{ type: 'runner', tick: 1_000_000 }]
    s.activeBoon = 'swift'
    s.abilities = { meteor: 100 }
    s = step(s, []).state
    expect(s.abilities['meteor']).toBe(98)
  })

  it('Hoarfrost Wind: the horde wades at 90% speed', () => {
    const s = createRun(createMeta(), 'boon-lab')
    s.phase = 'wave'
    s.wave = 1
    s.pendingSpawns = [{ type: 'runner', tick: 1_000_000 }]
    const at = cellCenter({ cx: 2, cy: 2 })
    s.enemies = [makeEnemy(s, { id: 1, pos: { ...at } })]
    const plain = step(s, []).state.enemies[0]!.pos
    const slowed = createRun(createMeta(), 'boon-lab')
    slowed.phase = 'wave'
    slowed.wave = 1
    slowed.pendingSpawns = [{ type: 'runner', tick: 1_000_000 }]
    slowed.activeBoon = 'frosted'
    slowed.enemies = [makeEnemy(slowed, { id: 1, pos: { ...at } })]
    const dragged = step(slowed, []).state.enemies[0]!.pos
    const plainMoved = Math.abs(plain.x - at.x) + Math.abs(plain.y - at.y)
    const draggedMoved = Math.abs(dragged.x - at.x) + Math.abs(dragged.y - at.y)
    expect(draggedMoved).toBe(Math.floor((ENEMIES.runner.speed * BOON_SLOW_PCT) / 100))
    expect(draggedMoved).toBeLessThan(plainMoved)
  })

  it('Clear Air: every tower sees farther, and Keen Edge cuts oftener', () => {
    const s = createRun(createMeta(), 'boon-lab', 'verdant')
    const map = getRunMap(s)
    const tower: Tower = { id: 1, type: 'arrow', tier: 1, spec: null, enhance: 0, cell: { cx: 3, cy: 3 }, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0 }
    const [range, crit] = [towerRangeOnBoard(s, map, tower), towerCritChancePct(s, tower)]
    expect(towerRangeOnBoard({ ...s, activeBoon: 'clear_air' }, map, tower)).toBe(Math.floor((range * BOON_RANGE_PCT) / 100))
    expect(towerCritChancePct({ ...s, activeBoon: 'keen_edge' }, tower)).toBe(crit + BOON_CRIT_PCT)
  })

  it('Rust Rain: the wave marches with half its armor and thinner shields', () => {
    const march = (boon: BoonId | null): Enemy => {
      const s = createRun(createMeta(), 'boon-lab', 'verdant')
      Object.assign(s, { phase: 'wave', wave: 14, hpScalePct: 900, activeBoon: boon, activeAffix: 'shielded', pendingSpawns: [{ type: 'brute', tick: 0 }] })
      return step(s, []).state.enemies[0]!
    }
    const [plain, rusted] = [march(null), march('rust')]
    expect(plain.armor).toBeGreaterThan(1)
    expect(rusted.armor).toBe(Math.floor(plain.armor / 2))
    expect(rusted.shield).toBe(plain.shield - BOON_RUST_SHIELD)
    expect(rusted.hp).toBe(plain.hp)
  })

  it('Masons’ Shift: mends when the wave is cleared, and is offered only where it can', () => {
    const cleared = (boon: BoonId | null): number => {
      const s = createRun(createMeta(), 'boon-lab', 'verdant')
      Object.assign(s, { phase: 'wave', wave: 1, spireHp: 2, activeBoon: boon, pendingSpawns: [], enemies: [] })
      return step(s, []).state.spireHp
    }
    expect(cleared('masons')).toBe(cleared(null) + BOON_MASONS_HP)
    const s = { ...createRun(createMeta(), 'boon-lab'), rulesVersion: 20 }
    expect(boonPool(s)).not.toContain('masons')
    expect(boonPool({ ...s, spireHp: 3 })).toEqual(BOON_IDS)
    expect(boonPool({ ...s, spireHp: 3, trials: ['no_mercy'] })).not.toContain('masons')
    expect(boonPool({ ...s, spireHp: 3, rulesVersion: 19 })).toEqual(FIRST_BOONS)
    expect(boonPool({ ...createRun(createMeta(), 'boon-lab'), spireHp: 3 })).toEqual(FIRST_BOONS) // withdrawn from new runs
  })
})

import { describe, expect, it } from 'vitest'
import { BURNING_GLASS_PCT, ENEMIES, HEADSMAN_BOUNTY_MULT, HEADSMAN_COOLDOWN_TICKS, LONE_SENTINEL_PCT, PHALANX_PCT, SELL_REFUND_PCT } from '../../data/content'
import { seasonedMeta } from '../../harness/scenarios'
import { relicPool } from '../campaign'
import { damageBreakdown, formationPct } from '../combat'
import { createRun } from '../meta'
import { step } from '../step'
import type { Enemy, RelicId, RunState, Tower, TowerType } from '../types'

const NEW: RelicId[] = ['lone_sentinel', 'phalanx', 'burning_glass', 'headsmans_due', 'caravan']

function field(relics: RelicId[], towers: [type: TowerType, cx: number, cy: number][]): RunState {
  const run = createRun(seasonedMeta(), 'formation', 'verdant')
  run.relics = relics
  run.towers = towers.map(([type, cx, cy], i): Tower => ({
    id: 500 + i, type, tier: 1, spec: null, enhance: 0, cell: { cx, cy }, cooldown: 0,
    targeting: 'first', kills: 0, damageDealt: 0, shots: 3,
  }))
  return run
}

function wounded(hp: number, maxHp: number, pos = { x: 4500, y: 4500 }): Enemy {
  return {
    id: 900, type: 'brute', hp, maxHp, speed: 0, bounty: 10, damage: 1, armor: 0, shield: 0, pos,
    targetCell: null, slowTicks: 0, slowFactor: 100, burnTicks: 0, burnPerTick: 0, overcharge: 0, phased: false,
    healCooldown: 0, broodCooldown: 0, phaseCooldown: 0, mechCooldown: 0, mechActiveTicks: 0, brittleTicks: 0,
  }
}

describe('formation and hand relics', () => {
  it('join the pool only for runs that began with them', () => {
    const run = createRun(seasonedMeta(), 'formation-pool')
    expect(relicPool(run)).toEqual(expect.arrayContaining(NEW))
    expect(relicPool({ ...run, rulesVersion: 10 }).filter((r) => NEW.includes(r))).toEqual([])
  })

  it('Lone Sentinel pays for clear ground, Phalanx for touching kin', () => {
    const towers: [TowerType, number, number][] = [['arrow', 5, 5], ['arrow', 6, 5], ['cannon', 7, 6], ['arrow', 12, 9]]
    const alone = field(['lone_sentinel'], towers)
    expect(alone.towers.map((t) => formationPct(alone, t))).toEqual([0, 0, 0, LONE_SENTINEL_PCT])
    const ranks = field(['phalanx'], [...towers, ['arrow', 6, 4]])
    expect(ranks.towers.map((t) => formationPct(ranks, t))).toEqual([PHALANX_PCT, PHALANX_PCT * 2, 0, 0, PHALANX_PCT])
    // The panel shows what the shot uses.
    expect(damageBreakdown(ranks, ranks.towers[1]!).totalPct).toBe(100 + PHALANX_PCT * 2)
  })

  it('Burning Glass lifts tower damage only while the beam is on the target', () => {
    const dealt = (relics: RelicId[], beam: boolean): number => {
      let run = field(relics, [['cannon', 5, 5]])
      run.towers[0]!.cooldown = 5 // the beam needs a moment on it first
      run.phase = 'wave'
      run.enemies = [wounded(50_000, 50_000, { x: 6500, y: 5500 })]
      run.pendingSpawns = [{ type: 'runner', tick: 1e6 }]
      run.beamTarget = beam ? { x: 6500, y: 5500 } : null
      for (let i = 0; i < 20; i++) run = step(run, []).state
      return run.towers[0]!.damageDealt
    }
    const plain = dealt([], true)
    expect(plain).toBeGreaterThan(0)
    expect(dealt(['burning_glass'], false)).toBe(plain)
    expect(dealt(['burning_glass'], true)).toBe(Math.floor((plain * (100 + BURNING_GLASS_PCT)) / 100))
  })

  it("Headsman's Due triples the execution bonus and hurries every ability", () => {
    const execute = (relics: RelicId[]) => {
      const run = field(relics, [])
      run.phase = 'wave'
      run.enemies = [wounded(1, 1000)]
      run.abilities = { ...run.abilities, meteor: 300 }
      const { state, events } = step(run, [{ type: 'execute_enemy', id: 900 }])
      const done = events.find((e) => e.type === 'enemy_executed')
      return { bonus: done?.type === 'enemy_executed' ? done.bonus : -1, meteor: state.abilities.meteor! }
    }
    const without = execute([])
    const withIt = execute(['headsmans_due'])
    expect(without.bonus).toBe(ENEMIES.brute.bounty)
    expect(withIt.bonus).toBe(without.bonus * HEADSMAN_BOUNTY_MULT)
    expect(without.meteor - withIt.meteor).toBe(HEADSMAN_COOLDOWN_TICKS)
  })

  it('Caravan returns the whole price of a tower that has fought', () => {
    const sell = (relics: RelicId[]): number => {
      const run = field(relics, [['cannon', 5, 5]])
      return step(run, [{ type: 'sell_tower', id: 500 }]).state.gold - run.gold
    }
    expect(sell([])).toBe(Math.floor((sell(['caravan']) * SELL_REFUND_PCT) / 100))
  })
})

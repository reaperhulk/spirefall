import { describe, expect, it } from 'vitest'
import { damageBreakdown } from '../combat'
import { createMeta, createRun } from '../meta'
import { HEARTH_HP, SHRINE_GIFTS, shrineGold, shrineGuards, SWORN_DAMAGE_PCT } from '../shrine'
import { step } from '../step'
import type { RunState, ShrineGift, Tower } from '../types'

function cleared(run: RunState, wave: number): { state: RunState; events: ReturnType<typeof step>['events'] } {
  return step({ ...run, wave, phase: 'wave', enemies: [], pendingSpawns: [], relicOffer: null, cataclysmOffer: null }, [])
}

// A shrine accepted with two arrows beside it, the guard's time already served.
function held(gift: ShrineGift): RunState {
  const run = cleared(createRun(createMeta(), 'shrine-gifts'), 4).state
  const { cx, cy } = run.shrine!.cell
  const guard = (id: number, dx: number, dy: number): Tower => ({
    id, type: 'arrow', tier: 1, spec: null, enhance: 0, cell: { cx: cx + dx, cy: cy + dy }, cooldown: 0,
    targeting: 'first', kills: 0, damageDealt: 0, shots: 0,
  })
  run.towers = [guard(900, -1, 0), guard(901, 1, 0), guard(902, -6, 0)]
  run.shrine = { ...run.shrine!, gift, status: 'active', guardTicks: 89 }
  return cleared(run, 5).state
}

describe('shrines', () => {
  it('wake again every seven waves, each naming a gift the seed settled', () => {
    let run = createRun(createMeta(), 'shrine-beat')
    const offered: number[] = []
    for (let wave = 1; wave <= 26; wave++) {
      const next = cleared(run, wave)
      if (next.events.some((e) => e.type === 'shrine_offered')) {
        offered.push(wave)
        expect(next.state.shrine).toMatchObject({ status: 'offered', wave: wave + 1 })
        expect(Object.keys(SHRINE_GIFTS)).toContain(next.state.shrine!.gift)
        expect(cleared(run, wave).state.shrine).toEqual(next.state.shrine)
      }
      run = next.state
    }
    expect(offered).toEqual([4, 11, 18, 25])
  })

  it('leave an older run with its one gold shrine', () => {
    const run = { ...createRun(createMeta(), 'shrine-old'), rulesVersion: 10 }
    const first = cleared(run, 4)
    expect(first.state.shrine).toMatchObject({ status: 'offered' })
    expect(first.state.shrine!.gift).toBeUndefined()
    expect(cleared(first.state, 11).state.shrine).toEqual(first.state.shrine)
  })

  it('pay the gift they named and nothing else', () => {
    const coffer = held('coffer')
    const hearth = held('hearth')
    const oath = held('oath')
    expect([coffer, hearth, oath].map((s) => s.shrine!.status)).toEqual(['won', 'won', 'won'])
    expect(coffer.gold - hearth.gold).toBe(shrineGold(5))
    expect(oath.gold).toBe(hearth.gold)
    expect(hearth.spireMaxHp - coffer.spireMaxHp).toBe(HEARTH_HP)
    expect(hearth.spireHp).toBe(hearth.spireMaxHp)
    expect(coffer.shrinesHeld).toBe(1)
  })

  it('swear in only the towers that stood guard, and the oath counts in the shot', () => {
    const run = held('oath')
    const guards = shrineGuards(run)
    expect(guards.map((t) => t.id)).toEqual([900, 901])
    expect(run.towers.map((t) => t.sworn === true)).toEqual([true, true, false])
    const [sworn, , plain] = run.towers.map((t) => damageBreakdown(run, t))
    expect(sworn!.totalPct - plain!.totalPct).toBe(SWORN_DAMAGE_PCT)
  })
})

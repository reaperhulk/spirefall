import { describe, expect, it } from 'vitest'
import { damageBreakdown, effectiveAbilityCooldown, effectiveDamagePct, effectiveTowerRange } from '../combat'
import { createMeta, createRun } from '../meta'
import { relicOfferSize, step } from '../step'
import type { Command, GameEvent, RunState, VowId } from '../types'
import { takeVow, VOW_IDS, VOWS, vowDebt, vowOpen, vowOptions } from '../vows'
import { buildCandidates } from '../../harness/placement'

const fresh = (seed = 'vow') => createRun(createMeta(), seed)
const sworn = (id: VowId, seed?: string) => {
  const s = fresh(seed)
  takeVow(s, id)
  return s
}
const send = (s: RunState, ...commands: Command[]) => step(s, commands)

// One wave with a lone runner and nothing to stop it, on a Spire that holds.
function clearWave(s: RunState): { state: RunState; events: GameEvent[] } {
  s = { ...s, spireHp: 500, spireMaxHp: 500 }
  s = send(s, { type: 'start_wave' }).state
  s.pendingSpawns = []
  s.enemies = []
  return send(s)
}
const pay = (s: RunState): number => {
  const cleared = clearWave(s).events.find((e) => e.type === 'wave_cleared')
  return cleared?.type === 'wave_cleared' ? cleared.goldAwarded : -1
}

describe('vows', () => {
  it('offers three distinct vows, settled by the seed', () => {
    const seen = new Set<VowId>()
    for (let i = 0; i < 40; i++) {
      const options = vowOptions(fresh(`offer-${i}`))
      expect(new Set(options).size).toBe(3)
      expect(vowOptions(fresh(`offer-${i}`))).toEqual(options)
      options.forEach((id) => seen.add(id))
    }
    expect(seen.size).toBe(VOW_IDS.length)
  })

  it('is taken once, from the offer, before the first wave', () => {
    const s = fresh()
    const [first, second] = vowOptions(s)
    const missing = VOW_IDS.find((id) => !vowOptions(s).includes(id))!
    expect(send(s, { type: 'take_vow', vow: missing }).state.vow).toBeUndefined()
    const taken = send(s, { type: 'take_vow', vow: first! })
    expect(taken.state.vow).toBe(first)
    expect(taken.events).toContainEqual({ type: 'vow_taken', vow: first })
    expect(send(taken.state, { type: 'take_vow', vow: second! }).state.vow).toBe(first)
    expect(vowOpen(clearWave(s).state)).toBe(false)
  })

  it('is closed to runs from before it existed', () => {
    const s = { ...fresh(), rulesVersion: 11 }
    expect(send(s, { type: 'take_vow', vow: vowOptions(s)[0]! }).state.vow).toBeUndefined()
  })

  it('Borrowed Gold pays now and collects from ten clears', () => {
    const s = sworn('borrowed_gold')
    expect(s.gold).toBe(fresh().gold + 160)
    expect(pay(s)).toBe(Math.max(0, pay(fresh()) - 22))
    expect(vowDebt({ ...s, wavesCleared: 10 })).toBe(22)
    expect(vowDebt({ ...s, wavesCleared: 11 })).toBe(0)
    expect(vowDebt({ ...fresh(), wavesCleared: 1 })).toBe(0)
  })

  it('Forced March hurries the horde and pays more for it', () => {
    const speed = (s: RunState) => {
      s = send(s, { type: 'start_wave' }).state
      while (s.enemies.length === 0) s = send(s).state
      return s.enemies[0]!.speed
    }
    expect(speed(sworn('forced_march'))).toBe(Math.floor((speed(fresh()) * 115) / 100))
    expect(pay(sworn('forced_march'))).toBeGreaterThan(pay(fresh()))
  })

  it('The Chosen Few hit harder and stop at seven, support aside', () => {
    let s: RunState = { ...sworn('chosen_few'), gold: 100_000, availableTowers: ['arrow', 'mint'] }
    for (let i = 0; i < 7; i++) s = send(s, { type: 'place_tower', tower: 'arrow', cell: buildCandidates(s)[0]! }).state
    expect(s.towers).toHaveLength(7)
    const free = structuredClone(s)
    delete free.vow
    const open = buildCandidates(free)[0]!
    const refused = send(s, { type: 'place_tower', tower: 'arrow', cell: open })
    expect(refused.state.towers).toHaveLength(7)
    expect(refused.events).toContainEqual(expect.objectContaining({ type: 'command_rejected', reason: 'the vow allows no more towers' }))
    expect(send(s, { type: 'place_tower', tower: 'mint', cell: open }).state.towers).toHaveLength(8)
    expect(effectiveDamagePct(s, 'arrow')).toBe(115)
    expect(damageBreakdown(s, s.towers[0]!).totalPct).toBe(115)
  })

  it('The Long Watch sees farther, The Open Hand casts sooner', () => {
    expect(effectiveTowerRange(sworn('long_watch'), 'arrow', 1)).toBeGreaterThan(effectiveTowerRange(fresh(), 'arrow', 1))
    expect(effectiveAbilityCooldown(sworn('open_hand'), 'meteor')).toBe(Math.floor((effectiveAbilityCooldown(fresh(), 'meteor') * 60) / 100))
    for (const id of ['long_watch', 'open_hand'] as const) expect(effectiveDamagePct(sworn(id), 'cannon')).toBe(100 + VOWS[id].damagePct!)
  })

  it('Bare Walls trades the Spire for a wider choice of relics', () => {
    const s = sworn('bare_walls')
    expect(s.spireMaxHp).toBe(Math.floor((fresh().spireMaxHp * 60) / 100))
    expect(s.spireHp).toBe(s.spireMaxHp)
    expect(relicOfferSize(s)).toBe(relicOfferSize(fresh()) + 2)
  })
})

import { describe, expect, it } from 'vitest'
import { BOTS } from '../../harness/bots'
import { richMeta } from '../../harness/scenarios'
import { canCallEarly, earlyGold } from '../early'
import { assertInvariants } from '../invariants'
import { createMeta, createRun } from '../meta'
import { step } from '../step'
import type { RunState } from '../types'

/** Wave `wave` with one runner left on the road. */
function straggler(wave: number, over: Partial<RunState> = {}): RunState {
  let s: RunState = { ...createRun(createMeta(), 'early', 'verdant'), wave: wave - 1, wavesCleared: wave - 1, waveBudget: 60 }
  s = step(s, [{ type: 'start_wave' }]).state
  for (let i = 0; i < 2_000 && s.enemies.length === 0; i++) s = step(s, []).state
  return { ...s, pendingSpawns: [], enemies: s.enemies.slice(0, 1), ...over }
}

describe('calling a wave early', () => {
  it('starts the next wave over the stragglers and pays the clear with half as much again', () => {
    const s = straggler(3)
    const plain = step({ ...s, enemies: [] }, []).state.gold - s.gold
    const { state, events } = step(s, [{ type: 'call_wave' }])
    expect(state).toMatchObject({ phase: 'wave', wave: 4, wavesCleared: 2, wavesCalled: 1, boonOffer: null })
    expect(state.enemies[0]!.id).toBe(s.enemies[0]!.id)
    expect(state.gold - s.gold).toBe(plain + earlyGold(s))
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['wave_called', 'wave_started']))
    expect(events.some((e) => e.type === 'wave_cleared')).toBe(false)
    assertInvariants(state)
  })

  it('waits for the gate to empty, for guardians, and for clears that bring a choice', () => {
    expect(canCallEarly(straggler(3))).toBe(true)
    expect(canCallEarly({ ...straggler(3), pendingSpawns: [{ type: 'runner', tick: 9999 }] })).toBe(false)
    expect(canCallEarly({ ...straggler(3), phase: 'build' })).toBe(false)
    const boss = straggler(3)
    expect(canCallEarly({ ...boss, enemies: [{ ...boss.enemies[0]!, type: 'boss' }] })).toBe(false)
    // Relics at 5 and 10, assaults at 6 and 12, the peddler at 8, the last wave and the one before it.
    const open = Array.from({ length: 24 }, (_, i) => i + 1).filter((wave) => canCallEarly({ ...straggler(3), wave }))
    for (const wave of [1, 2, 5, 6, 8, 10, 12, 13, 15, 18, 20, 23, 24]) expect(open).not.toContain(wave)
    expect(open.length).toBeGreaterThan(8)
    const refused = step({ ...straggler(3), wave: 5 }, [{ type: 'call_wave' }])
    expect(refused.events.some((e) => e.type === 'command_rejected')).toBe(true)
    expect(refused.state.wave).toBe(5)
  })

  it('never turns the tide on something still on the sand', () => {
    const open = [3, 4, 7, 9].map((wave) => canCallEarly({ ...straggler(3), biome: 'shore', wave }))
    expect(open).toContain(false)
  })

  it('a run that always calls stays sound to the end', () => {
    let s = createRun(richMeta(20_000), 'headlong', 'frostfen')
    let calls = 0
    for (let i = 0; i < 40_000 && s.phase !== 'defeat' && !s.victoryClaimed; i++) {
      const call = canCallEarly(s)
      if (call) calls++
      s = step(s, call ? [{ type: 'call_wave' }] : BOTS.balanced(s)).state
      if (call) assertInvariants(s)
    }
    assertInvariants(s)
    expect(calls).toBeGreaterThan(2)
    expect(s.wavesCalled).toBe(calls)
  })
})

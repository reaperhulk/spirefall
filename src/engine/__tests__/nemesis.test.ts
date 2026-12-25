import { describe, expect, it } from 'vitest'
import { BOTS } from '../../harness/bots'
import { richMeta } from '../../harness/scenarios'
import { validRun } from '../../ui/validation'
import { assertInvariants } from '../invariants'
import { createMeta, createRun, settleRun } from '../meta'
import { bringNemesis, nemesisAfter, nemesisSparks } from '../nemesis'
import { previewNextWave, step } from '../step'
import type { MetaState, Nemesis, RunState } from '../types'
import { bossForWave } from '../waves'

const leak = (wave: number, enemy: 'brute' | 'splitter' | 'runner', damage: number) => ({ tick: 1, wave, enemy, damage })
const fallen = (over: Partial<RunState> = {}): RunState => ({
  ...createRun(createMeta(), 'fallen', 'verdant'), phase: 'defeat', spireHp: 0, wave: 13, wavesCleared: 12,
  leaks: [leak(12, 'brute', 9), leak(13, 'splitter', 5), leak(13, 'brute', 3), leak(13, 'runner', 8)], ...over,
})
const VESSK: Nemesis = { enemy: 'brute', trait: 'swift', name: 'Vessk', wave: 13, wins: 1 }
const haunted: MetaState = { ...createMeta(), nemesis: VESSK }

describe('the nemesis', () => {
  it('is the elite that did most in the wave that broke the Spire', () => {
    const { meta, summary } = settleRun(createMeta(), fallen())
    expect(meta.nemesis).toMatchObject({ enemy: 'splitter', wave: 13, wins: 1 })
    expect(summary.grudge).toEqual(meta.nemesis)
    expect(nemesisAfter(createMeta(), fallen({ leaks: [leak(13, 'runner', 9)] }))!.enemy).toBe('brute')
  })

  it('needs a real defeat, late enough, in a run of your own', () => {
    expect(nemesisAfter(createMeta(), fallen({ wave: 7, leaks: [leak(7, 'brute', 9)] }))).toBeUndefined()
    expect(nemesisAfter(createMeta(), fallen({ leaks: [leak(12, 'brute', 9)] })), 'gave up').toBeUndefined()
    expect(settleRun(createMeta(), fallen({ seed: 'daily-2026-12-25' })).meta.nemesis).toBeUndefined()
    expect(createRun(haunted, 'daily-2026-12-25').nemesis).toBeUndefined()
    expect(createRun(haunted, 'stand-flood').nemesis).toBeUndefined()
    expect('nemesis' in createRun(createMeta(), 'plain')).toBe(false)
  })

  it('comes back a little before the wave it won, never beside a guardian', () => {
    for (let i = 0; i < 60; i++) for (const wave of [8, 13, 19, 40]) {
      const at = createRun({ ...haunted, nemesis: { ...VESSK, wave } }, `seat-${i}`, 'verdant').nemesis!.wave
      expect(bossForWave(at)).toBeNull()
      expect(at).toBeGreaterThanOrEqual(7)
      expect(at).toBeLessThanOrEqual(22)
    }
    const late = { ...createRun(createMeta(), 'late', 'verdant'), startWave: 11 }
    expect(bringNemesis(late, haunted).nemesis!.wave).toBeGreaterThan(12)
  })

  it('is named in the scouting report, walks as a champion, and pays when it falls', () => {
    const run = createRun(haunted, 'return', 'verdant')
    const at = run.nemesis!.wave
    let s: RunState = { ...run, wave: at - 1, wavesCleared: at - 1, waveBudget: 40 }
    expect(previewNextWave(s)!.champion).toMatchObject({ name: 'Vessk', enemy: 'brute', nemesis: true })
    s = step(s, [{ type: 'start_wave' }]).state
    for (let i = 0; i < 5_000 && !s.nemesis!.id; i++) s = step(s, []).state
    const it = s.enemies.find((e) => e.id === s.nemesis!.id)!
    expect(it.champion).toBe('swift')
    expect(validRun(JSON.parse(JSON.stringify(s)))).toBe(true)
    it.hp = 0
    const { state, events } = step(s, [])
    expect(state.nemesis!.slain).toBe(true)
    expect(events).toContainEqual(expect.objectContaining({ type: 'champion_felled', avenged: 'Vessk' }))
    const { meta, summary } = settleRun(haunted, { ...state, phase: 'defeat', spireHp: 0, leaks: [] })
    expect(meta.nemesis).toBeUndefined()
    expect(summary.avenged).toEqual({ name: 'Vessk', sparks: nemesisSparks(state.nemesis!) })
  })

  it('keeps its name and counts its wins until then', () => {
    const again = nemesisAfter(haunted, fallen({ nemesis: { ...VESSK, wave: 12 }, wave: 15, leaks: [leak(15, 'splitter', 9)] }))
    expect(again).toEqual({ ...VESSK, wave: 15, wins: 2 })
    expect(nemesisAfter(haunted, fallen({ phase: 'victory' }))).toEqual(VESSK)
  })

  it('a haunted run stays sound to the end', () => {
    let s = createRun({ ...richMeta(15_000), nemesis: VESSK }, 'haunted', 'frostfen')
    for (let i = 0; i < 40_000 && s.phase !== 'defeat' && !s.victoryClaimed; i++) s = step(s, BOTS.balanced(s)).state
    assertInvariants(s)
    expect(s.nemesis!.id).toBeGreaterThan(0)
  })
})

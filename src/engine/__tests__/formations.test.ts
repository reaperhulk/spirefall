import { describe, expect, it } from 'vitest'
import { ENEMIES } from '../../data/content'
import { FORMATION_FIRST_WAVE, FORMATION_GOLD_PCT, FORMATIONS, formationDue, formUp, LULL_TICKS, type FormationId } from '../formations'
import { createMeta, createRun } from '../meta'
import { previewNextWave, step } from '../step'
import type { EnemyType, PendingSpawn } from '../types'

const line = (...types: EnemyType[]): PendingSpawn[] => types.map((type, i) => ({ type, tick: 15 + i * 10 }))
const mixed = line('runner', 'brute', 'flier', 'healer', 'runner', 'brute', 'flier', 'flier', 'shieldbearer', 'runner', 'flier', 'brute')
const marching = (id: FormationId): EnemyType[] => formUp(mixed, id).map((p) => p.type)
const last = <T,>(list: T[]): T => list[list.length - 1]!

describe('formations', () => {
  it('nobody is added or lost, and nobody hurries', () => {
    for (const id of Object.keys(FORMATIONS) as FormationId[]) {
      const formed = formUp(mixed, id)
      expect(formed.map((p) => p.type).sort()).toEqual(mixed.map((p) => p.type).sort())
      expect(formed.every((p, i) => p.tick >= mixed[i]!.tick && p.tick >= (formed[i - 1]?.tick ?? 0))).toBe(true)
    }
  })

  it('each marches as its description says', () => {
    const tides = formUp(mixed, 'two_tides')
    expect(tides[6]!.tick - tides[5]!.tick).toBe(LULL_TICKS + 10)
    expect(marching('shield_wall').slice(0, 2).sort()).toEqual(['brute', 'healer'])
    expect(marching('rearguard').slice(-2).sort()).toEqual(['brute', 'healer'])
    const sky = marching('skyfall').map((t, i) => (t === 'flier' ? i : -1)).filter((i) => i >= 0)
    expect(last(sky) - sky[0]!).toBe(3)
    expect(sky[0]).toBeGreaterThan(2)
    const escort = marching('escort')
    const mender = escort.indexOf('healer')
    expect([escort[mender - 1], escort[mender + 1]].every((t) => ENEMIES[t!].elite)).toBe(true)
  })

  it('leaves the early waves, guardians, affixes and older runs alone', () => {
    const s = createRun(createMeta(), 'formations')
    const waves = Array.from({ length: 40 }, (_, i) => i + 1)
    const due = waves.filter((w) => formationDue(s, w, null, mixed) !== null)
    expect(due.length).toBeGreaterThan(10)
    expect(due.every((w) => w >= FORMATION_FIRST_WAVE && ![6, 12, 18, 24].includes(w))).toBe(true)
    expect(waves.every((w) => formationDue(s, w, 'armored', mixed) === null)).toBe(true)
    s.rulesVersion = 14
    expect(waves.every((w) => formationDue(s, w, null, mixed) === null)).toBe(true)
  })

  it('the scouting report names the formation that marches', () => {
    let s = createRun(createMeta(), 'form-0')
    for (let n = 0; n < 60; n++) {
      s = createRun(createMeta(), `form-${n}`)
      s.wave = 9
      s.waveBudget = 400
      if (previewNextWave(s)!.formation) break
    }
    const seen = previewNextWave(s)!.formation
    expect(seen).not.toBeNull()
    const started = step(s, [{ type: 'start_wave' }]).events.find((e) => e.type === 'wave_started')
    expect(started).toMatchObject({ formation: seen })
  })

  it('breaking one pays more, once', () => {
    const paid = (formation?: FormationId): number => {
      const s = createRun(createMeta(), 'pay')
      Object.assign(s, { wave: 9, phase: 'wave', pendingSpawns: [], enemies: [], ...(formation ? { formation } : {}) })
      const { state, events } = step(s, [])
      expect(state.formation).toBeUndefined()
      expect(state.formationsBroken).toBe(formation ? 1 : undefined)
      const cleared = events.find((e) => e.type === 'wave_cleared')
      return cleared?.type === 'wave_cleared' ? cleared.goldAwarded : 0
    }
    expect(paid('escort')).toBe(Math.floor((paid() * (100 + FORMATION_GOLD_PCT)) / 100))
  })
})

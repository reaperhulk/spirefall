import { describe, expect, it } from 'vitest'
import { hpGrowthPct, VICTORY_WAVE } from '../../data/content'
import { createMeta, createRun } from '../meta'
import { previewNextWave, step } from '../step'
import type { RunState } from '../types'

const at = (wave: number, rulesVersion?: number): RunState => {
  const s = createRun(createMeta(), 'endless')
  return { ...s, wave, waveBudget: 4000, hpScalePct: 4000, ...(rulesVersion ? { rulesVersion } : {}) }
}
const send = (s: RunState) => step(s, [{ type: 'start_wave' }]).state

describe('the endless', () => {
  it('eases both ramps past the victory wave, and only there', () => {
    expect(send(at(VICTORY_WAVE))).toMatchObject({ waveBudget: 4160, hpScalePct: 4280 })
    expect(send(at(VICTORY_WAVE - 1))).toMatchObject({ waveBudget: 4720, hpScalePct: 4680 })
    expect(hpGrowthPct(VICTORY_WAVE, true)).toBe(hpGrowthPct(VICTORY_WAVE))
  })

  it('leaves runs begun under earlier rules on the old curve', () => {
    expect(send(at(VICTORY_WAVE, 13))).toMatchObject({ waveBudget: 4720, hpScalePct: 4680 })
  })

  it('scouts the wave it will field', () => {
    const s = at(VICTORY_WAVE + 3)
    const preview = previewNextWave(s)!
    expect(send(s).pendingSpawns.length + send(s).enemies.length).toBe(preview.total)
  })
})

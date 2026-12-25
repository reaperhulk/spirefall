import { expect, it } from 'vitest'
import { createMeta, createRun } from '../../engine/meta'
import { killSound, shotSound } from '../audio'
import { AudioCues } from '../audioCues'

it('a specialized tower fires with its own voice, and the rest keep their type\'s', () => {
  expect(shotSound('cannon')).toBe('shot_cannon')
  expect(shotSound('cannon', 'mortar')).toBe('shot_mortar')
  expect(shotSound('cannon', 'breaker')).toBe('shot_breaker')
  expect(shotSound('arrow', 'volley')).toBe('shot_arrow')
  expect(shotSound('mint')).toBeUndefined()
})

it('a boss does not die with the sound of a runner', () => {
  expect(killSound('runner')).toBe('kill_light')
  expect(killSound('shieldbearer')).toBe('kill_shell')
  expect(killSound('brute')).toBe('kill')
  for (const boss of ['boss', 'boss4', 'boss_final'] as const) expect(killSound(boss)).toBe('boss_fall')
})

it('the failing Spire is heard once per crossing, and only in battle', () => {
  const cues = new AudioCues()
  const state = createRun(createMeta(), 'low')
  state.executeCd = 1
  state.spireHp = 1
  expect(cues.observe(state, 1)).toEqual([])
  state.phase = 'wave'
  expect(cues.observe(state, 1)).toEqual(['spire_low'])
  expect(cues.observe(state, 1)).toEqual([])
  state.spireHp = state.spireMaxHp
  expect(cues.observe(state, 1)).toEqual([])
  state.spireHp = 1
  expect(cues.observe(state, 1)).toEqual(['spire_low'])
})

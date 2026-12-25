import { afterEach, expect, it, vi } from 'vitest'
import { VICTORY_WAVE } from '../../data/content'
import { createMeta, createRun } from '../../engine/meta'
import { lastWaveNext, onLastWave } from '../lastWave'
import { FORMATIONS, type FormationId } from '../../engine/formations'
import { drumGain, waveCall } from '../score'
import { GameSession } from '../session'
import { settings } from '../settings'

// The stain a death leaves is painted on a canvas, which this test has none of.
vi.mock('../render', async (original) => ({ ...(await original<object>()), stampDecal: () => {} }))

afterEach(() => { settings.reducedMotion = false; vi.restoreAllMocks() })

it('the last wave is the one that decides the run, and endless has none', () => {
  const s = createRun(createMeta(), 'last')
  s.wave = VICTORY_WAVE - 1
  expect(lastWaveNext(s)).toBe(true)
  expect(onLastWave(s)).toBe(false)
  s.wave = VICTORY_WAVE
  s.phase = 'wave'
  expect(onLastWave(s)).toBe(true)
  s.victoryClaimed = true
  expect(onLastWave(s)).toBe(false)
})

it('the drums come in as the run goes on, and never before a wave', () => {
  const bar = (wave: number): number => [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => drumGain(wave, i) > 0).length
  expect([0, 1, 9, 17, 24].map(bar)).toEqual([0, 0, 2, 4, 4])
})

it('every formation has a call of its own', () => {
  const calls = [undefined, ...(Object.keys(FORMATIONS) as FormationId[])].map((f) => waveCall(f).join())
  expect(new Set(calls).size).toBe(calls.length)
})

function bossFalls(): number {
  const now = vi.spyOn(performance, 'now').mockReturnValue(10_000)
  const session = new GameSession(createRun(createMeta(), 'boss-falls'))
  session.dispatch({ type: 'start_wave' })
  while (session.state.enemies.length === 0) session.advance(1000 / 30)
  // Burning, at its last point of health.
  session.state.enemies = [{ ...session.state.enemies[0]!, type: 'boss', hp: 1, maxHp: 100, shield: 0, burnTicks: 60, burnPerTick: 9000 }]
  session.state.pendingSpawns = []
  for (let i = 0; i < 60 && session.state.enemies.length > 0; i++) session.advance(1000 / 30)
  expect(session.state.enemies).toHaveLength(0)
  const from = session.state.tick
  for (let i = 0; i < 12; i++) session.advance(1000 / 30)
  const slowed = session.state.tick - from
  now.mockReturnValue(20_000)
  const resumed = session.state.tick
  for (let i = 0; i < 12; i++) session.advance(1000 / 30)
  expect(session.state.tick - resumed).toBeGreaterThanOrEqual(11)
  return slowed
}

it('a boss falls slowly, unless motion is reduced', () => {
  expect(bossFalls()).toBeLessThanOrEqual(4)
  settings.reducedMotion = true
  expect(bossFalls()).toBeGreaterThanOrEqual(11)
})

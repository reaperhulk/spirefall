import { expect, it } from 'vitest'
import { ENEMIES } from '../../data/content'
import { goldbackDue } from '../campaign'
import { cellCenter } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { previewNextWave, step } from '../step'
import type { GameEvent, RunState } from '../types'
import { bossForWave } from '../waves'

// Rules 9: a Goldback sometimes runs with the wave. Chase it or let it go.

function atWave(seed: string, wave: number, rules = 9): RunState {
  const s = createRun(createMeta(), seed, 'verdant')
  s.rulesVersion = rules
  s.wave = wave - 1
  s.waveBudget = 400
  return s
}

const luckySeed = (wave: number): string => {
  for (let i = 0; ; i++) if (goldbackDue(atWave(`g${i}`, wave), wave)) return `g${i}`
}

it('runs with about one wave in four, never early and never beside a guardian', () => {
  let due = 0
  for (let seed = 0; seed < 60; seed++) {
    for (let wave = 1; wave <= 24; wave++) {
      if (!goldbackDue(atWave(`s${seed}`, wave), wave)) continue
      due += 1
      expect(wave).toBeGreaterThanOrEqual(4)
      expect(bossForWave(wave)).toBeNull()
    }
  }
  const share = due / (60 * 17) // waves 4–24 without the four guardians
  expect(share).toBeGreaterThan(0.18)
  expect(share).toBeLessThan(0.32)
})

it('is scouted before the wave, and changes nothing else about it', () => {
  const seed = luckySeed(9)
  const preview = previewNextWave(atWave(seed, 9))!
  expect(preview.counts.goldback).toBe(1)
  const run = (rules: number) => step(atWave(seed, 9, rules), [{ type: 'start_wave' }]).state
  const [before, after] = [run(8), run(9)]
  expect(before.pendingSpawns.some((p) => p.type === 'goldback')).toBe(false)
  expect(after.pendingSpawns.filter((p) => p.type !== 'goldback')).toEqual(before.pendingSpawns)
  expect(after.rng).toEqual(before.rng)
})

function released(): RunState {
  const s = atWave(luckySeed(9), 9)
  s.wave = 9
  s.phase = 'wave'
  s.pendingSpawns = [{ type: 'goldback', tick: s.tick + 1 }, { type: 'runner', tick: 1_000_000 }]
  return s
}

it('costs nothing when it escapes: no health, no streak', () => {
  let s = released()
  const events: GameEvent[] = []
  const hp = s.spireHp
  for (let i = 0; i < 3000 && !events.some((e) => e.type === 'treasure_escaped'); i++) {
    s.combo = 7
    s.comboTicks = 50
    const next = step(s, [])
    s = next.state
    events.push(...next.events)
  }
  expect(events.some((e) => e.type === 'treasure_escaped')).toBe(true)
  expect(events.some((e) => e.type === 'enemy_reached_spire')).toBe(false)
  expect(s.enemies).toHaveLength(0)
  expect(s.spireHp).toBe(hp)
  expect(s.combo).toBe(7)
})

it('pays more the deeper it is met', () => {
  let s = released()
  for (let i = 0; i < 5 && s.enemies.length === 0; i++) s = step(s, []).state
  const beetle = s.enemies[0]!
  expect(beetle.bounty).toBe(ENEMIES.goldback.bounty * 9)
  beetle.pos = cellCenter(getRunMap(s).spawn)
  beetle.hp = 0
  const { events } = step(s, [])
  const fell = events.find((e) => e.type === 'enemy_killed')
  expect(fell && fell.type === 'enemy_killed' && fell.bounty).toBeGreaterThanOrEqual(beetle.bounty)
})

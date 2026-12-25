import { describe, expect, it } from 'vitest'
import { ENEMIES } from '../../data/content'
import { goldbackDue } from '../campaign'
import { CHAMPION_BOUNTY, CHAMPION_FIRST_WAVE, CHAMPION_HP_PCT, championDue, crownChampion, MARSHAL_RADIUS, MARSHAL_SPEED_PCT, TWICE_BORN_PCT } from '../champions'
import { validRun } from '../../ui/validation'
import { createMeta, createRun } from '../meta'
import { previewNextWave, step } from '../step'
import type { ChampionTrait, Enemy, RunState } from '../types'
import { bossForWave } from '../waves'

// Rules 10: one elite in the wave is somebody.

function before(seed: string, wave: number, rules = 10): RunState {
  const s = createRun(createMeta(), seed, 'verdant')
  s.rulesVersion = rules
  s.wave = wave - 1
  s.waveBudget = 700
  return s
}

const rulesFor = (trait?: ChampionTrait): number => (trait === 'marshal' || trait === 'twice_born' ? 21 : 10)
const seedWith = (wave: number, trait?: ChampionTrait): string => {
  for (let i = 0; i < 5000; i++) {
    const due = championDue(before(`c${i}`, wave, rulesFor(trait)), wave)
    if (due && (!trait || due.trait === trait)) return `c${i}`
  }
  throw new Error('no such seed')
}

function arrive(trait?: ChampionTrait): { s: RunState; champion: Enemy } {
  let s = step(before(seedWith(14, trait), 14, rulesFor(trait)), [{ type: 'start_wave' }]).state
  s.spireHp = s.spireMaxHp = 1_000_000
  for (let i = 0; i < 3000; i++) {
    s = step(s, []).state
    const champion = s.enemies.find((e) => e.champion)
    if (champion) return { s, champion }
  }
  throw new Error('nobody came')
}

it('walks with some waves, never early, beside a guardian or beside a Goldback', () => {
  let due = 0
  for (let seed = 0; seed < 60; seed++) {
    for (let wave = 1; wave <= 30; wave++) {
      const s = before(`s${seed}`, wave)
      if (!championDue(s, wave)) continue
      due += 1
      expect(wave).toBeGreaterThanOrEqual(CHAMPION_FIRST_WAVE)
      expect(bossForWave(wave)).toBeNull()
      expect(goldbackDue(s, wave)).toBe(false)
    }
  }
  expect(due / 60).toBeGreaterThan(2)
  expect(due / 60).toBeLessThan(5)
})

it('is scouted by name, and leaves the rest of the wave alone', () => {
  const seed = seedWith(14)
  const preview = previewNextWave(before(seed, 14))!
  expect(preview.champion?.name).toBeTruthy()
  const field = (rules: number) => step(before(seed, 14, rules), [{ type: 'start_wave' }]).state
  const [old, now] = [field(9), field(10)]
  expect(now.rng).toEqual(old.rng)
  expect(now.pendingSpawns.map(({ type, tick }) => ({ type, tick }))).toEqual(old.pendingSpawns)
  expect(now.pendingSpawns.filter((p) => p.champion)).toHaveLength(1)
  expect(old.pendingSpawns.some((p) => p.champion)).toBe(false)
  // The scouted health is the health that marches.
  let s = now
  let hp = 0
  const met = new Set<number>()
  while (s.pendingSpawns.length > 0) {
    s = step(s, []).state
    s.spireHp = s.spireMaxHp
    for (const e of s.enemies) if (!met.has(e.id) && e.type !== 'splitling') { met.add(e.id); hp += e.maxHp }
  }
  expect(hp).toBe(preview.totalHp)
})

it('never crowns a flier, and copes with a wave that has no elite', () => {
  expect(crownChampion([{ type: 'runner', tick: 1 }, { type: 'flier', tick: 2 }], 'swift').some((p) => p.champion)).toBe(false)
})

describe('a champion', () => {
  it('has three times the health, a trait, and a purse', () => {
    const traits = ['swift', 'ironhide', 'warded', 'undying', 'marshal', 'twice_born'] as const
    for (const trait of traits) {
      const { s, champion } = arrive(trait)
      const kin = s.enemies.find((e) => e.type === champion.type && !e.champion)
      expect(champion.bounty).toBe(ENEMIES[champion.type].bounty * CHAMPION_BOUNTY)
      if (!kin) continue
      expect(champion.maxHp).toBe((kin.maxHp * CHAMPION_HP_PCT) / 100)
      if (trait === 'swift') expect(champion.speed).toBeGreaterThan(kin.speed)
      if (trait === 'ironhide') expect(champion.armor).toBeGreaterThan(kin.armor)
      if (trait === 'warded') expect(champion.shield).toBeGreaterThan(kin.shield)
    }
  })

  it('mends itself only when Undying', () => {
    for (const trait of ['undying', 'swift'] as const) {
      const run = arrive(trait)
      run.champion.hp = 100
      let s = run.s
      for (let i = 0; i < 31; i++) s = step(s, []).state
      const now = s.enemies.find((e) => e.id === run.champion.id)!
      if (trait === 'undying') expect(now.hp).toBeGreaterThan(100)
      else expect(now.hp).toBeLessThanOrEqual(100)
    }
  })

  it('gets up once when Twice-Born, and pays only when it stays down', () => {
    const { s, champion } = arrive('twice_born')
    champion.hp = 0
    let { state, events } = step(s, [])
    const up = state.enemies.find((e) => e.id === champion.id)!
    expect(up.hp).toBe(Math.floor((champion.maxHp * TWICE_BORN_PCT) / 100))
    expect(events.some((e) => e.type === 'champion_felled')).toBe(false)
    expect(validRun(JSON.parse(JSON.stringify(state)))).toBe(true)
    up.hp = 0
    ;({ state, events } = step(state, []))
    expect(state.enemies.some((e) => e.id === champion.id)).toBe(false)
    expect(events.some((e) => e.type === 'champion_felled')).toBe(true)
  })

  it('hurries its company when a Marshal, and nobody out of earshot', () => {
    const { s, champion } = arrive('marshal')
    const pace = (trait: ChampionTrait, away: number): number => {
      const mate: Enemy = { ...champion, id: 9_999, type: 'runner', speed: 100, pos: { x: champion.pos.x, y: champion.pos.y } }
      delete mate.champion
      const lead: Enemy = { ...champion, champion: trait, pos: { x: champion.pos.x + away, y: champion.pos.y } }
      const run: RunState = { ...s, enemies: [lead, mate], pendingSpawns: [] }
      const now = step(run, []).state.enemies.find((e) => e.id === 9_999)!
      return Math.abs(now.pos.x - mate.pos.x) + Math.abs(now.pos.y - mate.pos.y)
    }
    expect(pace('swift', 0)).toBe(100)
    expect(pace('marshal', 0)).toBe(MARSHAL_SPEED_PCT)
    expect(pace('marshal', MARSHAL_RADIUS + 500)).toBe(100)
  })

  it('has only the first four traits in a run begun before rules 21', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 400; i++) { const due = championDue(before(`t${i}`, 14, 20), 14); if (due) seen.add(due.trait) }
    expect([...seen].sort()).toEqual(['ironhide', 'swift', 'undying', 'warded'])
  })

  it('gives everything back when it falls', () => {
    const { s, champion } = arrive('swift')
    for (const id of Object.keys(s.abilities)) s.abilities[id] = 400
    s.commandCharges = 0
    s.executeCd = 200
    champion.hp = 0
    const { state, events } = step(s, [])
    expect(events.some((e) => e.type === 'champion_felled')).toBe(true)
    expect(Object.values(state.abilities).every((cd) => cd === 0)).toBe(true)
    expect(state.executeCd).toBe(0)
    expect(state.commandCharges).toBeGreaterThan(0)
  })
})

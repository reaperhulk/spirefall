import { describe, expect, it } from 'vitest'
import { BOTS } from '../../harness/bots'
import { validRun } from '../../ui/validation'
import { championDue } from '../champions'
import { DECREE_IDS, decreeFor, layDown } from '../decrees'
import { assertInvariants } from '../invariants'
import { createMeta, createRun } from '../meta'
import { peddlerDue } from '../peddler'
import { previewNextWave, step } from '../step'
import type { DecreeId, RunState } from '../types'

const plain = (seed = 'decree') => createRun(createMeta(), seed, 'verdant')
const under = (id: DecreeId, seed?: string) => layDown(plain(seed), id)
const facing = (s: RunState, wave: number): RunState => ({ ...s, wave: wave - 1, waveBudget: 60 + wave * 12 })

describe('daily decrees', () => {
  it('gives every daily one and nothing else, and never the same two days running', () => {
    expect(createRun(createMeta(), 'daily-2026-12-25').decree).toBe(decreeFor('daily-2026-12-25'))
    expect('decree' in plain()).toBe(false)
    expect(decreeFor('daily-test')).toBeNull()
    const days = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10))
    const decrees = days.map((d) => decreeFor(`daily-${d}`))
    decrees.slice(1).forEach((d, i) => expect(d, days[i + 1]).not.toBe(decrees[i]))
    expect(new Set(decrees).size).toBe(DECREE_IDS.length)
  })

  it('settles gold, health and relics before the first wave', () => {
    expect(under('windfall').gold).toBe(plain().gold + 900)
    expect(under('paper_walls').spireMaxHp).toBe(6)
    const relics = under('reliquary').relics
    expect(new Set(relics).size).toBe(3)
    expect(under('reliquary').relics).toEqual(relics)
  })

  it('fields half as many giants with twice the health', () => {
    const total = (s: RunState, of: 'total' | 'totalHp') => Array.from({ length: 18 }, (_, i) => previewNextWave(facing(s, i + 4))![of]).reduce((x, y) => x + y, 0)
    const [before, after] = [plain(), under('giants')]
    expect(total(after, 'total') / total(before, 'total')).toBeCloseTo(0.5, 1)
    expect(total(after, 'totalHp') / total(before, 'totalHp')).toBeCloseTo(1, 0)
    expect(previewNextWave(facing(under('giants'), 6))!.boss).toBe(true)
  })

  it('calls out champions, parades and peddlers when their day comes', () => {
    const named = (s: RunState) => Array.from({ length: 20 }, (_, i) => championDue(s, i + 1)).filter(Boolean).length
    expect(named(under('roll_call'))).toBeGreaterThan(named(plain()))
    const parades = (id: DecreeId | null) => Array.from({ length: 20 }, (_, i) => previewNextWave(facing(id ? under(id, `p${i}`) : plain(`p${i}`), 14))!.formation).filter(Boolean).length
    expect(parades('on_parade')).toBeGreaterThan(parades(null) + 3)
    const market = under('market_day')
    expect([2, 3, 4, 9].map((wave) => peddlerDue({ ...market, wave }))).toEqual([false, true, true, true])
  })

  it.each(DECREE_IDS)('plays soundly under %s and survives a save', (id) => {
    let s = under(id, 'sound')
    for (let i = 0; i < 12_000 && s.phase !== 'defeat'; i++) s = step(s, BOTS.balanced(s)).state
    assertInvariants(s)
    expect(s.wavesCleared).toBeGreaterThan(2)
    const saved = JSON.parse(JSON.stringify(s)) as RunState
    expect(validRun(saved)).toBe(true)
    expect(step(saved, []).state).toEqual(step(s, []).state)
  })
})

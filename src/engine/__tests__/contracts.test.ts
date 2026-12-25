import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS } from '../../data/achievements'
import { CONTRACTS } from '../../data/contracts'
import { CONTRACT_SLOTS, contractDef, contractProgress, standingContracts, swapContract } from '../contracts'
import { createMeta, createRun, settleRun } from '../meta'
import { step } from '../step'
import type { MetaState, RunState } from '../types'

const account = (over: Partial<MetaState> = {}): MetaState => ({ ...createMeta(), runs: 5, bestWave: 12, totalSparks: 900, ...over })
const ended = (meta: MetaState, over: Partial<RunState> = {}, seed = 'contract'): RunState => ({ ...createRun(meta, seed), phase: 'defeat', ...over })

describe('contracts', () => {
  it('stay off the board until the first run is over', () => {
    expect(standingContracts(createMeta())).toEqual([])
    const { meta } = settleRun(createMeta(), ended(createMeta(), { wavesCleared: 3, kills: 20 }))
    expect(meta.contracts).toHaveLength(CONTRACT_SLOTS)
  })

  it('draw distinct goals this account can meet, the same ones on every read', () => {
    for (let runs = 1; runs < 60; runs++) {
      const meta = account({ runs, bestWave: runs % 25 })
      const board = standingContracts(meta)
      expect(board).toEqual(standingContracts(JSON.parse(JSON.stringify(meta))))
      expect(new Set(board.map((c) => c.id)).size).toBe(CONTRACT_SLOTS)
      for (const c of board) {
        expect(contractDef(c.id)!.available(meta), c.id).toBe(true)
        expect(c.target).toBeGreaterThan(0)
        expect(c.sparks).toBeGreaterThan(0)
      }
    }
  })

  it('no goal starts a run already met', () => {
    const meta = account({ bestWave: 24 })
    const run = createRun(meta, 'fresh')
    for (const def of CONTRACTS) {
      expect(contractProgress({ id: def.id, target: def.target(meta), sparks: 1 }, run).met, def.id).toBe(false)
    }
  })

  it('pay once, leave the board, and hold the unmet ones exactly', () => {
    const board = [
      { id: 'streak', target: 60, sparks: 70 },
      { id: 'hunt_brute', target: 10, sparks: 64 },
      { id: 'shrine', target: 1, sparks: 72 },
    ]
    const meta = account({ contracts: board, contractSwapped: true })
    const plain = settleRun({ ...meta, contracts: [] }, ended(meta, { bestCombo: 61 }))
    const { meta: after, summary } = settleRun(meta, ended(meta, { bestCombo: 61 }))
    expect(summary.contracts).toEqual([board[0]])
    expect(summary.sparks).toBe(plain.summary.sparks + 70)
    expect(after.contracts!.slice(0, 2)).toEqual(board.slice(1))
    expect(after.contracts!.map((c) => c.id)).not.toContain('streak')
    expect(after.contractSwapped).toBe(false)
  })

  it('a daily pays none and leaves the board standing', () => {
    const board = [{ id: 'streak', target: 60, sparks: 70 }]
    const meta = account({ contracts: board })
    const { summary, meta: after } = settleRun(meta, ended(meta, { bestCombo: 200 }, 'daily-2026-01-01'))
    expect(summary.contracts).toEqual([])
    expect(after.contracts![0]).toEqual(board[0])
  })

  it('clean gate counts only the waves before the first leak', () => {
    const run = ended(account(), { wavesCleared: 9, leaks: [{ tick: 1, wave: 5, enemy: 'runner', damage: 1 }] })
    expect(contractProgress({ id: 'clean_gate', target: 8, sparks: 1 }, run)).toEqual({ now: 4, met: false })
    expect(contractProgress({ id: 'clean_gate', target: 8, sparks: 1 }, { ...run, leaks: [] }).met).toBe(true)
  })

  it('one swap between runs, in place, never back to the same goal', () => {
    const meta = account()
    const board = standingContracts(meta)
    const swapped = swapContract(meta, board[1]!.id)
    expect(swapped.ok).toBe(true)
    const next = standingContracts(swapped.meta)
    expect([next[0], next[2]]).toEqual([board[0], board[2]])
    expect(board.map((c) => c.id)).not.toContain(next[1]!.id)
    expect(swapContract(swapped.meta, next[0]!.id).ok).toBe(false)
  })
})

describe('goals the run itself has to remember', () => {
  // An assault leaves the run the moment it is outlasted, so the record of it
  // is what a contract or an achievement can read afterwards.
  it('an assault outlasted meets its contract, and still does waves later', () => {
    const meta = account()
    let s = createRun(meta, 'remember')
    Object.assign(s, { wave: 9, wavesCleared: 8, phase: 'wave', pendingSpawns: [], enemies: [], assault: { id: 'second_front', fromWave: 6, untilWave: 9 } })
    const contract = { id: 'assault', target: 1, sparks: 1 }
    expect(contractProgress(contract, s).met).toBe(false)
    s = step(s, []).state
    expect(s.assault).toBeNull()
    expect(contractProgress(contract, s).met).toBe(true)
    expect(ACHIEVEMENTS.find((a) => a.id === 'both_ways')!.earned(s, meta)).toBe(true)
  })

  it('ask for the newer things only of accounts that can meet them', () => {
    const open = (meta: MetaState): string[] => CONTRACTS.filter((c) => c.available(meta)).map((c) => c.id)
    expect(open(account())).not.toContain('score')
    expect(open(account())).not.toContain('third_path')
    const nemesis = { enemy: 'brute', trait: 'swift', name: 'Vessk', wave: 12, wins: 1 } as const
    expect(open(account({ nemesis, towerWaves: { arrow: 60 } }))).toEqual(expect.arrayContaining(['score', 'third_path', 'rush', 'customer', 'vow', 'bond']))
  })

  it('count what the run actually did', () => {
    const now = (id: string, over: Partial<RunState>): number => contractDef(id)!.progress(ended(account(), over))
    expect(now('rush', { wavesCalled: 3 })).toBe(3)
    expect(now('customer', { waresBought: 2 })).toBe(2)
    expect(now('vow', { wavesCleared: 9 })).toBe(0)
    expect(now('vow', { wavesCleared: 9, vow: 'long_watch' })).toBe(9)
    const nemesis = { enemy: 'brute', trait: 'swift', name: 'Vessk', wave: 12, wins: 1 } as const
    expect(now('score', { nemesis })).toBe(0)
    expect(now('score', { nemesis: { ...nemesis, slain: true } })).toBe(1)
  })
})

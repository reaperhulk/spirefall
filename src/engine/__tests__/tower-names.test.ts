import { describe, expect, it } from 'vitest'
import { TOWERS } from '../../data/content'
import { towerName } from '../../data/towerNames'
import { createMeta, createRun, settleRun } from '../meta'
import type { RunState, Tower, TowerType } from '../types'

const tower = (id: number, type: TowerType, kills: number, earned = 0): Tower => ({
  id, type, tier: 1, spec: null, enhance: 0, cell: { cx: id % 24, cy: 0 }, cooldown: 0, targeting: 'first', kills, damageDealt: 0, shots: 0, earned,
})

describe('towers that earn a name', () => {
  it('get it at the third star, keep it, and never share it on one field', () => {
    for (const type of Object.keys(TOWERS) as TowerType[]) {
      expect(towerName('s', tower(1, type, 149, 1799))).toBeNull()
      const names = Array.from({ length: 64 }, (_, id) => towerName('s', tower(id, type, 150, 1800)))
      if (type === 'beacon') expect(names.every((n) => n === null)).toBe(true)
      else expect(new Set(names).size, type).toBe(64)
      expect(towerName('s', tower(3, type, 900, 9000))).toBe(names[3])
    }
  })

  it('the finest goes in the summary, and the account keeps the best of every run', () => {
    const meta = createMeta()
    const end = (seed: string, towers: Tower[]): RunState => ({ ...createRun(meta, seed), phase: 'defeat', towers })
    expect(settleRun(meta, end('a', [tower(1, 'arrow', 149)])).summary.finest).toBeUndefined()
    const first = settleRun(meta, end('a', [tower(1, 'arrow', 200), tower(2, 'cannon', 320), tower(3, 'mint', 0, 5000)]))
    expect(first.summary.finest).toMatchObject({ type: 'cannon', kills: 320 })
    expect(first.meta.finestTower).toEqual(first.summary.finest)
    const second = settleRun(first.meta, end('b', [tower(1, 'arrow', 180)]))
    expect(second.summary.finest).toMatchObject({ type: 'arrow', kills: 180 })
    expect(second.meta.finestTower).toEqual(first.meta.finestTower)
  })
})

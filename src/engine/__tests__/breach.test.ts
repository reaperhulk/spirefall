import { describe, expect, it } from 'vitest'
import { BIOME_IDS } from '../../data/biomes'
import { assertInvariants } from '../invariants'
import { BREACH_EVERY } from '../breach'
import { blockedGrid, canPlaceTower, cellIndex, cellOf, distanceField, sameCell } from '../grid'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { step } from '../step'
import type { CellPos, RunState, Tower } from '../types'

const offered = (seed: string, biome: (typeof BIOME_IDS)[number]): RunState => {
  const s = createRun(createMeta(), seed, biome)
  return { ...s, wave: 6, wavesCleared: 6, waveBudget: 300, hpScalePct: 200, assaultOffer: true }
}
const accept = (s: RunState) => step(s, [{ type: 'choose_assault', assault: 'second_front' }]).state
const post = (id: number, cell: CellPos): Tower => ({
  id, type: 'mint', tier: 1, spec: null, enhance: 0, cell, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0,
})

describe('Second Front', () => {
  it('opens on every battlefield, far from the gate and the Spire, with a road on either tide', () => {
    for (const biome of BIOME_IDS) {
      for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
        const s = accept(offered(seed, biome))
        const map = getRunMap(s)
        const gate = s.assault!.breach!
        expect(gate, `${biome} ${seed}`).toBeDefined()
        for (const end of [map.spawn, map.spire]) expect(Math.abs(gate.cx - end.cx) + Math.abs(gate.cy - end.cy)).toBeGreaterThanOrEqual(9)
        for (const m of [map, ...(map.otherTide ? [map.otherTide] : [])]) {
          expect(distanceField(m, blockedGrid(m, []))[cellIndex(m, gate)]).toBeGreaterThan(0)
        }
        expect(accept(offered(seed, biome)).assault).toEqual(s.assault)
        assertInvariants(s)
      }
    }
  })

  it('sends one walker in five that way, for three waves', () => {
    let s = accept(offered('split', 'verdant'))
    const map = getRunMap(s)
    const gate = s.assault!.breach!
    s.spireHp = s.spireMaxHp = 100_000
    let here = 0
    let there = 0
    for (const wave of [7, 8, 9]) {
      s = step(s, [{ type: 'start_wave' }]).state
      expect(s.wave).toBe(wave)
      const known = new Set<number>()
      while (s.phase === 'wave') {
        s = step(s, []).state
        for (const e of s.enemies) {
          if (known.has(e.id)) continue
          known.add(e.id)
          const cell = cellOf(e.pos)
          if (sameCell(cell, gate)) { there += 1; expect(e.id % BREACH_EVERY).toBe(0) } else if (sameCell(cell, map.spawn)) here += 1
        }
        s.relicOffer = null
      }
    }
    expect(there).toBeGreaterThan(5)
    expect(here).toBeGreaterThan(there * 2)
    expect(s.assault).toBeNull()
    expect(Object.values(s.abilities).every((cd) => cd === 0)).toBe(true)
  })

  it('may not be built on or walled in', () => {
    const s = accept(offered('wall', 'verdant'))
    const map = getRunMap(s)
    const gate = s.assault!.breach!
    expect(canPlaceTower(s, map, gate, 'arrow').ok).toBe(false)
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ cx: gate.cx + dx!, cy: gate.cy + dy! }))
      .filter((c) => c.cx >= 0 && c.cy >= 0 && c.cx < map.width && c.cy < map.height && blockedGrid(map, [])[cellIndex(map, c)] === 0)
    const last = around.pop()!
    s.towers = around.map((c, i) => post(500 + i, c))
    expect(canPlaceTower(s, map, last, 'arrow').reason).toBe('would block the second gate')
  })
})

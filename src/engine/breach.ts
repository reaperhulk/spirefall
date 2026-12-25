import type { MapDef } from '../data/maps'
import { ENEMIES } from '../data/content'
import { blockedGrid, cellIndex, distanceField, pathFrom, sameCell } from './grid'
import { deriveStream, nextInt } from './rng'
import type { CellPos, EnemyType, RunState } from './types'

// Second Front: for three waves a second gate stands open, and every fifth
// walker comes out of it, by a road of its own. Fliers and guardians keep to
// the first.

export const BREACH_EVERY = 5
const APART = 9 // cells between the new gate and the old one, or the Spire

const far = (a: CellPos, b: CellPos): boolean => Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy) >= APART

/** Open ground at the field's edge with a fair road ahead of it, on either
 *  tide. Drawn from the seed and the wave, so a reload finds the same place. */
export function breachCell(s: RunState, map: MapDef): CellPos | null {
  const grounds = [map, ...(map.otherTide ? [map.otherTide] : [])]
  const blocked = grounds.map((m) => blockedGrid(m, s.towers))
  const fields = grounds.map((m, i) => distanceField(m, blocked[i]!))
  const full = fields[0]![cellIndex(map, map.spawn)]!
  const open: CellPos[] = []
  const edge: CellPos[] = []
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      const cell = { cx, cy }
      const i = cellIndex(map, cell)
      if (map.marsh[i] || map.bridge?.[i] || s.towers.some((t) => sameCell(t.cell, cell)) || (s.shrine && sameCell(s.shrine.cell, cell))) continue
      if (blocked.some((b) => b[i] === 1) || !far(cell, map.spawn) || !far(cell, map.spire)) continue
      if (!fields.every((f) => f[i]! >= APART && f[i]! * 4 >= full * 3)) continue
      open.push(cell)
      if (cy === 0 || cy === map.height - 1) edge.push(cell)
    }
  }
  const from = edge.length > 0 ? edge : open
  if (from.length === 0) return null
  return from[nextInt(deriveStream(`${s.seed}:${s.wave}`, 'breach'), 0, from.length - 1).value]!
}

/** Where this one steps out: the second gate for every fifth walker. */
export function gateFor(s: RunState, map: MapDef, type: EnemyType, id: number): CellPos {
  const breach = s.assault?.breach
  return breach && s.wave > s.assault!.fromWave && id % BREACH_EVERY === 0 && !ENEMIES[type].flying && !type.startsWith('boss') ? breach : map.spawn
}

/** The second road as it runs now, or nothing. */
export function breachPath(s: RunState, map: MapDef): CellPos[] {
  const breach = s.assault?.breach
  return breach ? [breach, ...pathFrom(map, distanceField(map, blockedGrid(map, s.towers)), breach)] : []
}

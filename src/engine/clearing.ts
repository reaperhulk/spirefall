import type { MapDef } from '../data/maps'
import { cellIndex, inBounds } from './grid'
import { deriveStream, nextInt } from './rng'
import type { CellPos, RunState } from './types'

// Clearing ground. Between waves a rock or a tree can be paid away: the cell
// can then be built on, and walked over. Each costs more than the last.

export const CLEAR_COST = 50
export const CLEAR_COST_STEP = 25

export const clearCost = (s: RunState): number => CLEAR_COST + CLEAR_COST_STEP * (s.cleared?.length ?? 0)

/** Plain rock only: no gorge, no standing stones, no sea. */
export function isLooseRock(map: MapDef, cell: CellPos): boolean {
  if (!inBounds(map, cell)) return false
  const i = cellIndex(map, cell)
  return map.rocks[i] === true && !map.chasm?.[i] && !map.cairns?.includes(i) && !map.tidal?.[i]
}

/** Gold somebody buried under this rock, or 0: about one rock in six. Read
 *  off the battlefield, so it is there or not before anybody looks. */
export function cacheUnder(s: RunState, index: number): number {
  const roll = nextInt(deriveStream(`${s.mapSeed}:${index}`, 'cache'), 0, 5)
  return roll.value > 0 ? 0 : nextInt(roll.rng, 6, 14).value * 10
}

export function clearRefusal(s: RunState, map: MapDef, cell: CellPos): string | null {
  if (s.stand) return 'the ground here is fixed'
  if (s.phase !== 'build') return 'ground is cleared between waves'
  if (!isLooseRock(map, cell)) return 'nothing to clear here'
  return s.gold < clearCost(s) ? 'not enough gold' : null
}

const opened = new WeakMap<MapDef, Map<string, MapDef>>()

/** The same field without these rocks. Memoized, so a run's map keeps its identity. */
export function withCleared(map: MapDef, cells: readonly number[]): MapDef {
  const key = cells.join(',')
  let known = opened.get(map)
  if (!known) opened.set(map, (known = new Map()))
  const seen = known.get(key)
  if (seen) return seen
  if (known.size > 32) known.clear()
  const open = (m: MapDef): MapDef => ({ ...m, uncleared: m.uncleared ?? m, rocks: m.rocks.map((rock, i) => rock && !cells.includes(i)) })
  const out = open(map)
  known.set(key, out)
  if (map.otherTide) {
    // Both states of the tide lose the rock, and still know each other.
    const other = open(map.otherTide)
    out.otherTide = other
    other.otherTide = out
    let across = opened.get(map.otherTide)
    if (!across) opened.set(map.otherTide, (across = new Map()))
    across.set(key, other)
  }
  return out
}

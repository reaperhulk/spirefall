import type { MapDef } from '../data/maps'
import type { CellPos, Tower } from './types'
import { TOWERS } from '../data/content'
import { blockedGrid, cellIndex, distanceField, pathFrom } from './grid'
const cache = new WeakMap<MapDef, Map<string, { blocked: Uint8Array; field: Int32Array; path: { cx: number; cy: number }[] }>>()
export function navigation(map: MapDef, towers: Tower[], wall?: CellPos) {
  const key = towers.filter(t => !TOWERS[t.type].laid).map(t => cellIndex(map, t.cell)).join(',') + (wall ? `+${cellIndex(map, wall)}` : '')
  let entries = cache.get(map)
  if (!entries) { entries = new Map(); cache.set(map, entries) }
  let found = entries.get(key)
  if (!found) {
    const blocked = blockedGrid(map, towers, wall)
    const field = distanceField(map, blocked)
    found = { blocked, field, path: [map.spawn, ...pathFrom(map, field, map.spawn)] }
    if (entries.size >= 32) entries.clear()
    entries.set(key, found)
  }
  return found
}

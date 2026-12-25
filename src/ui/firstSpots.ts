import { canPlaceTower, cellCenter, cellIndex, distSq } from '../engine/grid'
import { getRunMap } from '../engine/mapgen'
import { navigation } from '../engine/navigation'
import type { CellPos, RunState } from '../engine/types'

const REACH = 2800 // an Arrow's
const SPOTS = 3
const APART = 4000

let lastKey = ''
let lastSpots: CellPos[] = []

/** Where a first tower does the most good: off the road, with the most of it in reach. */
export function firstSpots(state: RunState): CellPos[] {
  const key = `${state.mapId}|${state.seed}|${state.towers.map((t) => t.id).join()}`
  if (key === lastKey) return lastSpots
  const map = getRunMap(state)
  const { path } = navigation(map, state.towers)
  const road = new Set(path.map((c) => cellIndex(map, c)))
  const found: { cell: CellPos; score: number }[] = []
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      const cell = { cx, cy }
      if (road.has(cellIndex(map, cell)) || !canPlaceTower(state, map, cell, 'arrow').ok) continue
      const at = cellCenter(cell)
      const score = path.filter((c) => distSq(cellCenter(c), at) <= REACH * REACH).length
      if (score > 0) found.push({ cell, score })
    }
  }
  found.sort((a, b) => b.score - a.score)
  const spots: CellPos[] = []
  for (const { cell } of found) {
    if (spots.length === SPOTS) break
    if (spots.every((s) => distSq(cellCenter(s), cellCenter(cell)) >= APART * APART)) spots.push(cell)
  }
  lastKey = key
  lastSpots = spots
  return spots
}

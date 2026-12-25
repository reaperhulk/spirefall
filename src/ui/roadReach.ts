import { TOWERS } from '../data/content'
import { towerRangeOnBoard } from '../engine/combat'
import { cellCenter, cellOf, distSq } from '../engine/grid'
import { getRunMap } from '../engine/mapgen'
import { navigation } from '../engine/navigation'
import type { CellPos, RunState, Tower } from '../engine/types'

// Fighting towers that can touch neither the road nor, for those that shoot
// upward, the straight line the fliers take. Gold spent on nothing.

let last: { towers: Tower[]; relics: RunState['relics']; vow: RunState['vow']; idle: Tower[] } | null = null

export function outOfReach(state: RunState): Tower[] {
  if (last && last.towers === state.towers && last.relics === state.relics && last.vow === state.vow) return last.idle
  const map = getRunMap(state)
  const road = navigation(map, state.towers).path
  const gates = [map.spawn, ...(state.assault?.breach ? [state.assault.breach] : [])]
  const air = gates.flatMap((gate) => line(gate, map.spire))
  const idle = state.towers.filter((t) => {
    if (TOWERS[t.type].support) return false
    const reach = towerRangeOnBoard(state, map, t) ** 2
    const at = cellCenter(t.cell)
    const covers = (cell: CellPos): boolean => distSq(cellCenter(cell), at) <= reach
    return !road.some(covers) && !(TOWERS[t.type].hitsAir && air.some(covers))
  })
  last = { towers: state.towers, relics: state.relics, vow: state.vow, idle }
  return idle
}

function line(from: CellPos, to: CellPos): CellPos[] {
  const a = cellCenter(from)
  const b = cellCenter(to)
  const steps = Math.max(Math.abs(to.cx - from.cx), Math.abs(to.cy - from.cy), 1)
  return Array.from({ length: steps + 1 }, (_, i) => cellOf({ x: Math.round(a.x + ((b.x - a.x) * i) / steps), y: Math.round(a.y + ((b.y - a.y) * i) / steps) }))
}

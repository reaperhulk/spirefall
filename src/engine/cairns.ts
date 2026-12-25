import { CAIRN_PCT, CAIRN_REACH, CAIRN_SOULS, CAIRN_STRIKE } from '../data/biomes'
import type { MapDef } from '../data/maps'
import { cellCenter, distSq } from './grid'
import type { GameEvent, RunState, Vec } from './types'

// The Barrows. A cairn gathers every foe that falls near it, flier or walker.
// When it has its fill it wakes: grave-fire takes a share of what each foe
// around it started with, whatever armor or shield it carries.

const at = (map: MapDef, cell: number): Vec => cellCenter({ cx: cell % map.width, cy: Math.floor(cell / map.width) })

/** The cairn whose reach holds this spot, or -1. The nearest, if two do. */
export function cairnNear(map: MapDef, pos: Vec): number {
  let best = -1
  let near = CAIRN_REACH * CAIRN_REACH + 1
  map.cairns?.forEach((cell, i) => {
    const d = distSq(at(map, cell), pos)
    if (d < near) [best, near] = [i, d]
  })
  return best
}

/** Gathers what fell this tick, then wakes any cairn that is full. */
export function feedCairns(s: RunState, map: MapDef, fallen: readonly Vec[], events: GameEvent[]): void {
  if (!map.cairns || fallen.length === 0) return
  const souls = s.cairns?.slice() ?? map.cairns.map(() => 0)
  for (const pos of fallen) {
    const i = cairnNear(map, pos)
    if (i >= 0) souls[i]! += 1
  }
  map.cairns.forEach((cell, i) => {
    if (souls[i]! < CAIRN_SOULS) return
    souls[i]! -= CAIRN_SOULS
    const from = at(map, cell)
    let struck = 0
    for (const e of s.enemies) {
      if (e.hp <= 0 || distSq(from, e.pos) > CAIRN_STRIKE * CAIRN_STRIKE) continue
      const pct = e.type.startsWith('boss') ? CAIRN_PCT.guardian : CAIRN_PCT.foe
      e.hp -= Math.min(e.hp, Math.max(1, Math.floor((e.maxHp * pct) / 100)))
      struck += 1
    }
    events.push({ type: 'cairn_woke', at: from, struck })
  })
  s.cairns = souls
}

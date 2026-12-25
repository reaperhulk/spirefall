import { ABILITIES } from '../data/content'
import type { MapDef } from '../data/maps'
import { blockedGrid, cellCenter, cellIndex, distSq, sameCell } from './grid'
import type { CellPos, GameEvent, RunState } from './types'

// The Rampart: for five seconds one cell of ground is a wall. The horde goes
// round if there is a way, and if there is none it stands where it is. Fliers
// pass over it, and a guardian walks straight through.

export const RAMPART_CONTRACTS = 16 // kept over an account's life to earn it
const SMASH_REACH = 1300 // millicells from a guardian to the wall it breaks

const isGuardian = (type: string): boolean => type.startsWith('boss')

/** Why a wall cannot go up here, or null when it can. */
export function rampartRefusal(s: RunState, map: MapDef, cell: CellPos): string | null {
  if (sameCell(cell, map.spawn) || sameCell(cell, map.spire) || (s.assault?.breach && sameCell(cell, s.assault.breach))) return 'cannot build on gate or Spire'
  if (blockedGrid(map, s.towers)[cellIndex(map, cell)]) return 'a rampart needs open ground'
  return null
}

/** Everyone looks for their way again: a wall has risen or fallen. */
function lookAgain(s: RunState): void {
  for (const e of s.enemies) e.targetCell = null
}

export function raiseRampart(s: RunState, cell: CellPos): void {
  s.rampart = { cell: { ...cell }, ticks: ABILITIES.rampart.durationTicks! }
  lookAgain(s)
}

export function tickRampart(s: RunState, events: GameEvent[]): void {
  if (!s.rampart) return
  const at = cellCenter(s.rampart.cell)
  const smashed = s.enemies.some((e) => e.hp > 0 && isGuardian(e.type) && distSq(e.pos, at) <= SMASH_REACH * SMASH_REACH)
  s.rampart.ticks -= 1
  if (!smashed && s.rampart.ticks > 0) return
  delete s.rampart
  lookAgain(s)
  events.push({ type: 'rampart_fell', at, smashed })
}

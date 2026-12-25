import { getRunMap } from '../engine/mapgen'
import { navigation } from '../engine/navigation'
import type { RunState } from '../engine/types'

/** Does the horde's road pass under where a notice sits, low and in the middle? */
export function roadRunsLow(state: RunState): boolean {
  const map = getRunMap(state)
  return navigation(map, state.towers).path.some((c) => c.cy >= map.height - 3 && Math.abs(c.cx - map.width / 2) < 6)
}

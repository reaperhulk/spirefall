import { clearCost, isLooseRock, withCleared } from '../engine/clearing'
import { cellIndex } from '../engine/grid'
import { getRunMap } from '../engine/mapgen'
import { navigation } from '../engine/navigation'
import type { CellPos, RunState } from '../engine/types'

/** What paying this rock away would do to the road. */
export function roadChange(state: RunState, cell: CellPos): number {
  const map = getRunMap(state)
  const now = navigation(map, state.towers).path.length
  return navigation(withCleared(map, [cellIndex(map, cell)]), state.towers).path.length - now
}

export const canOfferClearing = (state: RunState, cell: CellPos): boolean =>
  state.phase === 'build' && !state.stand && isLooseRock(getRunMap(state), cell)

// A small offer pinned beside the rock itself.
export function ClearRock({ state, cell, onClear, onClose }: { state: RunState; cell: CellPos; onClear: () => void; onClose: () => void }) {
  const map = getRunMap(state)
  const cost = clearCost(state)
  const change = roadChange(state, cell)
  const right = cell.cx < map.width / 2
  const x = ((cell.cx + (right ? 1.2 : -0.2)) / map.width) * 100
  const y = Math.max(12, Math.min(88, ((cell.cy + 0.5) / map.height) * 100))
  return (
    <aside className={`clear-rock${cell.cy < map.height / 2 ? ' below' : ''}`} data-testid="clear-rock" aria-label="Clear the ground" style={{ left: `${x}%`, top: `${y}%`, transform: `translate(${right ? '0' : '-100%'}, -50%)` }}>
      <button className="primary-btn" data-testid="clear-rock-confirm" disabled={state.gold < cost} onClick={onClear}>Clear this ground <span>⛀{cost}</span></button>
      <button className="ghost-btn" aria-label="Leave it" onClick={onClose}>✕</button>
      <p>{change < 0 ? `Shortens the road by ${-change}.` : change > 0 ? `Lengthens the road by ${change}.` : 'Leaves the road as it is.'} Then you can build here.</p>
    </aside>
  )
}

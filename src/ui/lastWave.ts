import { VICTORY_WAVE } from '../data/content'
import type { RunState } from '../engine/types'

/** The wave that decides the run, while it is being fought. */
export function onLastWave(state: RunState): boolean {
  return state.phase === 'wave' && state.wave === VICTORY_WAVE && !state.victoryClaimed
}

/** The next wave sent is the one that decides the run. */
export function lastWaveNext(state: RunState): boolean {
  return state.phase === 'build' && state.wave === VICTORY_WAVE - 1 && !state.victoryClaimed
}

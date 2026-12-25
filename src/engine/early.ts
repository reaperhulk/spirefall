import { CATACLYSM_WAVE_INTERVAL, ENEMIES, RELIC_WAVE_INTERVAL, VICTORY_WAVE, WAVE_CLEAR_GOLD_BASE, WAVE_CLEAR_GOLD_PER_WAVE } from '../data/content'
import { highTide } from '../data/biomes'
import { peddlerDue } from './peddler'
import { shrineDue } from './shrine'
import type { RunState } from './types'

// Calling the next wave before the last of this one has fallen. The stragglers
// stay on the road, the pause to build is given up, and the clear pays more.

export const EARLY_GOLD_PCT = 50
const FIRST_CALL = 3 // the opening waves are for learning the road

export const earlyGold = (s: RunState): number =>
  Math.floor(((WAVE_CLEAR_GOLD_BASE + s.wave * WAVE_CLEAR_GOLD_PER_WAVE) * EARLY_GOLD_PCT) / 100)

/** Everything has come through the gate, no guardian is among them, and
 *  nothing is due at the clear that wants an answer before the next wave. */
export function canCallEarly(s: RunState): boolean {
  if (s.phase !== 'wave' || s.wave < FIRST_CALL || s.stand || s.pendingSpawns.length > 0 || s.enemies.length === 0) return false
  if (s.enemies.some((e) => ENEMIES[e.type].mech || e.type.startsWith('boss'))) return false
  const next = s.wave + 1
  if (s.wave === VICTORY_WAVE || next === VICTORY_WAVE) return false
  if (s.wave > VICTORY_WAVE && (s.wave - VICTORY_WAVE) % CATACLYSM_WAVE_INTERVAL === 0) return false
  if (s.wave % RELIC_WAVE_INTERVAL === 0 || (s.relicDebt ?? 0) > 0 || [6, 12, 18].includes(s.wave)) return false
  // The sea must not come in over a road with something still on it.
  if (s.biome === 'shore' && highTide(next) !== highTide(s.wave)) return false
  return !shrineDue(s) && s.shrine?.status !== 'active' && s.assault?.untilWave !== s.wave && !peddlerDue(s)
}

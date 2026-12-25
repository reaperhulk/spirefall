import { ENEMIES } from '../data/content'
import type { BiomeId } from '../data/biomes'
import type { Enemy, EnemyType, PendingSpawn, RunState } from './types'

// Rules 13: one creature belongs to each battlefield and marches nowhere else.
// Each has a single trick, and the ground it comes from teaches the answer.
// They stand in for Brutes, which they match in weight, so a wave is as heavy
// as it was; only what it asks of the defence changes.

export const NATIVES: Record<BiomeId, EnemyType> = {
  verdant: 'thornhog',
  frostfen: 'rimestrider',
  emberwaste: 'slagback',
  highlands: 'cliff_ram',
  riftlands: 'riftshade',
  shore: 'shellback',
  barrows: 'wight',
}

export const ROLL_SPEED_PCT = 175 // Thornhog below half health
export const RAM_START_PCT = 85 // Cliff Ram out of a corner
export const RAM_STRIDE_PCT = 15 // and faster by this for each cell run straight
export const RAM_STRIDES = 7
export const SHADE_DAMAGE_PCT = 50 // dealt to a Riftshade that has not crossed yet
export const SHELL_PLATES = 6 // hits a Shellback shrugs off, whatever their size
export const WIGHT_RISE_PCT = 50 // of its full health, when a Wight gets up again
export const VENT_MEND_PCT = 200 // of the sear a vent would deal

const rules13 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 13

/** Every other Brute left in the wave is somebody local. */
export function recastNatives(s: RunState, spawns: PendingSpawn[], wave: number): PendingSpawn[] {
  const native = NATIVES[s.biome]
  if (!rules13(s) || s.mapSeed === '' || wave < ENEMIES[native].unlockWave) return spawns
  let brutes = 0
  return spawns.map((p) => (p.type === 'brute' && brutes++ % 2 === 0 ? { ...p, type: native } : p))
}

/** Percent of its own pace a native keeps this tick. */
export function nativePacePct(e: Pick<Enemy, 'type' | 'hp' | 'maxHp' | 'slowTicks' | 'stride'>): number {
  if (e.type === 'thornhog') return e.hp * 2 <= e.maxHp && e.slowTicks === 0 ? ROLL_SPEED_PCT : 100
  if (e.type === 'cliff_ram') return RAM_START_PCT + RAM_STRIDE_PCT * Math.min(RAM_STRIDES, e.stride ?? 0)
  return 100
}

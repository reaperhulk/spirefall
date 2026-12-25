import type { BiomeId } from '../data/biomes'
import { deriveStream, nextInt } from '../engine/rng'
import type { RunState } from '../engine/types'

// What the sky is doing. Purely for the eye and the ear: it is read off the
// seed and the wave, so a replay has the same afternoon, and nothing in the
// fight ever looks at it.

export type Weather = 'rain' | 'snow' | 'ash' | 'dust' | 'drift' | 'mist'

export const SKY: Record<BiomeId, Weather> = {
  verdant: 'rain', frostfen: 'snow', emberwaste: 'ash', highlands: 'dust', riftlands: 'drift', shore: 'rain', barrows: 'mist',
}

const SPELL = 3 // waves a spell of weather lasts

/** 0 clear, 0.5 light, 1 heavy. The first waves are always clear. */
export function weatherAmount(seed: string, wave: number): number {
  const spell = Math.floor((wave - 1) / SPELL)
  if (spell < 1) return 0
  const roll = nextInt(deriveStream(`${seed}:${spell}`, 'sky'), 1, 6).value
  return roll <= 3 ? 0 : roll <= 5 ? 0.5 : 1
}

export const weatherNow = (s: RunState): number => weatherAmount(s.mapSeed || s.seed, s.phase === 'build' ? s.wave + 1 : s.wave)

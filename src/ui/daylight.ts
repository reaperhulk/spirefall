import type { RunState } from '../engine/types'

// The hour. A run is one day long: it opens at dawn, the guardians of the
// middle waves come in full light, and the last ones fall after dark. Endless
// begins the next day. For the eye only; nothing in the fight looks at it.

export const DAY_WAVES = 24

export interface Light {
  tint: [number, number, number]
  /** How much of the ground the tint covers, 0–1. */
  depth: number
  /** How brightly the lamps burn, 0–1. */
  lamps: number
}

const HOURS: [wave: number, light: Light][] = [
  [1, { tint: [255, 128, 96], depth: 0.08, lamps: 0.3 }], // dawn
  [4, { tint: [255, 214, 150], depth: 0.05, lamps: 0 }],
  [9, { tint: [255, 240, 205], depth: 0.02, lamps: 0 }], // noon
  [14, { tint: [255, 150, 60], depth: 0.09, lamps: 0 }], // late gold
  [17, { tint: [120, 40, 84], depth: 0.2, lamps: 0.35 }], // dusk
  [20, { tint: [26, 22, 70], depth: 0.36, lamps: 0.8 }],
  [24, { tint: [5, 8, 30], depth: 0.45, lamps: 1 }], // night
]

const mix = (a: number, b: number, k: number): number => a + (b - a) * k

/** The light at a point in the run; fractions fall between two waves. */
export function lightAt(wave: number): Light {
  const hour = ((Math.max(1, wave) - 1) % DAY_WAVES) + 1
  const next = HOURS.findIndex(([at]) => at >= hour)
  if (next <= 0) return HOURS[next === 0 ? 0 : HOURS.length - 1]![1]
  const [from, a] = HOURS[next - 1]!
  const [to, b] = HOURS[next]!
  const k = (hour - from) / (to - from)
  return {
    tint: [0, 1, 2].map((i) => Math.round(mix(a.tint[i]!, b.tint[i]!, k))) as Light['tint'],
    depth: mix(a.depth, b.depth, k),
    lamps: mix(a.lamps, b.lamps, k),
  }
}

export function hourOf(s: RunState): number {
  if (s.stand === 'witching_hour' || s.stand === 'last_light') return DAY_WAVES
  return s.phase === 'build' ? s.wave + 1 : Math.max(1, s.wave)
}

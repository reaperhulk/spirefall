import { ENEMIES } from '../data/content'
import { decreed } from './decrees'
import { deriveStream, nextInt } from './rng'
import { bossForWave } from './waves'
import type { AffixId, EnemyType, PendingSpawn, RunState } from './types'

// Rules 15: formations. The wave's draw decides who marches; a formation
// decides in what order. Nobody is added or taken away, so a wave weighs what
// it did, but it now has a shape a defence can be read against. A wave that
// carries an affix already has its character and keeps its own order.

export type FormationId = 'shield_wall' | 'rearguard' | 'escort' | 'skyfall' | 'two_tides'

export const FORMATIONS: Record<FormationId, { name: string; tell: string }> = {
  shield_wall: { name: 'Shield Wall', tell: 'The heaviest march first and take the fire for the rest' },
  rearguard: { name: 'Rearguard', tell: 'The heaviest come last, so keep something ready' },
  escort: { name: 'Escort', tell: 'Those who help the others walk in the middle, well guarded' },
  skyfall: { name: 'Skyfall', tell: 'Every flier comes at once, halfway through' },
  two_tides: { name: 'Two Tides', tell: 'Half the wave, a lull, then the rest' },
}

export const FORMATION_FIRST_WAVE = 7
export const LULL_TICKS = 180
// The heavy walking together is more than their sum, so those orders keep
// wider intervals.
export const CLOSED_RANKS_PCT = 150
export const FORMATION_GOLD_PCT = 25 // on what clearing the wave pays
export const formationGold = (s: RunState): number => FORMATION_GOLD_PCT * (decreed(s, 'on_parade') ? 2 : 1)
const FORMATION_CHANCE = 3 // in 4
const SKYFALL_FLIERS = 4
const ESCORT_HELPERS = 3 // more of them than this mend and hurry each other past answering

const rules15 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 15
const heavy = (type: EnemyType): boolean => ENEMIES[type].elite === true
const helper = (type: EnemyType): boolean => ENEMIES[type].heal !== undefined || ENEMIES[type].rally !== undefined
const flying = (type: EnemyType): boolean => ENEMIES[type].flying === true

function suits(spawns: readonly PendingSpawn[]): FormationId[] {
  const count = (is: (type: EnemyType) => boolean): number => spawns.filter((p) => is(p.type)).length
  const heavies = count(heavy)
  const fit: FormationId[] = []
  if (heavies >= 2 && heavies < spawns.length) fit.push('shield_wall', 'rearguard')
  if (count(helper) >= 1 && count(helper) <= ESCORT_HELPERS && heavies >= 4) fit.push('escort')
  if (count(flying) >= SKYFALL_FLIERS && count(flying) < spawns.length) fit.push('skyfall')
  if (spawns.length >= 12) fit.push('two_tides')
  return fit
}

/** The order a wave marches in, if it takes one. Settled by the seed beside
 *  the wave's own draw. */
export function formationDue(s: RunState, wave: number, affix: AffixId | null, spawns: readonly PendingSpawn[]): FormationId | null {
  if (!rules15(s) || wave < FORMATION_FIRST_WAVE || (affix !== null && !decreed(s, 'on_parade')) || bossForWave(wave) !== null) return null
  const roll = nextInt(deriveStream(`${s.seed}:${wave}`, 'formation'), 1, 4)
  const fit = suits(spawns)
  if ((roll.value > FORMATION_CHANCE && !decreed(s, 'on_parade')) || fit.length === 0) return null
  return fit[nextInt(roll.rng, 0, fit.length - 1).value]!
}

/** The same enemies at the same beats, in another order. */
export function formUp(spawns: readonly PendingSpawn[], formation: FormationId): PendingSpawn[] {
  if (formation === 'two_tides') {
    const half = Math.ceil(spawns.length / 2)
    return spawns.map((p, i) => (i < half ? p : { ...p, tick: p.tick + LULL_TICKS }))
  }
  const those = (is: (type: EnemyType) => boolean): PendingSpawn[] => spawns.filter((p) => is(p.type))
  const within = (some: PendingSpawn[], rest: PendingSpawn[]): PendingSpawn[] => {
    const middle = Math.floor(rest.length / 2)
    return [...rest.slice(0, middle), ...some, ...rest.slice(middle)]
  }
  if (formation === 'shield_wall' || formation === 'rearguard') {
    // The heaviest third of the heavy go to the front, or hang back; the rest
    // keep their places.
    const byWeight = those(heavy).sort((a, b) => ENEMIES[b.type].hp - ENEMIES[a.type].hp || a.tick - b.tick)
    const picked = new Set(byWeight.slice(0, Math.max(2, Math.floor(byWeight.length / 3))))
    const [chosen, others] = [spawns.filter((p) => picked.has(p)), spawns.filter((p) => !picked.has(p))]
    return retime(formation === 'shield_wall' ? [...chosen, ...others] : [...others, ...chosen], spawns, CLOSED_RANKS_PCT)
  }
  if (formation === 'skyfall') return retime(within(those(flying), those((t) => !flying(t))), spawns)
  // Escort: the light around the heavy, and the heavy around the helpers.
  const guarded = within(those(helper), those((t) => heavy(t) && !helper(t)))
  return retime(within(guarded, those((t) => !heavy(t) && !helper(t))), spawns, CLOSED_RANKS_PCT)
}

function retime(order: readonly PendingSpawn[], beats: readonly PendingSpawn[], pct = 100): PendingSpawn[] {
  const start = beats[0]?.tick ?? 0
  return order.map((p, i) => ({ ...p, tick: start + Math.floor(((beats[i]!.tick - start) * pct) / 100) }))
}

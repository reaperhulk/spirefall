import { ENEMIES } from '../data/content'
import { goldbackDue, rules10, rules21 } from './campaign'
import { decreed } from './decrees'
import { deriveStream, nextInt } from './rng'
import type { ChampionTrait, PendingSpawn, RunState } from './types'
import { bossForWave } from './waves'

// Rules 10: now and then one of a wave's elites is somebody. A champion has
// three times the health and one plain trait, and is worth the player's best
// effort: when it falls, every ability and command charge comes back at once.

export const CHAMPION_FIRST_WAVE = 10
export const CHAMPION_HP_PCT = 300
export const NEMESIS_HP_PCT = 200 // it arrives as an extra, and early
export const CHAMPION_BOUNTY = 2 // times its kind's
export const MARSHAL_RADIUS = 2500
export const MARSHAL_SPEED_PCT = 120
export const TWICE_BORN_PCT = 50
const FIRST_TRAITS = 4 // the ones every rules-10 run draws from
const MEND_EVERY_TICKS = 30
const MEND_PCT = 1

export const CHAMPION_TRAITS: Record<ChampionTrait, { title: string; tell: string }> = {
  swift: { title: 'the Swift', tell: 'Moves 30% faster. Slow it early.' },
  ironhide: { title: 'the Ironhide', tell: 'Heavy armor. Bring big single hits.' },
  warded: { title: 'the Warded', tell: 'Shielded against light hits. Pierce it or hit hard.' },
  undying: { title: 'the Undying', tell: 'Mends as it walks. Focus it down.' },
  // From rules 21:
  marshal: { title: 'the Marshal', tell: 'Everyone marching near it moves 20% faster. Fell it before its company, or slow them all.' },
  twice_born: { title: 'the Twice-Born', tell: 'Falls once, and gets up at half health. Keep your guns on it.' },
}
export const NAMES = ['Gorrath', 'Vessk', 'Maruun', 'Old Teeth', 'Hollow Kes', 'Orrin', 'Brakka', 'Sute', 'Ninefold', 'Thane Uld', 'Yarrow', 'Cindermaw']

/** Who walks with this wave, if anyone. Read from the seed beside the wave's
 *  own draw, so nothing else about the wave moves. */
export function championDue(s: RunState, wave: number): { trait: ChampionTrait; name: string; nemesis?: true } | null {
  if (s.nemesis?.wave === wave) return { trait: s.nemesis.trait, name: s.nemesis.name, nemesis: true }
  if (!rules10(s) || wave < (decreed(s, 'roll_call') ? 5 : CHAMPION_FIRST_WAVE) || bossForWave(wave) !== null || goldbackDue(s, wave)) return null
  const due = nextInt(deriveStream(`${s.seed}:${wave}`, 'champion'), 1, 4)
  if (due.value !== 1 && !decreed(s, 'roll_call')) return null
  const traits = (Object.keys(CHAMPION_TRAITS) as ChampionTrait[]).slice(0, rules21(s) ? undefined : FIRST_TRAITS)
  const trait = nextInt(due.rng, 0, traits.length - 1)
  const name = nextInt(trait.rng, 0, NAMES.length - 1)
  return { trait: traits[trait.value]!, name: NAMES[name.value]! }
}

/** Times its kind's health. */
export const championHp = (s: RunState, wave: number): number => (s.nemesis?.wave === wave ? NEMESIS_HP_PCT : CHAMPION_HP_PCT) / 100

/** One of the wave's own elites steps up: the middle one, so it arrives with
 *  company ahead of it and behind. */
export function crownChampion(spawns: PendingSpawn[], trait: ChampionTrait): PendingSpawn[] {
  const elites = spawns.flatMap((p, i) => (ENEMIES[p.type].elite && !ENEMIES[p.type].flying ? [i] : []))
  const chosen = elites[Math.floor(elites.length / 2)]
  return spawns.map((p, i) => (i === chosen ? { ...p, champion: trait } : p))
}

export function championsMend(state: RunState): void {
  if (state.tick % MEND_EVERY_TICKS !== 0) return
  for (const e of state.enemies) {
    if (e.champion === 'undying' && e.hp > 0) e.hp = Math.min(e.maxHp, e.hp + Math.max(1, Math.floor((e.maxHp * MEND_PCT) / 100)))
  }
}

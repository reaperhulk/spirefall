import { ENEMIES } from '../data/content'
import { CHAMPION_TRAITS, NAMES } from './champions'
import { goldbackDue } from './campaign'
import { deriveStream, nextInt } from './rng'
import type { ChampionTrait, MetaState, Nemesis, RunState } from './types'
import { bossForWave } from './waves'

// Whoever led the wave that broke the Spire is remembered. It walks again in
// the runs that follow, a champion with the same name, until somebody fells it.

const FIRST_GRUDGE = 8 // falls before this wave are nobody's triumph
const EARLIEST = 7
const LATEST = 22

export const nemesisSparks = (n: Nemesis): number => 25 + n.wave * 3 + n.wins * 25

/** Where it comes back in this run: a wave or so before the one it won, on a
 *  wave with no guardian or Goldback to share the road with. */
function seat(s: RunState, wanted: number): number | null {
  const from = Math.max(EARLIEST, s.startWave + 2, Math.min(LATEST, wanted))
  const free = (wave: number): boolean => bossForWave(wave) === null && !goldbackDue(s, wave)
  for (let wave = from; wave > Math.max(EARLIEST - 1, s.startWave + 1); wave--) if (free(wave)) return wave
  for (let wave = from; wave <= LATEST; wave++) if (free(wave)) return wave
  return null
}

export function bringNemesis(s: RunState, meta: MetaState): RunState {
  const old = meta.nemesis
  const wave = old ? seat(s, old.wave - 1) : null
  if (old && wave !== null) s.nemesis = { ...old, wave }
  return s
}

/** Who holds the grudge after a run. The name stays until its owner falls. */
export function nemesisAfter(meta: MetaState, run: RunState): Nemesis | undefined {
  const held = run.nemesis?.slain ? undefined : meta.nemesis
  if (run.phase !== 'defeat' || run.wave < FIRST_GRUDGE) return held
  const last = (run.leaks ?? []).filter((leak) => leak.wave === run.wave)
  if (last.length === 0) return held // the player gave up; nobody won
  if (held) return { ...held, wave: run.wave, wins: held.wins + 1 }
  const harm = new Map<string, number>()
  for (const leak of last) if (ENEMIES[leak.enemy].elite && !ENEMIES[leak.enemy].flying && !leak.enemy.startsWith('boss')) harm.set(leak.enemy, (harm.get(leak.enemy) ?? 0) + leak.damage)
  const worst = [...harm].reduce<[string, number]>((a, b) => (b[1] > a[1] ? b : a), ['brute', 0])[0]
  const traits = Object.keys(CHAMPION_TRAITS) as ChampionTrait[]
  const trait = nextInt(deriveStream(run.seed, 'nemesis'), 0, traits.length - 1)
  const name = nextInt(trait.rng, 0, NAMES.length - 1)
  return { enemy: worst as Nemesis['enemy'], trait: traits[trait.value]!, name: NAMES[name.value]!, wave: run.wave, wins: 1 }
}

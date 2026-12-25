import { ENEMIES } from '../data/content'
import type { EnemyType } from '../engine/types'

// The first time an account ever meets a creature, the board says what it is
// and what it does. Guardians and natives announce themselves already.
export const FIRST_SIGHT: Partial<Record<EnemyType, string>> = {
  swarmling: 'Weak alone, never alone. Splash clears a pack of them.',
  runner: 'Fast. Frost holds it under your guns for longer.',
  brute: 'Slow, tough and armored. Heavy shots tell; quick ones glance off.',
  flier: 'Flies straight over your maze. Only some towers reach the air: look for ✈.',
  shieldbearer: 'Its shield turns every small hit. Cannon and Sniper break through.',
  healer: 'Mends the wounded around it. Bring it down first.',
  splitter: 'Bursts into Shards when it falls. Break it early.',
  wraith: 'Slips out of reach in turns. Keep guns all along the road.',
  carrier: 'Hatches Swarmlings for as long as it lives.',
  sapper: 'Jams the nearest tower. An overcharge frees it.',
  herald: 'Its horn hurries the horde. Slow it, or fell it and they rout.',
  goldback: 'Treasure on legs. Harmless, and gone if you let it pass.',
}

const KEY = 'spirefall-met'

/** Accounts from before this existed have met everyone already. */
export function loadMet(runs: number): ReadonlySet<EnemyType> {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw !== null) {
      const list: unknown = JSON.parse(raw)
      if (Array.isArray(list)) return new Set(list.filter((t): t is EnemyType => typeof t === 'string' && Object.hasOwn(ENEMIES, t)))
    }
  } catch {
    // An unreadable list starts again.
  }
  return new Set(runs > 0 ? (Object.keys(FIRST_SIGHT) as EnemyType[]) : [])
}

export function saveMet(met: ReadonlySet<EnemyType>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...met]))
  } catch {
    // Met again next time.
  }
}

export const isNew = (met: ReadonlySet<EnemyType>, type: EnemyType): boolean => FIRST_SIGHT[type] !== undefined && !met.has(type)

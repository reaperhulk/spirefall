import { relicPool } from './campaign'
import { deriveStream, nextInt } from './rng'
import type { DecreeId, EnemyType, PendingSpawn, RunState } from './types'

// Rules 19: every daily siege is fought under one decree, the same for
// everyone that day. They turn in a fixed order, so no two days running are
// alike and each comes round every eleven days.

export interface DecreeDef {
  name: string
  rule: string
  // Settled when the run is made.
  gold?: number
  relics?: number // drawn from the seed
  spireHp?: number
  damagePct?: number
  critPct?: number
  abilityCdPct?: number
  // Read as it goes.
  rangePct?: number
  speedPct?: number
}

export const DECREES: Record<DecreeId, DecreeDef> = {
  windfall: { name: 'Windfall', rule: 'You begin with 900 more gold. Cleared waves pay nothing.', gold: 900 },
  long_night: { name: 'The Long Night', rule: 'Towers see 15% less far, and land critical hits 25% more often.', rangePct: 85, critPct: 25 },
  giants: { name: 'Giants', rule: 'Half as many enemies, each with twice the health and twice the bounty. Guardians come as they are.' },
  reliquary: { name: 'Reliquary', rule: 'You begin with three relics, the same three as everyone.', relics: 3 },
  stampede: { name: 'Stampede', rule: 'Enemies move 20% faster. Abilities recharge in half the time.', speedPct: 120, abilityCdPct: 50 },
  paper_walls: { name: 'Paper Walls', rule: 'The Spire has 6 health. Towers deal 35% more damage.', spireHp: 6, damagePct: 35 },
  roll_call: { name: 'Roll Call', rule: 'A champion walks with every wave that has an elite to name.' },
  gilded: { name: 'The Gilded Road', rule: 'A Goldback runs with every wave but a guardian’s.' },
  market_day: { name: 'Market Day', rule: 'The peddler comes after every wave from the third, at two thirds the price.' },
  on_parade: { name: 'On Parade', rule: 'From wave 7, every wave that can marches in formation, whatever else it brings. Formations pay double.' },
  bond_day: { name: 'Old Friends', rule: 'Every relic offer holds one that completes a bond, if there is one to complete.' },
}
export const DECREE_IDS = Object.keys(DECREES) as DecreeId[]

export const decreed = (s: RunState, id: DecreeId): boolean => s.decree === id
export const decreeOf = (s: RunState): DecreeDef | null => (s.decree ? DECREES[s.decree] : null)

/** The decree for a daily seed: days are numbered so neighbours differ. */
export function decreeFor(seed: string): DecreeId | null {
  const date = /^daily-(\d{4})-(\d{2})-(\d{2})$/.exec(seed)
  if (!date) return null
  const [year, month, day] = [Number(date[1]), Number(date[2]), Number(date[3])]
  // Months are given 31 days: the count only ever skips, never repeats.
  return DECREE_IDS[(year * 372 + month * 31 + day) % DECREE_IDS.length]!
}

/** Everything a decree settles before the first wave. */
export function layDown(s: RunState, id: DecreeId): RunState {
  const def = DECREES[id]
  s.decree = id
  s.gold += def.gold ?? 0
  s.mods.damagePct += def.damagePct ?? 0
  s.mods.critChancePct += def.critPct ?? 0
  s.mods.abilityCdPct += def.abilityCdPct ?? 0
  if (def.spireHp) s.spireHp = s.spireMaxHp = def.spireHp
  // Neither of the two that ask a price of the Spire: nobody chose these.
  const pool = relicPool(s).filter((r) => r !== 'golden_touch' && r !== 'glass_cannon')
  let rng = deriveStream(s.seed, 'reliquary')
  for (let i = 0; i < (def.relics ?? 0); i++) {
    const roll = nextInt(rng, 0, pool.length - 1)
    rng = roll.rng
    s.relics.push(pool.splice(roll.value, 1)[0]!)
  }
  return s
}

const guardian = (type: EnemyType): boolean => type.startsWith('boss')

/** Giants: what one of them is worth, in health and in gold. */
export const giantHealth = (s: RunState, type: EnemyType): number => (decreed(s, 'giants') && !guardian(type) ? 2 : 1)

/** Giants: every other body stays home. */
export function thinOut(s: RunState, spawns: PendingSpawn[]): PendingSpawn[] {
  if (!decreed(s, 'giants')) return spawns
  return spawns.filter((p, i) => i % 2 === 0 || guardian(p.type))
}

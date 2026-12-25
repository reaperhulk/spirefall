import { TOWERS } from '../data/content'
import { deriveStream, nextInt } from './rng'
import type { RunState, TowerType, VowId } from './types'

// Vows (rules 12): before the first wave a run may take one standing trade, a
// strength and a price that both last to the end. Three are put forward, drawn
// from the run's seed so a reload cannot reroll them. Taking none is free.

export interface VowDef {
  name: string
  gain: string
  price: string
  gold?: number // paid when it is taken
  debt?: number // owed from each of the first DEBT_WAVES clears
  damagePct?: number
  clearGoldPct?: number
  enemySpeedPct?: number
  rangePct?: number
  abilityCdPct?: number
  maxFighters?: number // combat towers allowed to stand at once
  spireHpPct?: number // of the Spire's health when it is taken
  relicChoices?: number
}

export const DEBT_WAVES = 10

export const VOWS: Record<VowId, VowDef> = {
  borrowed_gold: { name: 'Borrowed Gold', gain: '160 gold now.', price: 'The next ten waves you clear each pay 22 less.', gold: 160, debt: 22 },
  forced_march: { name: 'Forced March', gain: 'Cleared waves pay 25% more gold.', price: 'Every enemy moves 15% faster.', clearGoldPct: 25, enemySpeedPct: 115 },
  chosen_few: { name: 'The Chosen Few', gain: 'Towers deal 15% more damage.', price: 'No more than 7 combat towers may stand at once.', damagePct: 15, maxFighters: 7 },
  long_watch: { name: 'The Long Watch', gain: 'Towers reach 12% farther.', price: 'Towers deal 5% less damage.', rangePct: 112, damagePct: -5 },
  open_hand: { name: 'The Open Hand', gain: 'Abilities recharge in 40% less time.', price: 'Towers deal 5% less damage.', abilityCdPct: 40, damagePct: -5 },
  bare_walls: { name: 'Bare Walls', gain: 'Every relic offer shows two more to choose from.', price: 'The Spire keeps only 60% of its health.', relicChoices: 2, spireHpPct: 60 },
}
export const VOW_IDS = Object.keys(VOWS) as VowId[]

const rules12 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 12

export const vowOf = (s: RunState): VowDef | null => (s.vow ? VOWS[s.vow] : null)

/** May this run still take a vow? Only before its first wave. */
export function vowOpen(s: RunState): boolean {
  return rules12(s) && !s.stand && !s.vow && s.phase === 'build' && s.wave === s.startWave
}

export function vowOptions(s: RunState): VowId[] {
  let rng = deriveStream(s.seed, 'vows')
  const left = [...VOW_IDS]
  while (left.length > 3) {
    const roll = nextInt(rng, 0, left.length - 1)
    rng = roll.rng
    left.splice(roll.value, 1)
  }
  return left
}

export function takeVow(s: RunState, id: VowId): void {
  const vow = VOWS[id]
  s.vow = id
  s.gold += vow.gold ?? 0
  if (vow.spireHpPct) {
    s.spireMaxHp = Math.max(1, Math.floor((s.spireMaxHp * vow.spireHpPct) / 100))
    s.spireHp = Math.min(s.spireHp, s.spireMaxHp)
  }
}

/** What a cleared wave hands back under Borrowed Gold. */
export function vowDebt(s: RunState): number {
  return s.wavesCleared - s.startWave <= DEBT_WAVES ? (vowOf(s)?.debt ?? 0) : 0
}

/** Does the vow leave no room for another tower of this type? */
export function vowForbids(s: RunState, type: TowerType): boolean {
  const cap = vowOf(s)?.maxFighters
  return cap !== undefined && !TOWERS[type].support && s.towers.filter((t) => !TOWERS[t.type].support).length >= cap
}

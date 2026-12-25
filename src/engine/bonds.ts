import { RELICS } from '../data/content'
import { deriveStream, nextInt } from './rng'
import type { BondId, RelicId, RunState } from './types'

// Rules 16: relics that belong together. A run holding both halves of a bond
// gets something neither relic does alone, so a second relic can be worth
// more than the best one on the table. Bonds are read from what is held:
// trade a half away and its bond goes with it.

export interface BondDef {
  name: string
  relics: readonly [RelicId, RelicId]
  effect: string
}

/** Whatever else it does, each bond held sharpens every tower. */
export const BOND_DAMAGE_PCT = 8
export const LEDGER_BOND_CAP = 100
export const BRINK_HP_PCT = 75
export const HERMITAGE_PCT = 20
export const THUNDER_SLOW_FACTOR = 85
export const THUNDER_SLOW_TICKS = 15
export const WILDFIRE_PCT = 60
export const WILDFIRE_RADIUS = 1200
export const AVALANCHE_RADIUS = 1700

export const BONDS: Record<BondId, BondDef> = {
  splinterstorm: { name: 'Splinterstorm', relics: ['piercing_arrows', 'ricochet_strings'], effect: 'Arrow shots bounce a second time.' },
  wildfire: { name: 'Wildfire', relics: ['heavy_powder', 'cinder_shells'], effect: 'Enemies that fall while burning set others within 1.2 cells alight.' },
  deep_winter: { name: 'Deep Winter', relics: ['winters_grip', 'shatter'], effect: 'Slows last half as long again.' },
  avalanche: { name: 'Avalanche', relics: ['winters_grip', 'shatterheart'], effect: 'Detonations reach 1.7 cells.' },
  rolling_thunder: { name: 'Rolling Thunder', relics: ['overcharge', 'echo_chamber'], effect: 'Tesla hits slow what they touch for half a second.' },
  red_thread: { name: 'The Red Thread', relics: ['keen_sights', 'executioners_seal'], effect: 'No shield stops a critical hit.' },
  midas: { name: 'Midas', relics: ['golden_touch', 'fortune_idol'], effect: 'Lucky kills pay triple.' },
  old_money: { name: 'Old Money', relics: ['mint_condition', 'golden_ledger'], effect: `Interest can reach ⛀${LEDGER_BOND_CAP} a wave.` },
  bedrock: { name: 'Bedrock', relics: ['stoneskin', 'field_medicine'], effect: 'The first enemy to reach the Spire each wave does no harm. Guardians still do.' },
  the_brink: { name: 'The Brink', relics: ['glass_cannon', 'last_stand'], effect: 'Last Stand holds from three quarters health.' },
  hermitage: { name: 'Hermitage', relics: ['lone_sentinel', 'longsight'], effect: `Towers standing alone deal another +${HERMITAGE_PCT}% damage.` },
  high_noon: { name: 'High Noon', relics: ['duelists_oath', 'burning_glass'], effect: 'Lances keep their whole ramp when switching targets.' },
  axe_and_hourglass: { name: 'Axe and Hourglass', relics: ['overclock', 'headsmans_due'], effect: 'Execute is ready again in half the time.' },
}
export const BOND_IDS = Object.keys(BONDS) as BondId[]

export const rules16 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 16

export function bonded(s: RunState, id: BondId): boolean {
  const [a, b] = BONDS[id].relics
  return s.relics.includes(a) && s.relics.includes(b) && rules16(s)
}

export const bondsHeld = (s: RunState): BondId[] => BOND_IDS.filter((id) => bonded(s, id))

export const bondDamagePct = (s: RunState): number => (rules16(s) && s.relics.length > 1 ? BOND_DAMAGE_PCT * bondsHeld(s).length : 0)

/** The other half of a bond, for a relic in it. */
export const partnerIn = (id: BondId, relic: RelicId): RelicId => BONDS[id].relics[BONDS[id].relics[0] === relic ? 1 : 0]

/** The bonds taking this relic would complete. */
export function bondsCompletedBy(s: RunState, relic: RelicId): BondId[] {
  if (!rules16(s) || s.relics.includes(relic)) return []
  return BOND_IDS.filter((id) => BONDS[id].relics.includes(relic) && s.relics.includes(partnerIn(id, relic)))
}

/** A held relic calls to its other half: one offer in three that would show
 *  no way to complete a bond shows one in its last place instead. Read beside
 *  the offer's own draw, so the other cards are the ones that were coming. */
export function callPartner(s: RunState, offer: RelicId[], pool: RelicId[]): RelicId[] {
  if (!rules16(s) || offer.length === 0 || offer.some((r) => bondsCompletedBy(s, r).length > 0)) return offer
  // Sorted by name so the order relics were taken in changes nothing.
  const partners = pool.filter((r) => bondsCompletedBy(s, r).length > 0).sort((a, b) => (RELICS[a].name < RELICS[b].name ? -1 : 1))
  if (partners.length === 0) return offer
  const due = nextInt(deriveStream(`${s.seed}:${s.wave}:${s.relicRerolled ? 1 : 0}`, 'bond'), 1, 3)
  if (due.value !== 1 && s.decree !== 'bond_day') return offer
  return [...offer.slice(0, -1), partners[nextInt(due.rng, 0, partners.length - 1).value]!]
}

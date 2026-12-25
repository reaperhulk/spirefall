import { BOON_IDS, ENEMIES, FIRST_BOONS, RELIC_IDS, RELIC_SEALS, specForTower, type BoonId, type RelicSealId } from '../data/content'
import { BUILD_FAMILIES } from '../data/buildFamilies'
import type { DoctrineId } from '../data/doctrines'
import type { Enemy, MetaState, RelicId, RunState, Tower, TowerType } from './types'
import type { TowerSpecId } from '../data/content'
import { cellCenter, distSq } from './grid'
import { deriveStream, nextInt } from './rng'
import { bossForWave } from './waves'

// Absence is deliberate: saved rules-3/4 runs retain their original semantics.
export const modernRules = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 5
// Rules 6: the incremental layer — depth-scaled spark pay, guardian spoils,
// the sealed relic pool. Rules-5 runs and replays keep their exact outcomes.
export const RULES_VERSION: number = 21
export const rules6 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 6
// Rules 7: correctness fixes that move outcomes. An enemy at 0 hp can no
// longer reach the Spire (an executed or burned one used to walk in), gale haste no longer counts as a slow, a regular relic
// offer never inherits a guardian-spoils flag, and Shatterheart bursts
// land after the kill pass instead of cascading within it.
export const rules7 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 7
// Rules 8: Sappers and Hornbearers march with the horde.
export const rules8 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 8
// Rules 9: Goldbacks, a stray treasure to chase in about one wave in four.
export const rules9 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 9
/** Does a Goldback run with this wave? Settled by the seed, off to the side of
 *  the wave's own draw, so the horde it hides in is the one it would have been. */
export function goldbackDue(s: RunState, wave: number): boolean {
  if (!rules9(s) || wave < ENEMIES.goldback.unlockWave || bossForWave(wave) !== null) return false
  return nextInt(deriveStream(`${s.seed}:${wave}`, 'goldback'), 1, 4).value === 1 || s.decree === 'gilded'
}
// Rules 10: champions (champions.ts).
export const rules10 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 10
// Rules 21: two more champion traits, the Marshal and the Twice-Born.
export const rules21 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 21
// Rules 11: shrines return, with gifts (shrine.ts); five formation and hand relics.
/** 14: endless eases, so it lasts long enough to be fought. */
export const rules14 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 14
export const rules11 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 11
// Rules 12: vows (vows.ts). Rules 13: natives (natives.ts).
// Rules 15: formations (formations.ts). Rules 16: relic bonds (bonds.ts). Rules 17: the peddler (peddler.ts). Rules 18: third paths (mastery.ts). Rules 19: daily decrees (decrees.ts).
// Rules 20: four more wave blessings. Mending is only offered where it can mend.
export function boonPool(s: Pick<RunState, 'rulesVersion' | 'trials' | 'spireHp' | 'spireMaxHp'>): readonly BoonId[] {
  if ((s.rulesVersion ?? 4) < 20) return FIRST_BOONS
  const canMend = s.spireHp < s.spireMaxHp && !s.trials.includes('no_mercy')
  return canMend ? BOON_IDS : BOON_IDS.filter((b) => b !== 'masons')
}
// Slowed, as frost bonuses mean it. Rules 7 excludes gale haste, which
// rides the same timer at a factor above 100.
export const isSlowed = (s: RunState, e: Enemy): boolean => e.slowTicks > 0 && (!rules7(s) || e.slowFactor < 100)
export const GUARDIAN_MILESTONES = [
  { enemy: 'boss', name: 'Gatebreaker', unlock: 'Frostfen', wave: 6 },
  { enemy: 'boss2', name: 'Broodbreaker', unlock: 'Ember Waste', wave: 12 },
  { enemy: 'boss3', name: 'Stormwalker', unlock: 'The Highlands', wave: 18 },
] as const
export type AssaultId = 'iron_column' | 'swift_swarm' | 'sky_raid' | 'night_march' | 'blood_price' | 'second_front'
export interface AssaultDef {
  name: string
  danger: string
  reward: string
  hpPct?: number
  armor?: number
  budgetPct?: number // added to the wave budget
  speedPct?: number
  rangePct?: number // tower range while it lasts
  leakPct?: number // Spire damage per arrival
  relic?: RelicId // granted when it is outlasted
  gold?: (wave: number, ownsRelic: boolean) => number
}
export const ASSAULTS: Record<AssaultId, AssaultDef> = {
  iron_column: { name: 'Iron Column', danger: 'Next three waves: +20% enemy HP and +2 armor.', reward: 'Stoneskin relic (heavy enemies deal 1 less Spire damage); if owned, repair 5 HP.', hpPct: 120, armor: 2, relic: 'stoneskin' },
  swift_swarm: { name: 'Swift Swarm', danger: 'Next three waves: +20% wave budget and +15% enemy speed.', reward: 'A supply cache worth 180 + 12 × the final wave in gold.', budgetPct: 20, speedPct: 115, gold: (wave) => 180 + 12 * wave },
  sky_raid: { name: 'Sky Raid', danger: 'Next three waves: an extra flight of Gale Imps, straight over your maze.', reward: 'Keen Sights relic (+10% critical hit chance); if owned, 200 gold.', relic: 'keen_sights', gold: (_, owned) => (owned ? 200 : 0) },
  night_march: { name: 'Night March', danger: 'Next three waves: darkness falls. Every tower sees 12% less far.', reward: 'Longsight relic (+15% tower range); if owned, 250 gold.', rangePct: 88, relic: 'longsight', gold: (_, owned) => (owned ? 250 : 0) },
  blood_price: { name: 'Blood Price', danger: 'Next three waves: every enemy that arrives does double Spire damage.', reward: '+3 maximum Spire HP, filled at once.', leakPct: 200 },
  second_front: { name: 'Second Front', danger: 'Next three waves: a second gate opens, and one walker in five comes by its road.', reward: 'Every ability and command charge readied, and 260 + 14 × the final wave in gold.', gold: (wave) => 260 + 14 * wave },
}
/** The assault in force on a wave, or null. */
export function assaultOn(s: RunState, wave = s.wave): AssaultDef | null {
  return s.assault && assaultActive(s, wave) ? ASSAULTS[s.assault.id] : null
}
// Three are put forward each time, drawn from the run's own seed
// so a reload cannot reroll them. This shapes the offer only: the engine
// accepts any assault while an offer stands, as replays from before it expect.
export function assaultOptions(s: RunState): AssaultId[] {
  let rng = deriveStream(`${s.seed}:${s.wave}`, 'assaults')
  const left = Object.keys(ASSAULTS) as AssaultId[]
  while (left.length > 3) {
    const roll = nextInt(rng, 0, left.length - 1)
    rng = roll.rng
    left.splice(roll.value, 1)
  }
  return left
}
export function assaultActive(s: RunState, wave = s.wave): boolean {
  return !!s.assault && wave > s.assault.fromWave && wave <= s.assault.untilWave
}
export function bankGuardianMilestones(meta: MetaState, run: RunState): MetaState {
  if (run.stand || run.seed.startsWith('daily-')) return meta
  const earned = GUARDIAN_MILESTONES.filter(m => (run.killsByEnemy[m.enemy] ?? 0) > 0).map(m => m.enemy)
  const previous = meta.guardianMilestones ?? []
  if (earned.every(id => previous.includes(id))) return meta
  return { ...meta, guardianMilestones: [...new Set([...previous, ...earned])] }
}
// Which relic seals the account's record has earned. The ladder check
// mirrors crucibleUnlocked (meta.ts) without importing it, to keep this
// module a leaf.
function earnedSeals(meta: MetaState): RelicSealId[] {
  return RELIC_SEALS.map((seal) => seal.id).filter((id) => {
    if (id === 'victory') return meta.victories > 0
    if (id === 'crucible') return (meta.crucibleUnlocked ?? (meta.victories > 0 ? Math.max(1, meta.cycleVictories) : 0)) >= 2
    return (meta.guardianMilestones ?? []).includes(id)
  })
}
// Broken seals are banked in meta.relicSeals at settle; saves from before
// the field derive them from the record they already carry.
export function brokenSeals(meta: MetaState): RelicSealId[] {
  return meta.relicSeals ?? earnedSeals(meta)
}
export function bankRelicSeals(meta: MetaState): MetaState {
  const banked = brokenSeals(meta)
  const next = [...new Set([...banked, ...earnedSeals(meta)])]
  return next.length === banked.length && meta.relicSeals !== undefined ? meta : { ...meta, relicSeals: next }
}
export function sealedRelics(meta: MetaState): RelicId[] {
  const broken = brokenSeals(meta)
  return RELIC_SEALS.filter((seal) => !broken.includes(seal.id)).flatMap((seal) => seal.relics)
}
// Runs started before these existed never draw them.
const RULES_11_RELICS: RelicId[] = ['lone_sentinel', 'phalanx', 'burning_glass', 'headsmans_due', 'caravan']
// The relics a run can still be offered: unowned and unsealed.
export function relicPool(s: RunState): RelicId[] {
  const sealed = s.sealedRelics ?? []
  return RELIC_IDS.filter((r) => !s.relics.includes(r) && !sealed.includes(r) && (rules11(s) || !RULES_11_RELICS.includes(r)))
}
// Relics whose effect was paid once at pick time (a max-HP cut) can never
// be exchanged away: shedding the relic would keep the price paid or need
// a refund nothing else in the game makes.
export const SWAP_LOCKED_RELICS: RelicId[] = ['glass_cannon', 'golden_touch']
export function swappableRelics(s: RunState): RelicId[] {
  return s.relics.filter((r) => !SWAP_LOCKED_RELICS.includes(r))
}
// A focused reroll needs a family relic that is still on the table.
export function familyRelicsAvailable(s: RunState, doctrine: DoctrineId): RelicId[] {
  const pool = relicPool(s)
  return BUILD_FAMILIES[doctrine].relics.filter((r) => pool.includes(r))
}
export function canSpecialize(s: RunState, t: Tower): boolean {
  return t.spec === null && t.tier >= (modernRules(s) ? 2 : 3)
}
export function specializationCost(s: RunState, t: Tower, id: TowerSpecId): number {
  const base = specForTower(t.type, id)?.cost ?? 0
  // One opening commission per run. Selling the tower cannot restore it.
  return modernRules(s) && s.wave >= 2 && !s.commissionUsed ? Math.min(base, 20) : base
}
export function stormNetwork(s: RunState, tower: Tower): Tower[] {
  const network = [tower]
  for (let i = 0; i < network.length; i++) {
    const source = network[i]!
    for (const other of s.towers) {
      if (other.type !== 'tesla' || network.includes(other)) continue
      if (distSq(cellCenter(source.cell), cellCenter(other.cell)) <= 3500 * 3500) network.push(other)
    }
  }
  return network.sort((a, b) => a.id - b.id)
}
export function isHeavy(type: TowerType): boolean {
  return type === 'cannon' || type === 'sniper' || type === 'lance'
}
export function addFrostBrittleness(s: RunState, enemy: Enemy): void {
  if (modernRules(s) && s.doctrine === 'shatter' && enemy.hp > 0) enemy.frostStacks = Math.min(3, (enemy.frostStacks ?? 0) + 1)
}
export function warSupply(s: RunState): number {
  return modernRules(s) && s.doctrine === 'war_economy' ? s.supply ?? 0 : 0
}
export const TOWER_ROLES: Record<TowerType, string> = {
  arrow: 'Air defense', cannon: 'Crowd breaker', frost: 'Control', tesla: 'Chain damage',
  sniper: 'Elite hunter', mint: 'Income', beacon: 'Support aura', lance: 'Boss damage', spikes: 'Road trap',
}

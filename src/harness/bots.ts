import { canSpecialize, modernRules, specializationCost, swappableRelics } from '../engine/campaign'
import { enhanceCost, EXECUTE_THRESHOLD_PCT, TOWER_SPECS, towerTier, TOWERS } from '../data/content'
import { densestEnemyCell } from '../engine/combat'
import { cellCenter, distSq, sameCell } from '../engine/grid'
import { getRunMap } from '../engine/mapgen'
import type { CataclysmId, Command, RelicId, RunState, Targeting, TowerType } from '../engine/types'
import { buildCandidates, pickBuildCell, pickLaidCell, type PlacementStrategy } from './placement'

// Bots are deterministic pure functions of the state — no randomness, so a
// (seed, bot) pair always produces the same run. Called once per tick; they
// issue at most one command per tick to keep validation simple.
export type Bot = (state: RunState) => Command[]

// Placement geometry lives in placement.ts; re-exported for existing users.
export { buildCandidates } from './placement'

// Does nothing but send waves. The floor of the difficulty envelope.
export const afkBot: Bot = (state) => {
  if (state.phase === 'build') {
    if (state.cataclysmOffer !== null) return [{ type: 'choose_cataclysm', cataclysm: state.cataclysmOffer[0]! }]
    return [{ type: 'start_wave' }]
  }
  return []
}

// Max cheap DPS, no plan: arrow towers until broke, then send the wave.
export const greedyBot: Bot = (state) => {
  if (state.phase !== 'build') return []
  if (state.relicOffer !== null) return [{ type: 'choose_relic', relic: state.relicSpoils ? null : state.relicOffer[0]! }]
  if (state.cataclysmOffer !== null) return [{ type: 'choose_cataclysm', cataclysm: state.cataclysmOffer[0]! }]
  if (state.gold >= TOWERS.arrow.tiers[0].cost) {
    const spot = buildCandidates(state)[0]
    if (spot) return [{ type: 'place_tower', tower: 'arrow', cell: spot }]
  }
  return [{ type: 'start_wave' }]
}

export const RELIC_PRIORITY: RelicId[] = [
  'colossus',
  // Transformative picks are COMP-DEPENDENT: the reference comp leans
  // cannon/sniper, so Cinder Shells and Deadeye slot right below the
  // universal +25%; the rest sit where their tower density justifies.
  'cinder_shells',
  'deadeye_sigil',
  'spark_siphon',
  'glass_cannon',
  'ricochet_strings',
  'last_stand',
  'shatter',
  'piercing_arrows',
  'quickdraw',
  'longsight',
  'keen_sights',
  'executioners_seal',
  'storm_coils',
  'duelists_oath',
  'overcharge',
  'echo_chamber',
  'bounty_banner',
  'fortune_idol',
  'deep_pockets',
  'field_medicine',
  'stoneskin',
  'heavy_powder',
  'winters_grip',
  'overclock',
  'mint_condition',
  'shatterheart',
  'golden_ledger',
  'prism_lens',
  'soul_harvest',
  'golden_touch',
  'phalanx',
  'headsmans_due',
  'caravan',
  'lone_sentinel',
  'burning_glass',
]

// The reference comp is phase-aware: the opening horde is cheap chip fodder
// (arrows shred it, cannons are slow overkill), but armor scales on the hp
// curve, so from the midgame the competent answer leans on cannons and
// snipers — heavy hits barely feel flat reduction, rapid fire bleeds it.
const EARLY_RATIO: Record<TowerType, number> = { arrow: 5, cannon: 2, frost: 1, tesla: 3, sniper: 2, mint: 1, beacon: 1, lance: 0, spikes: 0 }
const LATE_RATIO: Record<TowerType, number> = { arrow: 4, cannon: 4, frost: 1, tesla: 2, sniper: 3, mint: 1, beacon: 1, lance: 0, spikes: 0 }
const HEAVY_META_WAVE = 9 // armor starts to bite; the build plan pivots

// Transformative relics reward building AROUND them — that's their point.
// When the bot owns one, its comp leans toward that relic's tower.
const RELIC_LEAN: Partial<Record<RelicId, TowerType>> = {
  cinder_shells: 'cannon',
  deadeye_sigil: 'sniper',
  ricochet_strings: 'arrow',
  storm_coils: 'tesla',
  shatterheart: 'frost',
  duelists_oath: 'lance',
}

function pickBuildType(state: RunState): TowerType {
  // Early game is all about cheap single-target DPS.
  if (state.wave < 3) return 'arrow'
  // After that, build toward the ratio: pick the available type most below quota.
  const base = state.wave < HEAVY_META_WAVE ? EARLY_RATIO : LATE_RATIO
  let ratio = base
  for (const [relic, type] of Object.entries(RELIC_LEAN) as [RelicId, TowerType][]) {
    if (state.relics.includes(relic)) {
      if (ratio === base) ratio = { ...base }
      ratio[type] += 2
    }
  }
  const counts: Record<TowerType, number> = { arrow: 0, cannon: 0, frost: 0, tesla: 0, sniper: 0, mint: 0, beacon: 0, lance: 0, spikes: 0 }
  for (const t of state.towers) counts[t.type] += 1
  let best: TowerType = 'arrow'
  let bestScore = -Infinity
  for (const type of state.availableTowers) {
    const score = ratio[type] - counts[type] * (10 / ratio[type])
    if (score > bestScore) {
      best = type
      bestScore = score
    }
  }
  return best
}

// Tunable thresholds for the shared bot machinery. The named bots use the
// defaults; the build fuzzer (src/harness/fuzz.ts) searches over them.
export interface BuildKnobs {
  upgradeAtTowers: number // start tier-upgrading once this many towers exist
  // Tier-3 path: one index for every type, or a per-type map (fuzzer).
  specChoice: 0 | 1 | Partial<Record<TowerType, 0 | 1>>
  targetBase: number // desired tower count = base + perWave·wave, capped
  targetPerWave: number
  targetMax: number
  repairDeficit: number // build-phase repair when missing ≥ this much HP...
  repairMinGold: number // ...and holding at least this much gold
  enhanceStrategy: 'cheapest' | TowerType // which tier-3 tower(s) to enhance
  enhanceFocus: 'spread' | 'focus' // spread = cheapest next; focus = max ONE tower out
  placement: PlacementStrategy // where towers go (see placement.ts)
  targeting: Partial<Record<TowerType, Targeting>> | null // per-type mode, null = engine default
  relicPriority: RelicId[]
}

export const DEFAULT_KNOBS: BuildKnobs = {
  upgradeAtTowers: 6,
  specChoice: 0,
  targetBase: 4,
  targetPerWave: 1,
  targetMax: 24,
  repairDeficit: 2,
  repairMinGold: 150,
  enhanceStrategy: 'cheapest',
  enhanceFocus: 'spread',
  placement: 'pathAdjacent',
  targeting: null,
  relicPriority: RELIC_PRIORITY,
}

// Guardian spoils: exchange the lowest-ranked carried relic for the
// best-ranked offer, but only when that is a strict upgrade by the bot's
// own priority list (unlisted relics rank last). Otherwise walk away.
export function spoilsExchange(state: RunState, priority: RelicId[]): Command {
  const rank = (r: RelicId) => (priority.includes(r) ? priority.indexOf(r) : priority.length)
  const best = [...state.relicOffer!].sort((a, b) => rank(a) - rank(b))[0]!
  const worst = [...swappableRelics(state)].sort((a, b) => rank(b) - rank(a))[0]
  if (worst === undefined || rank(best) >= rank(worst)) return { type: 'choose_relic', relic: null }
  return { type: 'choose_relic', relic: best, replace: worst }
}

// Build-phase economy shared by the competent bots: relic pick, tier
// upgrades, expansion via pickType, repairs, then enhancements.
export function buildActions(
  state: RunState,
  pickType: (s: RunState) => TowerType,
  knobs: BuildKnobs = DEFAULT_KNOBS,
): Command[] {
  // Leftover coins from the last wave sit on the field until collected —
  // vacuum them through the build phase so gold is in hand for shopping.
  const collect = collectActions(state)
  if (state.relicOffer !== null) {
    if (state.relicSpoils) return [...collect, spoilsExchange(state, knobs.relicPriority)]
    const pick = knobs.relicPriority.find((r) => state.relicOffer!.includes(r)) ?? state.relicOffer[0]!
    return [...collect, { type: 'choose_relic', relic: pick }]
  }

  // Endless: pick the least-bad doom for a DPS comp — losing tower damage
  // (dampening) hurts most; a chip of max HP (crumbling) hurts least.
  if (state.cataclysmOffer !== null) {
    const leastBad: CataclysmId[] = ['crumbling', 'ironclad', 'surge', 'swarm', 'juggernaut', 'dampening']
    const pick = leastBad.find((c) => state.cataclysmOffer!.includes(c)) ?? state.cataclysmOffer[0]!
    return [...collect, { type: 'choose_cataclysm', cataclysm: pick }]
  }

  // Targeting doctrine first — it's free, one tower per tick.
  if (knobs.targeting) {
    for (const t of state.towers) {
      const want = knobs.targeting[t.type]
      if (want && t.targeting !== want) return [...collect, { type: 'set_targeting', id: t.id, targeting: want }]
    }
  }

  // Once a small killbox exists, tier-2 upgrades beat new tier-1 towers.
  let upgrade: { id: number; cost: number; tier: number } | null = null
  for (const t of state.towers) {
    if (t.tier >= 3) continue
    const cost = towerTier(t.type, (t.tier + 1) as 2 | 3).cost
    if (state.gold >= cost && (upgrade === null || t.tier < upgrade.tier)) {
      upgrade = { id: t.id, cost, tier: t.tier }
    }
  }
  if (upgrade !== null && upgrade.tier === 1 && state.towers.length >= knobs.upgradeAtTowers) {
    return [...collect, { type: 'upgrade_tower', id: upgrade.id }]
  }

  if (modernRules(state) && state.wave >= 2 && !state.commissionUsed) {
    const t = state.towers.find(t => canSpecialize(state, t) && TOWER_SPECS[t.type]?.length)
    if (t) {
      const choice = typeof knobs.specChoice === 'number' ? knobs.specChoice : (knobs.specChoice[t.type] ?? 0)
      const pick = TOWER_SPECS[t.type]![choice]!
      if (state.gold >= specializationCost(state, t, pick.id)) return [...collect, { type: 'specialize_tower', id: t.id, spec: pick.id }]
    }
  }

  const targetTowers = Math.min(knobs.targetBase + state.wave * knobs.targetPerWave, knobs.targetMax)
  if (state.towers.length < targetTowers) {
    const type = pickType(state)
    const cost = towerTier(type, 1).cost
    if (state.gold >= cost) {
      const spot = TOWERS[type].laid ? pickLaidCell(state) : pickBuildCell(state, knobs.placement)
      if (spot) return [...collect, { type: 'place_tower', tower: type, cell: spot }]
    }
  }
  if (upgrade !== null) return [...collect, { type: 'upgrade_tower', id: upgrade.id }]

  // Tier-3 towers commit to a path once the gold is there.
  for (const t of state.towers) {
    if (!canSpecialize(state, t)) continue
    const options = TOWER_SPECS[t.type]
    if (!options) continue
    const choice = typeof knobs.specChoice === 'number' ? knobs.specChoice : (knobs.specChoice[t.type] ?? 0)
    const pick = options[choice]!
    if (state.gold >= specializationCost(state, t, pick.id)) return [...collect, { type: 'specialize_tower', id: t.id, spec: pick.id }]
  }

  // Patch the spire up between waves before banking gold.
  if (state.spireHp <= state.spireMaxHp - knobs.repairDeficit && state.gold >= knobs.repairMinGold) {
    return [...collect, { type: 'repair_spire' }]
  }

  // Everything built and maxed: sink gold into an enhancement. 'spread'
  // feeds whichever eligible tower is cheapest next (round-robins as costs
  // scale); 'focus' always feeds the SAME tower — the most-enhanced one —
  // expressing the max-one-tower-out archetype the spread rule cannot.
  let enhance: { id: number; cost: number; level: number } | null = null
  for (const t of state.towers) {
    if (t.tier !== 3) continue
    if (knobs.enhanceStrategy !== 'cheapest' && t.type !== knobs.enhanceStrategy) continue
    const cost = enhanceCost(t.type, t.enhance)
    const better =
      enhance === null || (knobs.enhanceFocus === 'focus' ? t.enhance > enhance.level : cost < enhance.cost)
    if (better) enhance = { id: t.id, cost, level: t.enhance }
  }
  if (enhance !== null && state.gold >= enhance.cost) return [...collect, { type: 'upgrade_tower', id: enhance.id }]

  // Don't ring the bell with coins still on the ground — the collector
  // teleports, so draining the field costs only a few ticks.
  if (state.coins.length > 0) return collect
  return [{ type: 'start_wave' }]
}

// Wave-phase triage and ability usage shared by the competent bots.
// Perfect vacuum: park the collector on the richest coin each tick. Bots
// play the attention-free ceiling — a human sweeps a cursor; the harness
// teleports one. The gap is the cost of inattention the design intends.
function collectActions(state: RunState): Command[] {
  if (state.coins.length === 0) {
    return state.collectAt !== null ? [{ type: 'set_collect', at: null }] : []
  }
  const richest = state.coins.reduce((a, b) => (a.gold >= b.gold ? a : b))
  return [{ type: 'set_collect', at: { x: richest.pos.x, y: richest.pos.y } }]
}

export function waveActions(state: RunState, waveRepairPct = 50): Command[] {
  const map = getRunMap(state)
  const collect = collectActions(state)
  // Emergency repairs mid-assault — but not in the early game, where gold
  // is better spent on towers than triage.
  if (
    waveRepairPct > 0 &&
    state.wave >= 10 &&
    state.spireHp < (state.spireMaxHp * waveRepairPct) / 100 &&
    state.gold >= 100
  ) {
    return [...collect, { type: 'repair_spire' }]
  }
  const alive = state.enemies.length
  if ((state.abilities['meteor'] ?? 1) === 0 && alive >= 6) {
    const cell = densestEnemyCell(state, 1500)
    if (cell) return [...collect, { type: 'cast_ability', ability: 'meteor', cell }]
  }
  if ((state.abilities['frost_nova'] ?? 1) === 0 && alive >= 5) {
    const spireCenter = cellCenter(map.spire)
    const threats = state.enemies.filter((e) => distSq(e.pos, spireCenter) <= 6000 * 6000)
    if (threats.length >= 5) {
      const nearest = threats.reduce((a, b) => (distSq(a.pos, spireCenter) <= distSq(b.pos, spireCenter) ? a : b))
      const cell = { cx: Math.floor(nearest.pos.x / 1000), cy: Math.floor(nearest.pos.y / 1000) }
      if (!sameCell(cell, map.spire)) return [...collect, { type: 'cast_ability', ability: 'frost_nova', cell }]
    }
  }
  if ((state.abilities['gold_rush'] ?? 1) === 0 && alive >= 10) {
    return [...collect, { type: 'cast_ability', ability: 'gold_rush', cell: map.spawn }]
  }
  if ((state.abilities['bulwark'] ?? 1) === 0 && state.spireHp <= Math.max(2, state.spireMaxHp / 3) && alive >= 4) {
    return [...collect, { type: 'cast_ability', ability: 'bulwark', cell: map.spire }]
  }
  return collect
}

// A competent heuristic player: mixes tower types, upgrades, uses abilities.
// This is the reference point of the balance envelope.
export const balancedBot: Bot = (state) => {
  if (state.phase === 'build') return buildActions(state, pickBuildType)
  if (state.phase === 'wave') return waveActions(state)
  return []
}

// The same competent player as `balanced`, except this one actually PLAYS:
// taps overcharges as they come up, finishes wounded enemies by hand, steers
// the beam at whatever is furthest along, and takes a boon when offered.
//
// It exists because `balanced` — the bot the whole balance envelope is
// written against, and the reference the fuzzer measures overperformance
// from — uses none of those verbs. Measured before this bot existed: zero
// execute income, never beams, never overcharges, never takes a boon. The
// active-play layer shipped AFTER the curve was calibrated, so the yardstick
// was structurally incapable of noticing the power it added, and every
// active-play trim could be waved through as free because intended-play
// numbers never moved. The gap between these two bots at the same spend is
// the size of that blind spot — measure it, do not assume it.
export const activeBot: Bot = (state) => {
  if (state.phase === 'build') {
    const acts = buildActions(state, pickBuildType)
    // First offer, deterministically — this bot measures whether the verbs
    // matter at all, not how well a boon can be drafted.
    if (state.boonOffer !== null) acts.unshift({ type: 'choose_boon', boon: state.boonOffer[0]! })
    return acts
  }
  if (state.phase === 'wave') {
    const acts = waveActions(state)
    let charges = state.commandCharges ?? 3
    for (const t of [...state.towers].sort((a,b) => towerTier(b.type,b.tier).damage - towerTier(a.type,a.tier).damage || a.id-b.id)) {
      if (charges <= 0) break
      if (TOWERS[t.type].support || t.overcharged || (t.overchargeCd ?? 0) > 0) continue
      acts.push({ type: 'overcharge_tower', id: t.id })
      charges -= 1
    }
    if (state.executeCd === 0) {
      const wounded = state.enemies.find(
        (e) => e.hp > 0 && !e.phased && e.hp * 100 <= e.maxHp * EXECUTE_THRESHOLD_PCT,
      )
      if (wounded) acts.push({ type: 'execute_enemy', id: wounded.id })
    }
    // The spire sits on the right edge, so the enemy deepest along x is the
    // one about to arrive — beam that. Release while overheated so the barrel
    // vents instead of sitting locked.
    const targets = state.enemies.filter((e) => e.hp > 0 && !e.phased)
    if (state.beamOverheated || targets.length === 0) {
      if (state.beamTarget !== null) acts.push({ type: 'set_beam', target: null })
    } else {
      const lead = targets.reduce((a, b) => (a.pos.x >= b.pos.x ? a : b))
      acts.push({ type: 'set_beam', target: { x: lead.pos.x, y: lead.pos.y } })
    }
    return acts
  }
  return []
}

// The degenerate strategy a playtester actually won with: nothing but arrow
// towers, buffed by meta damage and gold. Scaling shields exist to kill it —
// the balance envelope pins this bot as a LOSER at any realistic spark depth.
export const arrowOnlyBot: Bot = (state) => {
  if (state.phase === 'build') return buildActions(state, () => 'arrow')
  if (state.phase === 'wave') return waveActions(state)
  return []
}

// One deliberate action every 400ms. Rotation prevents collector/beam
// updates from starving abilities; no superhuman all-towers-in-one-tick input.
export const attentionBot: Bot = (state) => {
  if (state.tick % 12 !== 0) return []
  const options = activeBot(state)
  if (options.length === 0) return []
  if (state.phase === 'build') return options.slice(0, 1)
  return [options[Math.floor(state.tick / 12) % options.length]!]
}

export const BOTS = { afk: afkBot, greedy: greedyBot, balanced: balancedBot, active: activeBot, attention: attentionBot, arrowOnly: arrowOnlyBot } as const
export type BotName = keyof typeof BOTS

import { countTowerWaves, mastered, MASTERY_TOWERS } from './mastery'
import { bringNemesis, nemesisAfter, nemesisSparks } from './nemesis'
import { decreeFor, layDown } from './decrees'
import { standFor, takeStand } from './stands'
import { towerName } from '../data/towerNames'
import { bankGuardianMilestones, bankRelicSeals, RULES_VERSION, sealedRelics } from './campaign'
import { COMMAND_CHARGES } from '../data/doctrines'
import {
  BASE_WAVE_BUDGET,
  CRUCIBLE_MAX_RANK,
  COLLECT_RADIUS_BASE,
  META_MAGNET_RADIUS_PER_LEVEL,
  META_SPIRE_MAGNET_RADIUS_PER_LEVEL,
  hpGrowthPct,
  STARTING_GOLD,
  STARTING_SPIRE_HP,
  TRIAL_FAMINE_GOLD_PCT,
  TRIALS,
  WAVE_BUDGET_GROWTH_PCT,
  WAVE_CLEAR_GOLD_BASE,
  WAVE_CLEAR_GOLD_PER_WAVE,
  RELIC_WAVE_INTERVAL,
  FIRST_BOONS,
} from '../data/content'
import { BIOME_IDS, unlockedBiomes, type BiomeId } from '../data/biomes'
import {
  branchNodes,
  BRANCH_GATES,
  BRANCH_NAMES,
  DAMAGE_NODE_IDS,
  keystoneRivals,
  KEYSTONE_BASTION_DAMAGE_PCT,
  KEYSTONE_BASTION_HP,
  KEYSTONE_GLASSFORGE_EDGE_BOOST_PCT,
  KEYSTONE_GLASSFORGE_HP_LOSS_PCT,
  META_CRIT_CHANCE_PCT_PER_LEVEL,
  META_EXECUTE_CD_PCT_PER_LEVEL,
  META_GOLD_INCOME_PCT_PER_LEVEL,
  META_OVERCHARGE_CD_PCT_PER_LEVEL,
  META_SPARK_GAIN_PCT_PER_LEVEL,
  META_SPIRE_HP_PER_LEVEL,
  META_STARTING_GOLD_PER_LEVEL,
  META_TOWER_DAMAGE_PCT_PER_LEVEL,
  META_VETERAN_DAMAGE_PCT_PER_LEVEL,
  META_WAVE_SKIP_PER_LEVEL,
  metaNode,
  sparksSpentOn,
  type MetaBranch,
  type MetaUpgradeId,
} from '../data/metaTree'
import { ACHIEVEMENTS } from '../data/achievements'
import {
  EMBER_ABILITY_CD_PCT_PER_LEVEL,
  EMBER_REPAIR_CASTS_PER_LEVEL,
  EMBER_DAMAGE_PCT_PER_LEVEL,
  EMBER_GOLD_PCT_PER_LEVEL,
  ASCEND_KEEP_PCT,
  EMBER_LEGACY_KEEP_PCT_PER_LEVEL,
  EMBER_SPARKS_PER_ASH,
  EMBERS_PER_VICTORY,
  EMBER_SPARK_PCT_PER_LEVEL,
  EMBER_SPIRE_HP_PER_LEVEL,
  emberNode,
  type EmberUpgradeId,
} from '../data/emberTree'
import { RAMPART_CONTRACTS } from './rampart'
import { fulfilledContracts, STANDARD_CONTRACTS, refreshContracts, standingContracts } from './contracts'
import { deriveStream, nextInt } from './rng'
import { drawBoonOffer } from './waves'
import type { AbilityId, MetaState, RunState, RunSummary, TowerType, TrialId } from './types'

export function createMeta(): MetaState {
  return {
    schemaVersion: 1,
    sparks: 0,
    totalSparks: 0,
    runs: 0,
    victories: 0,
    cycleVictories: 0,
    embers: 0,
    ascensions: 0,
    upgrades: {},
    emberUpgrades: {},
    bestWave: 0,
    bestWaveByMap: {},
    lifetimeKills: 0,
    achievements: [],
    history: [],
  }
}

// Keep the recent-run ledger small enough to live in the save forever.
export const HISTORY_LIMIT = 12

// --- Ascension: the prestige layer above the Spire Tree -------------------

export function emberLevel(meta: MetaState, id: EmberUpgradeId): number {
  return meta.emberUpgrades[id] ?? 0
}

export function emberUpgradeCost(meta: MetaState, id: EmberUpgradeId): number | null {
  const node = emberNode(id)
  const level = emberLevel(meta, id)
  if (level >= node.maxLevel) return null
  return node.costs[level]!
}

export function buyEmberUpgrade(meta: MetaState, id: EmberUpgradeId): { meta: MetaState; ok: boolean } {
  const cost = emberUpgradeCost(meta, id)
  if (cost === null || meta.embers < cost) return { meta, ok: false }
  return {
    meta: {
      ...meta,
      embers: meta.embers - cost,
      emberUpgrades: { ...meta.emberUpgrades, [id]: emberLevel(meta, id) + 1 },
    },
    ok: true,
  }
}

export function canAscend(meta: MetaState): boolean {
  return meta.cycleVictories > 0
}

// Each ascension pays 1 Ember, plus what this cycle's victories banked (1 +
// the Crucible rank each was won at), plus one per EMBER_SPARKS_PER_ASH
// Sparks the cycle earned. Winning at higher ranks before ascending is a
// real strategy; so is a long cycle.
export function emberGainOnAscend(meta: MetaState): number {
  return 1 + (meta.cycleEmbers ?? meta.cycleVictories) + Math.floor((meta.cycleSparks ?? 0) / EMBER_SPARKS_PER_ASH)
}

function isStatUpgrade(id: string): boolean {
  return !id.startsWith('unlock_')
}

// What an ascension burns (stat upgrades plus the bank) and keeps as the
// next cycle's head start.
export function ascensionSparksKept(meta: MetaState): number {
  let burned = meta.sparks
  for (const [id, level] of Object.entries(meta.upgrades)) {
    if (isStatUpgrade(id)) burned += sparksSpentOn(id as MetaUpgradeId, level)
  }
  const keepPct = ASCEND_KEEP_PCT + emberLevel(meta, 'ashen_legacy') * EMBER_LEGACY_KEEP_PCT_PER_LEVEL
  return Math.floor((burned * keepPct) / 100)
}

// Burn the Spire Tree down for Embers. Stat upgrades and banked sparks are
// wiped, a share of them returns as banked Sparks; unlocks, ember upgrades,
// the Crucible ladder, lifetime stats, and the Ember Tree stay.
export function ascend(meta: MetaState): MetaState {
  if (!canAscend(meta)) return meta
  return {
    ...meta,
    sparks: ascensionSparksKept(meta),
    upgrades: Object.fromEntries(Object.entries(meta.upgrades).filter(([id]) => !isStatUpgrade(id))),
    cycleVictories: 0,
    cycleEmbers: 0,
    cycleSparks: 0,
    embers: meta.embers + emberGainOnAscend(meta),
    ascensions: meta.ascensions + 1,
  }
}

// The Embers an ascension would pay once a live, already-won run is banked:
// the victory's rank-scaled Embers plus the Sparks it would settle for.
export function emberGainAfterVictory(meta: MetaState, run: RunState, sparks: number): number {
  return emberGainOnAscend({
    ...meta,
    cycleEmbers: (meta.cycleEmbers ?? meta.cycleVictories) + EMBERS_PER_VICTORY + run.crucible,
    cycleSparks: (meta.cycleSparks ?? 0) + sparks,
  })
}

// --- The Crucible ladder ---------------------------------------------------

// Highest rank a run may be started at. Saves from before the ladder earned
// their ranks one victory at a time; honor what they reached.
export function crucibleUnlocked(meta: MetaState): number {
  const earned = meta.crucibleUnlocked ?? (meta.victories > 0 ? Math.max(1, meta.cycleVictories) : 0)
  return Math.min(CRUCIBLE_MAX_RANK, earned)
}

export function chosenCrucible(meta: MetaState): number {
  return Math.max(0, Math.min(meta.crucibleRank ?? 0, crucibleUnlocked(meta)))
}

export function setCrucibleRank(meta: MetaState, rank: number): MetaState {
  const clamped = Math.max(0, Math.min(Math.floor(rank), crucibleUnlocked(meta)))
  return { ...meta, crucibleRank: clamped }
}

export function metaLevel(meta: MetaState, id: MetaUpgradeId): number {
  return meta.upgrades[id] ?? 0
}

export function metaUpgradeCost(meta: MetaState, id: MetaUpgradeId): number | null {
  const node = metaNode(id)
  const level = metaLevel(meta, id)
  if (level >= node.maxLevel) return null
  return node.costs[level]!
}

// Sparks already sunk into a branch. This is what gates measure — spend
// inside a branch and its next tier opens — so it counts LEVELS BOUGHT, not
// sparks earned, and a keystone you later respec stops counting the moment
// it is refunded.
export function branchSpend(meta: MetaState, branch: MetaBranch): number {
  let total = 0
  for (const node of branchNodes(branch)) total += sparksSpentOn(node.id, metaLevel(meta, node.id))
  return total
}

// A node is reachable when its branch gate is paid. Tier 1 is always open.
export function isNodeUnlocked(meta: MetaState, id: MetaUpgradeId): boolean {
  const node = metaNode(id)
  return branchSpend(meta, node.branch) >= BRANCH_GATES[node.tier]
}

// The keystone (if any) already taken in this node's exclusive group.
export function keystoneConflict(meta: MetaState, id: MetaUpgradeId): MetaUpgradeId | null {
  for (const rival of keystoneRivals(id)) {
    if (metaLevel(meta, rival) > 0) return rival
  }
  return null
}

export function buyMetaUpgrade(meta: MetaState, id: MetaUpgradeId): { meta: MetaState; ok: boolean; reason: string } {
  const cost = metaUpgradeCost(meta, id)
  if (cost === null) return { meta, ok: false, reason: 'already at max level' }
  if (!isNodeUnlocked(meta, id)) {
    const node = metaNode(id)
    const short = BRANCH_GATES[node.tier] - branchSpend(meta, node.branch)
    return { meta, ok: false, reason: `spend ✦${short} more in ${BRANCH_NAMES[node.branch]} to open this tier` }
  }
  const rival = keystoneConflict(meta, id)
  if (rival !== null) return { meta, ok: false, reason: `${metaNode(rival).name} is taken — respec it first` }
  if (meta.sparks < cost) return { meta, ok: false, reason: 'not enough sparks' }
  return {
    meta: {
      ...meta,
      sparks: meta.sparks - cost,
      upgrades: { ...meta.upgrades, [id]: metaLevel(meta, id) + 1 },
    },
    ok: true,
    reason: '',
  }
}

// Keystones — and ONLY keystones — can be handed back, in full, for free.
// A keystone carries a real downside, and a permanent purchase that makes
// you weaker is the worst thing this game can do to a player (Ashen Road,
// iteration 210). Veins and gates stay permanent: the grind still compounds.
export function respecKeystone(meta: MetaState, id: MetaUpgradeId): { meta: MetaState; ok: boolean; reason: string } {
  const node = metaNode(id)
  if (node.keystone !== true) return { meta, ok: false, reason: 'only keystones can be respecced' }
  const level = metaLevel(meta, id)
  if (level === 0) return { meta, ok: false, reason: 'not taken' }
  const upgrades = { ...meta.upgrades }
  delete upgrades[id]
  return {
    meta: { ...meta, sparks: meta.sparks + sparksSpentOn(id, level), upgrades },
    ok: true,
    reason: '',
  }
}

// Per-battlefield bests: generated runs key by biome, legacy runs by map id.
function bestKey(run: RunState): string {
  return run.mapSeed !== '' ? run.biome : String(run.mapId)
}

export function honedEdgeDamagePct(meta: MetaState): number {
  return DAMAGE_NODE_IDS.reduce((sum, id) => sum + metaLevel(meta, id), 0) * META_TOWER_DAMAGE_PCT_PER_LEVEL
}

// Amplify earned Iron damage, not the base tower or relic bonuses. Keeping
// this in the initial snapshot preserves recorded runs across tree tuning.
export function glassforgeDamageBonus(meta: MetaState): number {
  return Math.floor(honedEdgeDamagePct(meta) * KEYSTONE_GLASSFORGE_EDGE_BOOST_PCT / 100)
}

// Snapshot the meta tree into a fresh run. The run never reads meta again.
// mapId, when valid, overrides the seed's map roll — player map choice. The
// roll still always happens, so a chosen map never shifts the other streams.
// trials are opt-in handicaps: their effects apply here (spire, gold) or at
// spawn time (enemy stats), and computeSparks pays their bonus.
export function createRun(meta: MetaState, seed: string, biome?: BiomeId, trials?: TrialId[], crucible?: number): RunState {
  // Captured before a daily swaps in its shared meta: the frontier is yours.
  const frontierWave = meta.bestWave
  // Dailies are a shared ruleset: rank 0 for everyone. Otherwise the rank is
  // the requested one (rematch) or the account's chosen one, never above
  // what the ladder has unlocked.
  const crucibleRank = seed.startsWith('daily-') || standFor(seed)
    ? 0
    : Math.max(0, Math.min(crucible ?? chosenCrucible(meta), crucibleUnlocked(meta)))
  // A stand is the same battle for every account: nothing brought in.
  if (standFor(seed)) {
    meta = createMeta()
    trials = []
    crucible = 0
  }
  if (seed.startsWith('daily-')) {
    // One challenge ruleset across accounts. The saved personal meta is never mutated.
    meta = { ...createMeta(), upgrades: { tower_damage: 8, tower_damage_2: 8, spire_hp: 6, starting_gold: 4, gold_income: 4, crit_chance: 3, magnet_reach: 2, steady_aim: 2, quick_hands: 2, unlock_tesla: 1, unlock_lance: 1, unlock_mint: 1, unlock_beacon: 1, unlock_bulwark: 1, unlock_gold_rush: 1 } }
    biome = undefined
    trials = []
  }
  // Biome roll: dailies share one roll across every player (a shared seed
  // means a shared battlefield); normal runs draw from UNLOCKED biomes. An
  // explicit biome (picker, harness, tests) overrides the roll — the roll
  // still always happens, so a chosen biome never shifts the other streams.
  const pool = seed.startsWith('daily-') ? BIOME_IDS : unlockedBiomes(meta)
  // The Riftlands came later and rolls apart from the first four, one run in
  // five: a seed that does not land on it keeps the battlefield it always had.
  const settled = pool.filter((b) => b !== 'riftlands' && b !== 'shore' && b !== 'barrows')
  const biomeRoll = nextInt(deriveStream(seed, 'map'), 0, settled.length - 1)
  const riftRoll = nextInt(deriveStream(seed, 'map-rift'), 1, 5)
  const tideRoll = nextInt(deriveStream(seed, 'map-tide'), 1, 6)
  const barrowRoll = nextInt(deriveStream(seed, 'map-barrow'), 1, 7)
  const rolled = pool.includes('barrows') && barrowRoll.value === 1 ? 'barrows' : pool.includes('shore') && tideRoll.value === 1 ? 'shore' : pool.includes('riftlands') && riftRoll.value === 1 ? 'riftlands' : settled[biomeRoll.value]!
  const chosenBiome = biome !== undefined && BIOME_IDS.includes(biome) ? biome : rolled
  const chosenTrials = [...new Set((trials ?? []).filter((t) => Object.prototype.hasOwnProperty.call(TRIALS, t)))]

  const availableTowers: TowerType[] = ['arrow', 'cannon', 'frost', 'sniper', 'spikes']
  if (metaLevel(meta, 'unlock_tesla') > 0) availableTowers.push('tesla')
  if (metaLevel(meta, 'unlock_mint') > 0) availableTowers.push('mint')
  if (metaLevel(meta, 'unlock_beacon') > 0) availableTowers.push('beacon')
  if (metaLevel(meta, 'unlock_lance') > 0) availableTowers.push('lance')

  const abilities: Record<string, number> = { meteor: 0, frost_nova: 0 }
  if (metaLevel(meta, 'unlock_gold_rush') > 0) abilities['gold_rush' satisfies AbilityId] = 0
  if (metaLevel(meta, 'unlock_bulwark') > 0) abilities['bulwark' satisfies AbilityId] = 0
  if ((meta.contractsKept ?? 0) >= STANDARD_CONTRACTS) abilities['battle_standard' satisfies AbilityId] = 0
  if ((meta.contractsKept ?? 0) >= RAMPART_CONTRACTS) abilities['rampart' satisfies AbilityId] = 0

  let spireHp =
    STARTING_SPIRE_HP +
    metaLevel(meta, 'spire_hp') * META_SPIRE_HP_PER_LEVEL +
    emberLevel(meta, 'eternal_core') * EMBER_SPIRE_HP_PER_LEVEL +
    (metaLevel(meta, 'ks_bastion') > 0 ? KEYSTONE_BASTION_HP : 0)
  // Glassforge trades wall for teeth. Applied BEFORE the Glass Spire trial so
  // the two stack multiplicatively rather than racing to floor each other.
  if (metaLevel(meta, 'ks_glassforge') > 0) {
    spireHp = Math.max(1, Math.floor((spireHp * (100 - KEYSTONE_GLASSFORGE_HP_LOSS_PCT)) / 100))
  }
  if (chosenTrials.includes('glass_spire')) spireHp = Math.max(1, Math.floor(spireHp / 2))

  // Ashen Road: start further in, with the gold those waves would roughly
  // have paid (clear income plus ~a third of each wave's budget in bounties)
  // AND the relic offers they would have made — see relicDebt below.
  const startWave = metaLevel(meta, 'wave_skip') * META_WAVE_SKIP_PER_LEVEL
  let waveBudget = 0
  let hpScalePct = 100
  let catchUpGold = 0
  for (let w = 1; w <= startWave; w++) {
    waveBudget = w === 1 ? BASE_WAVE_BUDGET : Math.floor((waveBudget * WAVE_BUDGET_GROWTH_PCT) / 100)
    if (w > 1) hpScalePct = Math.floor((hpScalePct * hpGrowthPct(w)) / 100)
    // budget/3 since the consolidation rebalance (was /4): skipping drops a
    // bare board into waves of tanky SINGLES, which punish an undeveloped
    // defense far harder than the old chaff floods did — the catch-up
    // bankroll has to buy a real opening army, not a picket.
    catchUpGold += WAVE_CLEAR_GOLD_BASE + w * WAVE_CLEAR_GOLD_PER_WAVE + Math.floor(waveBudget / 3)
  }

  const masteries = seed.startsWith('daily-') ? [...MASTERY_TOWERS] : mastered(meta)
  const firstBoons = drawBoonOffer(deriveStream(seed, 'boons'), FIRST_BOONS) // a run opens on the four everybody knows

  const run: RunState = {
    schemaVersion: 1,
    seed,
    tick: 0,
    phase: 'build',
    rng: {
      waves: deriveStream(seed, 'waves'),
      combat: deriveStream(seed, 'combat'),
      relics: deriveStream(seed, 'relics'),
      boons: firstBoons.rng,
    },
    mapId: 0, // legacy field; generated runs resolve through (biome, mapSeed)
    biome: chosenBiome,
    mapSeed: seed,
    layoutVersion: 3,
    rulesVersion: RULES_VERSION,
    frontierWave,
    // Dailies are a shared ruleset: the whole relic table for everyone.
    sealedRelics: seed.startsWith('daily-') ? [] : sealedRelics(meta),
    // The same for everyone on a daily: every path.
    ...(masteries.length > 0 ? { masteries } : {}),
    commissionUsed: false,
    bountyRemainder: 0,
    supply: 0,
    assault: null,
    assaultOffer: false,
    shrine: null,
    leaks: [],
    wave: startWave,
    startWave,
    wavesCleared: startWave,
    kills: 0,
    gold: STARTING_GOLD + metaLevel(meta, 'starting_gold') * META_STARTING_GOLD_PER_LEVEL + Math.floor(catchUpGold * 125 / 100) + (metaLevel(meta, 'ks_treasury') ? 150 : 0),
    spireHp,
    spireMaxHp: spireHp,
    waveBudget,
    hpScalePct,
    nextEntityId: 1,
    towers: [],
    enemies: [],
    pendingSpawns: [],
    abilities,
    goldRushTicks: 0,
    bulwarkTicks: 0,
    relics: [],
    relicOffer: null,
    // Every relic offer the skipped waves would have made is still owed. This
    // was the node's real cost and it was mispriced: measured at 20k sparks,
    // level 5 (start wave 11, two offers missed) dropped the win rate from
    // 10/16 to 1/16, and handing those two relics back restored it to 7/16.
    // Gold was never the binding loss — tripling the catch-up bankroll moved
    // the win rate not at all.
    relicDebt: Math.floor(startWave / RELIC_WAVE_INTERVAL),
    relicRerolled: false,
    cataclysmOffer: null,
    // The first offer is on the table before wave 1 — a decision from the
    // opening bell. Skipping is always free; start_wave never gates on it.
    boonOffer: firstBoons.offer,
    activeBoon: null,
    doctrine: null,
    commandCharges: COMMAND_CHARGES + metaLevel(meta, 'deep_reserves'),
    commandRecharge: 0,
    executeCd: 0,
    coins: [],
    collectAt: null,
    beamTarget: null,
    beamHeat: 0,
    beamOverheated: false,
    availableTowers,
    activeAffix: null,
    cataclysms: [],
    trials: chosenTrials,
    crucible: crucibleRank,
    damageByTower: {},
    hpByWave: [],
    repairsThisWave: 0,
    killsByEnemy: {},
    maxRampStacks: 0,
    combo: 0,
    comboTicks: 0,
    bestCombo: 0,
    victoryClaimed: false,
    mods: {
      // Honed Edge is three veins across three tiers, so damage sums over
      // all of them (DAMAGE_NODE_IDS is derived, never a restated list), plus
      // whichever Iron keystone is held.
      damagePct:
        honedEdgeDamagePct(meta) +
        (metaLevel(meta, 'ks_glassforge') > 0 ? glassforgeDamageBonus(meta) : 0) -
        (metaLevel(meta, 'ks_bastion') > 0 ? KEYSTONE_BASTION_DAMAGE_PCT : 0) +
        emberLevel(meta, 'kindled_arsenal') * EMBER_DAMAGE_PCT_PER_LEVEL - (metaLevel(meta, 'ks_patron') ? 10 : 0),
      goldPct:
        metaLevel(meta, 'gold_income') * META_GOLD_INCOME_PCT_PER_LEVEL +
        emberLevel(meta, 'molten_vaults') * EMBER_GOLD_PCT_PER_LEVEL +
        (chosenTrials.includes('famine') ? TRIAL_FAMINE_GOLD_PCT : 0) + (metaLevel(meta, 'ks_patron') ? 25 : 0) - (metaLevel(meta, 'ks_treasury') ? 15 : 0),
      sparkPct:
        metaLevel(meta, 'spark_gain') * META_SPARK_GAIN_PCT_PER_LEVEL +
        emberLevel(meta, 'ember_memory') * EMBER_SPARK_PCT_PER_LEVEL,
      critChancePct: metaLevel(meta, 'crit_chance') * META_CRIT_CHANCE_PCT_PER_LEVEL,
      abilityCdPct: emberLevel(meta, 'swift_sigils') * EMBER_ABILITY_CD_PCT_PER_LEVEL,
      repairCasts: emberLevel(meta, 'ember_crews') * EMBER_REPAIR_CASTS_PER_LEVEL,
      collectRadius: COLLECT_RADIUS_BASE + metaLevel(meta, 'magnet_reach') * META_MAGNET_RADIUS_PER_LEVEL,
      autoCollectRadius: metaLevel(meta, 'spire_magnet') * META_SPIRE_MAGNET_RADIUS_PER_LEVEL,
      // Ash: the verbs the game teaches finally have somewhere to grow.
      executeCdPct: metaLevel(meta, 'quick_hands') * META_EXECUTE_CD_PCT_PER_LEVEL + (metaLevel(meta, 'ks_executioner') ? 20 : 0) - (metaLevel(meta, 'ks_conductor') ? 15 : 0),
      overchargeCdPct: metaLevel(meta, 'steady_aim') * META_OVERCHARGE_CD_PCT_PER_LEVEL + (metaLevel(meta, 'ks_conductor') ? 20 : 0) - (metaLevel(meta, 'ks_executioner') ? 15 : 0),
      veteranDamagePct: metaLevel(meta, 'battle_hardened') * META_VETERAN_DAMAGE_PCT_PER_LEVEL,
      relicChoices: metaLevel(meta, 'relic_cartography'),
      bonusCharges: metaLevel(meta, 'deep_reserves'),
    },
    sparksEarned: 0,
  }
  const stand = standFor(seed)
  if (stand) return takeStand(run, stand)
  const decree = decreeFor(seed)
  if (decree) return layDown(run, decree)
  return bringNemesis(run, meta)
}

// Bank a finished run's Sparks into the meta state.
export function settleRun(meta: MetaState, run: RunState): { meta: MetaState; summary: RunSummary } {
  if (run.phase !== 'defeat' && run.phase !== 'victory') {
    throw new Error(`settleRun: run is not over (phase=${run.phase})`)
  }
  meta = bankGuardianMilestones(meta, run)
  // Achievements: first run to satisfy a predicate earns its spark bounty.
  const unlocked = ACHIEVEMENTS.filter((a) => !meta.achievements.includes(a.id) && a.earned(run, meta)).map(
    (a) => ({ id: a.id, name: a.name, sparks: a.sparks }),
  )
  const contracts = fulfilledContracts(meta, run)
  const avenged = run.nemesis?.slain ? { name: run.nemesis.name, sparks: nemesisSparks(run.nemesis) } : undefined
  const bounty = [...unlocked, ...contracts, ...(avenged ? [avenged] : [])].reduce((sum, a) => sum + a.sparks, 0)
  const storied = run.towers.map((t) => ({ type: t.type, name: towerName(run.seed, t) ?? '', kills: t.kills, biome: run.biome }))
    .filter((t) => t.name !== '' && t.kills > 0)
  const finest = storied.length > 0 ? storied.reduce((a, b) => (b.kills > a.kills ? b : a)) : undefined
  const summary: RunSummary = {
    ...(finest ? { finest } : {}),
    ...(avenged ? { avenged } : {}),
    outcome: run.phase,
    seed: run.seed,
    biome: run.biome,
    crucible: run.crucible,
    wavesCleared: run.wavesCleared,
    kills: run.kills,
    sparks: run.sparksEarned + bounty,
    damageByTower: { ...run.damageByTower },
    killsByEnemy: { ...run.killsByEnemy },
    leaks: (run.leaks ?? []).map(leak => ({ ...leak })),
    bestCombo: run.bestCombo,
    hpByWave: [...run.hpByWave],
    trials: [...run.trials],
    ...(run.vow ? { vow: run.vow } : {}),
    relics: [...run.relics],
    cataclysms: [...run.cataclysms],
    unlocked,
    contracts,
  }
  // A daily plays a shared, boosted preset account with every relic
  // unsealed: its Sparks and history are yours, but it cannot climb your
  // ladder, count toward ascension, break seals or move your frontier.
  const daily = run.seed.startsWith('daily-')
  const won = run.phase === 'victory' && !daily ? 1 : 0
  const record = daily ? 0 : summary.wavesCleared
  const settled: MetaState = {
    ...meta,
    sparks: meta.sparks + summary.sparks,
    totalSparks: meta.totalSparks + summary.sparks,
    runs: meta.runs + 1,
    victories: meta.victories + won,
    cycleVictories: meta.cycleVictories + won,
    cycleEmbers: (meta.cycleEmbers ?? meta.cycleVictories) + won * (EMBERS_PER_VICTORY + run.crucible),
    cycleSparks: (meta.cycleSparks ?? 0) + summary.sparks,
    // A win at rank r opens rank r + 1. The ladder is lifetime.
    crucibleUnlocked: Math.min(CRUCIBLE_MAX_RANK, Math.max(crucibleUnlocked(meta), won ? run.crucible + 1 : 0)),
    bestWave: Math.max(meta.bestWave, record),
    bestWaveByMap:
      record > (meta.bestWaveByMap[bestKey(run)] ?? 0)
        ? { ...meta.bestWaveByMap, [bestKey(run)]: record }
        : meta.bestWaveByMap,
    achievements: [...meta.achievements, ...unlocked.map((a) => a.id)],
    lifetimeKills: meta.lifetimeKills + summary.kills,
    towerWaves: countTowerWaves(meta, run),
    ...(finest && finest.kills > (meta.finestTower?.kills ?? 0) ? { finestTower: finest } : {}),
    history: [
      {
        outcome: summary.outcome,
        wavesCleared: summary.wavesCleared,
        kills: summary.kills,
        sparks: summary.sparks,
        biome: summary.biome,
        crucible: summary.crucible,
      },
      ...meta.history,
    ].slice(0, HISTORY_LIMIT),
  }
  // The grudge: settled, kept or newly earned.
  if (!daily && !run.stand) {
    const grudge = nemesisAfter(meta, run)
    if (grudge) {
      settled.nemesis = grudge
      if (run.phase === 'defeat' && grudge !== meta.nemesis) summary.grudge = grudge
    } else delete settled.nemesis
  }
  const known = mastered(meta)
  const opened = mastered(settled).filter((t) => !known.includes(t))
  if (opened.length > 0) summary.mastered = opened
  return {
    // Seals break on the record this run just wrote: guardians, a first
    // victory, a win at Crucible rank 1.
    meta: refreshContracts(bankRelicSeals(settled), standingContracts(meta), contracts),
    summary,
  }
}

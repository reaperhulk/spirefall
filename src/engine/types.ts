import type { AssaultId } from './campaign'
import type { FormationId } from './formations'
import type { DoctrineId } from '../data/doctrines'
import type { BiomeId } from '../data/biomes'
import type { BoonId, RelicSealId, TowerSpecId } from '../data/content'
import type { Rng } from './rng'

// RunState is the entire simulation. It must stay plain JSON data: no classes,
// Maps, functions, or undefined holes. JSON round-tripping mid-run is lossless
// (determinism.test.ts proves it).

export type Phase = 'build' | 'wave' | 'defeat' | 'victory'
export type TowerType = 'arrow' | 'cannon' | 'frost' | 'tesla' | 'sniper' | 'mint' | 'beacon' | 'lance' | 'spikes'
export type Targeting = 'first' | 'last' | 'strongest' | 'weakest' | 'nearest' | 'elites'
export type EnemyType =
  | 'runner'
  | 'swarmling'
  | 'brute'
  | 'shieldbearer'
  | 'flier'
  | 'healer'
  | 'splitter'
  | 'splitling'
  | 'wraith'
  | 'carrier'
  | 'sapper'
  | 'herald'
  | 'goldback'
  | 'thornhog'
  | 'rimestrider'
  | 'slagback'
  | 'cliff_ram'
  | 'riftshade'
  | 'shellback'
  | 'wight'
  | 'boss'
  | 'boss2'
  | 'boss3'
  | 'boss4'
  | 'boss5'
  | 'boss6'
  | 'boss_final'
export type AbilityId = 'meteor' | 'frost_nova' | 'gold_rush' | 'bulwark' | 'battle_standard' | 'rampart'
export type RelicId =
  | 'piercing_arrows'
  | 'heavy_powder'
  | 'winters_grip'
  | 'golden_touch'
  | 'overcharge'
  | 'spark_siphon'
  | 'glass_cannon'
  | 'overclock'
  | 'bounty_banner'
  | 'mint_condition'
  | 'stoneskin'
  | 'keen_sights'
  | 'executioners_seal'
  | 'fortune_idol'
  | 'quickdraw'
  | 'longsight'
  | 'field_medicine'
  | 'deep_pockets'
  | 'echo_chamber'
  | 'lone_sentinel'
  | 'phalanx'
  | 'burning_glass'
  | 'headsmans_due'
  | 'caravan'
  | 'colossus'
  | 'last_stand'
  | 'shatter'
  | 'soul_harvest'
  | 'ricochet_strings'
  | 'cinder_shells'
  | 'shatterheart'
  | 'storm_coils'
  | 'deadeye_sigil'
  | 'golden_ledger'
  | 'prism_lens'
  | 'duelists_oath'

export type AffixId = 'frenzied' | 'armored' | 'horde' | 'vanguard' | 'shielded'

export type CataclysmId = 'surge' | 'juggernaut' | 'swarm' | 'dampening' | 'crumbling' | 'ironclad'

// Trials: opt-in run handicaps chosen at run start, paying bonus sparks.
export type TrialId = 'glass_spire' | 'swift_horde' | 'iron_horde' | 'famine' | 'no_mercy' | 'blackout'

export interface CellPos {
  cx: number
  cy: number
}

// Positions are fixed-point integers in millicells: 1 grid cell = 1000.
export interface Vec {
  x: number
  y: number
}

// A dropped bounty: gold made physical. Collect it or lose it.
export interface Coin {
  id: number
  pos: Vec
  gold: number
  bornTick: number
  pulling: boolean // caught by the Spire Magnet — drifting home
}

export interface RngStreams {
  waves: Rng
  combat: Rng
  relics: Rng
  boons: Rng // wave-boon offers — own stream so boons never reshuffle relic draws
}

export type ShrineGift = 'coffer' | 'hearth' | 'oath'

export interface Tower {
  id: number
  type: TowerType
  tier: 1 | 2 | 3
  spec: TowerSpecId | null // tier-3 path commitment; null until chosen
  enhance: number // post-tier-3 levels: +damage %, unbounded
  cell: CellPos
  cooldown: number // ticks until it can fire again
  targeting: Targeting
  kills: number // killing blows landed (lifetime)
  damageDealt: number // total damage dealt (lifetime)
  shots: number // shots fired (mints: payouts made); 0 = full sell refund
  earned?: number // mints only: lifetime gold paid out (optional — backfills lazily)
  waveShots?: number
  waveDamage?: number
  waveBlocked?: number
  siegeTarget?: number
  trophies?: number // Trophy Hunter: elites felled since it took the path
  siegeAim?: number
  stormCharge?: number
  sworn?: boolean // guarded an Oath shrine to its end
  jamTicks?: number // Sapper charge: the tower cannot act while > 0
  overcharged?: boolean // armed: the next shot lands at OVERCHARGE_DAMAGE_PCT
  overchargeCd?: number // ticks until this tower can be overcharged again
  rampTarget?: number // lances only: enemy id the ramp is locked onto
  rampStacks?: number // lances only: consecutive hits on rampTarget (capped)
}

export type ChampionTrait = 'swift' | 'ironhide' | 'warded' | 'undying' | 'marshal' | 'twice_born'

export interface Enemy {
  id: number
  type: EnemyType
  pos: Vec
  hp: number
  maxHp: number
  speed: number // millicells per tick (before slows)
  slowFactor: number // % of speed while slowTicks > 0 (100 = no slow)
  slowTicks: number
  bounty: number
  damage: number // dealt to the Spire on arrival
  shield: number // hits dealing <= this are fully blocked
  armor: number // flat damage reduction per hit (min 1 always lands)
  healCooldown: number // healers: ticks until next healing pulse
  broodCooldown: number // carriers: ticks until the next brood hatches
  litTick?: number // Burning Glass: the last tick the Spire beam crossed it
  phased: boolean // wraiths: untargetable by towers while phased
  phaseCooldown: number // ticks until the wraith flips corporeal/phased
  burnTicks: number // Cinder Shells: ticks of burn remaining
  burnPerTick: number // Cinder Shells: hp lost per burning tick (ignores armor)
  overcharge: number // Storm Coils: stacked tesla hits on this enemy
  mechCooldown: number // bosses: ticks until the signature mechanic triggers
  mechActiveTicks: number // bosses: ticks the mechanic stays active (carapace)
  frostStacks?: number // Shatter doctrine: consumed by heavy hits
  exposed?: boolean // Riftlands: on a bridge, taking BRIDGE_DAMAGE_PCT
  hookTicks?: number // a flier dragged down by a Skyhook: every tower can reach it
  heldTicks?: number // caught by a Mantrap; past the hold it counts out the immunity
  brittleTicks: number // Permafrost: +25% damage taken while > 0
  champion?: ChampionTrait // rules 10: a named elite, see champions.ts
  stride?: number // Cliff Ram: cells run since its last corner
  plates?: number // Shellback: hits its shell will still take
  risen?: boolean // Wight or Twice-Born: it has already got up once
  crossed?: boolean // Riftshade: it has set foot on a bridge and lost its veil
  jamCooldown?: number // sappers: ticks until the next charge is thrown
  targetCell: CellPos | null // next waypoint; null = needs (re)pathing (unused by fliers)
}

export type DecreeId = 'windfall' | 'long_night' | 'giants' | 'reliquary' | 'stampede' | 'paper_walls' | 'roll_call' | 'gilded' | 'market_day' | 'on_parade' | 'bond_day'

export type StandId = 'narrow_road' | 'rookery' | 'shield_line' | 'flood' | 'fever_ward' | 'paupers' | 'lone_giant' | 'three_crowns' | 'old_garrison' | 'nothing_but_nails' | 'witching_hour' | 'last_light'

export type WareId = 'relic' | 'blessed_oil' | 'mortar' | 'hourglass' | 'loaded_dice' | 'weighted_scales' | 'signal_horn'

export interface Peddler {
  cell: CellPos // where the cart stands
  wares: { ware: WareId; price: number; relic?: RelicId; sold?: boolean }[]
}

export type BondId = 'splinterstorm' | 'wildfire' | 'deep_winter' | 'avalanche' | 'rolling_thunder' | 'red_thread' | 'midas' | 'old_money' | 'bedrock' | 'the_brink' | 'hermitage' | 'high_noon' | 'axe_and_hourglass'

export type VowId = 'borrowed_gold' | 'forced_march' | 'chosen_few' | 'long_watch' | 'open_hand' | 'bare_walls'

export interface PendingSpawn {
  type: EnemyType
  tick: number // absolute tick to spawn at
  champion?: ChampionTrait
}

// Additive % modifiers snapshotted from meta at run creation, so a run never
// reads the meta object during play.
export interface RunMods {
  damagePct: number
  goldPct: number
  sparkPct: number
  critChancePct: number // % chance a tower shot crits (rolled on the combat stream)
  abilityCdPct: number // % shaved off ability cooldowns (ember: Swift Sigils)
  repairCasts: number // extra mid-wave repair casts (ember: Emberbound Crews)
  collectRadius: number // coin pickup reach around the cursor/finger (millicells)
  autoCollectRadius: number // Spire Magnet reach (0 = no auto-collect)
  executeCdPct: number // % shaved off the execute blade's recovery (Ash: Quick Hands)
  overchargeCdPct: number // % shaved off a tower's overcharge recharge (Ash: Steady Aim)
  // Tier-3 play-changing nodes (absent on runs created before them = 0).
  veteranDamagePct?: number // Battle-Hardened: +% damage per veterancy star
  relicChoices?: number // Relic Cartography: extra relics per offer
  bonusCharges?: number // Deep Reserves: extra command charge capacity
}

export interface RunState {
  schemaVersion: 1
  seed: string
  tick: number
  phase: Phase
  rng: RngStreams
  mapId: number // legacy fixed-map index (used only when mapSeed === '')
  biome: BiomeId // battlefield rules; structure generates from mapSeed
  rulesVersion?: number // absent = rules 4; snapshotted so old runs keep their rules
  frontierWave?: number // rules 6: the account's best wave when the run began (waves past it pay a bonus)
  sealedRelics?: RelicId[] // rules 6: relics this account has not unsealed yet (never offered); absent = none
  relicSpoils?: boolean // the pending relic offer is a guardian's spoils: an exchange, not an addition
  commissionUsed?: boolean
  bountyRemainder?: number
  supply?: number // War Economy: maximum three field requisitions
  assaultOffer?: boolean
  assault?: { id: AssaultId; fromWave: number; untilWave: number; breach?: CellPos } | null // breach: Second Front's gate
  waveStats?: { wave: number; kills: number; bankedGold: number; bonusCollected: number; bonusMissed: number; damageTaken: number }
  layoutVersion?: number
  shrine?: { cell: CellPos; status: 'offered' | 'active' | 'won' | 'lost'; wave: number; guardTicks?: number; gift?: ShrineGift } | null
  vow?: VowId // rules 12: the standing trade taken before the first wave
  shrinesHeld?: number // defences won this run
  leaks?: { tick: number; wave: number; enemy: EnemyType; damage: number }[]
  mapSeed: string // '' = legacy fixed map, else seed for generateMap
  wave: number // wave currently active or last started
  startWave: number // waves skipped via meta (sparks only pay past this)
  wavesCleared: number
  kills: number
  gold: number
  spireHp: number
  spireMaxHp: number
  waveBudget: number // budget of the current/last wave
  hpScalePct: number // enemy hp multiplier, grows per wave
  nextEntityId: number
  towers: Tower[]
  enemies: Enemy[]
  pendingSpawns: PendingSpawn[]
  abilities: Record<string, number> // AbilityId -> cooldown remaining; keys = equipped
  goldRushTicks: number
  standard?: { cell: CellPos; ticks: number } // a planted Battle Standard
  rampart?: { cell: CellPos; ticks: number } // a cell walled for a few seconds
  bulwarkTicks: number // spire invulnerability window (ability)
  relics: RelicId[]
  relicOffer: RelicId[] | null
  // Ashen Road: relic offers the skipped waves owed you, paid out one per
  // build phase. Optional so pre-existing saves restore without migration.
  relicDebt?: number
  relicRerolled: boolean // one reroll per offer
  cataclysmOffer: CataclysmId[] | null // endless: two dooms offered, pick one (gates start_wave)
  boonOffer: BoonId[] | null // build phase: two single-wave perks; skipping is free
  activeBoon: BoonId | null // the perk blessing the current wave (cleared at wave end)
  doctrine?: DoctrineId | null
  commandCharges?: number
  commandRecharge?: number
  executeCd: number // global execute-window cooldown (ticks, wave-time only)
  coins: Coin[] // dropped bounty on the field, ascending id order
  collectAt: Vec | null // the player's collector (cursor/finger); null = away
  beamTarget: Vec | null // where the player is steering the spire beam (null = off)
  beamHeat: number // 0..BEAM_HEAT_MAX; firing heats, idling vents
  beamOverheated: boolean // maxed heat locks the beam until fully vented
  availableTowers: TowerType[]
  mods: RunMods
  activeAffix: AffixId | null // wave modifier for the current/last wave
  masteries?: TowerType[] // towers whose third path was open when the run began
  wavesByTower?: Partial<Record<TowerType, number>> // waves cleared with one standing
  stand?: StandId // a hand-made battle (stands.ts) instead of a run
  decree?: DecreeId // the day's rule, on a daily siege
  peddler?: Peddler // here until the next wave is sent
  cachesFound?: number // buried gold turned up under them
  cleared?: number[] // cells of the rocks paid away
  nemesis?: Nemesis // comes back this run (nemesis.ts)
  wavesCalled?: number // called early this run
  waresBought?: number
  bedrockWave?: number // the last wave whose first blow the Bedrock bond turned
  cairns?: number[] // the Barrows: what each cairn has gathered; absent = nothing yet
  assaultsOutlasted?: AssaultId[] // in order; absent = none yet
  formationsBroken?: number // waves cleared that marched in one
  formation?: FormationId // the order the current wave marches in; absent = none
  cataclysms: CataclysmId[] // permanent endless modifiers, in strike order
  trials: TrialId[] // opt-in handicaps chosen at run start; pay bonus sparks
  // The Crucible rank this run was started at. It hardens the horde (+HP)
  // and sweetens the pot (+sparks, and Embers on a win). Rules 6: chosen
  // before the run; older runs took one rank per victory this cycle.
  crucible: number
  damageByTower: Partial<Record<TowerType, number>> // run-lifetime, survives sales
  killsByEnemy: Partial<Record<EnemyType, number>> // run-lifetime tally
  maxRampStacks: number // deepest lance climb this run (achievement: Unwavering)
  combo: number // current unbroken-kill streak (pays a small capped bonus)
  comboTicks: number // window remaining; 0 with a live combo = streak broken
  bestCombo: number // longest streak this run (run-over stat)
  hpByWave: number[] // spire HP sampled at each wave clear, in clear order
  repairsThisWave: number // mid-wave repair casts used (capped; resets each wave)
  victoryClaimed: boolean // wave VICTORY_WAVE cleared; endless continues after
  sparksEarned: number // set once, at run end
}

export type Command =
  | { type: 'choose_assault'; assault: AssaultId }
  | { type: 'requisition'; id: number }
  | { type: 'defend_shrine' }
  | { type: 'buy_ware'; index: number }
  | { type: 'take_vow'; vow: VowId }
  | { type: 'choose_doctrine'; doctrine: DoctrineId }
  | { type: 'start_wave' }
  | { type: 'clear_rock'; cell: CellPos } // clearing.ts
  | { type: 'move_tower'; id: number; cell: CellPos } // between waves, whole: tier, path, stars and name
  | { type: 'call_wave' } // the next one, before this one is done (early.ts)
  | { type: 'abandon_run' }
  | { type: 'repair_spire' }
  | { type: 'place_tower'; tower: TowerType; cell: CellPos }
  | { type: 'upgrade_tower'; id: number }
  | { type: 'specialize_tower'; id: number; spec: TowerSpecId }
  | { type: 'sell_tower'; id: number }
  | { type: 'overcharge_tower'; id: number }
  | { type: 'choose_boon'; boon: BoonId }
  | { type: 'execute_enemy'; id: number }
  | { type: 'set_beam'; target: Vec | null }
  | { type: 'set_collect'; at: Vec | null }
  | { type: 'set_targeting'; id: number; targeting: Targeting }
  | { type: 'cast_ability'; ability: AbilityId; cell: CellPos }
  | { type: 'choose_relic'; relic: RelicId | null; replace?: RelicId } // replace: the carried relic guardian spoils exchange away
  | { type: 'reroll_relic'; focus?: DoctrineId }
  | { type: 'choose_cataclysm'; cataclysm: CataclysmId }

export type GameEvent =
  | { type: 'assault_chosen'; assault: AssaultId }
  | { type: 'assault_reward'; assault: AssaultId; gold: number }
  | { type: 'doctrine_trigger'; doctrine: DoctrineId; id: number; at: Vec }
  | { type: 'vow_taken'; vow: VowId }
  | { type: 'rampart_fell'; at: Vec; smashed: boolean }
  | { type: 'shrine_offered'; gift: ShrineGift }
  | { type: 'shrine_resolved'; won: boolean; gold: number }
  | { type: 'boss_warning'; id: number }
  | { type: 'doctrine_chosen'; doctrine: DoctrineId }
  | { type: 'wave_started'; wave: number; spawnCount: number; affix: AffixId | null; formation?: FormationId }
  | { type: 'enemy_spawned'; id: number; enemy: EnemyType }
  | { type: 'enemy_killed'; id: number; enemy: EnemyType; at: Vec; bounty: number; lucky: boolean }
  | { type: 'enemy_reached_spire'; id: number; enemy: EnemyType; damage: number; spireHp: number }
  | { type: 'champion_arrived'; id: number; enemy: EnemyType; trait: ChampionTrait; name: string; nemesis?: true }
  | { type: 'champion_felled'; at: Vec; avenged?: string }
  | { type: 'treasure_escaped'; id: number; at: Vec } // a Goldback got away with its gold
  | { type: 'tower_placed'; id: number; tower: TowerType; cell: CellPos }
  | { type: 'tower_upgraded'; id: number; tier: number }
  | { type: 'tower_enhanced'; id: number; level: number; cost: number }
  | { type: 'spire_repaired'; amount: number; cost: number; spireHp: number }
  | { type: 'enemy_healed'; healer: number; targets: number[]; amount: number }
  | { type: 'mint_income'; id: number; amount: number }
  | { type: 'victory_achieved'; wave: number }
  | { type: 'cataclysm_struck'; cataclysm: CataclysmId; wave: number }
  | { type: 'cataclysm_offered'; options: CataclysmId[]; wave: number }
  | { type: 'rock_cleared'; cell: CellPos; cost: number; cache?: number }
  | { type: 'tower_sold'; id: number; refund: number }
  | { type: 'tower_moved'; id: number; from: CellPos; cell: CellPos; cost: number }
  | { type: 'tower_fired'; id: number; tower: TowerType; from: Vec; to: Vec; targets: number[]; crit: boolean; blocked?: boolean }
  | { type: 'tower_specialized'; id: number; spec: TowerSpecId; cost: number }
  | { type: 'ability_cast'; ability: AbilityId; cell: CellPos }
  | { type: 'wave_cleared'; wave: number; goldAwarded: number; formation?: FormationId }
  | { type: 'gold_interest'; amount: number; gold: number }
  | { type: 'cairn_woke'; at: Vec; struck: number }
  | { type: 'wight_rose'; id: number; at: Vec }
  | { type: 'vents_erupted'; cells: number[]; seared: number }
  | { type: 'boss_carapace'; id: number }
  | { type: 'tower_jammed'; id: number; by: number; from: Vec; to: Vec }
  | { type: 'jam_cleared'; id: number; at: Vec } // an overcharge burned the charge off
  | { type: 'horde_routed'; at: Vec; count: number } // a Hornbearer fell among its followers
  | { type: 'boss_gale'; id: number; hastened: number }
  | { type: 'ramp_capped'; id: number; cell: CellPos } // a lance's climb hit LANCE_MAX_STACKS
  | { type: 'combo_milestone'; combo: number } // every COMBO_MILESTONE unbroken kills
  | { type: 'tower_overcharged'; id: number; cell: CellPos }
  | { type: 'boon_chosen'; boon: BoonId }
  | { type: 'enemy_executed'; id: number; at: Vec; bonus: number }
  | { type: 'beam_overheated' }
  | { type: 'coin_collected'; from: Vec; to: Vec; gold: number; auto: boolean }
  | { type: 'coin_expired'; at: Vec; gold: number }
  | { type: 'relic_offered'; options: RelicId[]; spoils?: boolean }
  | { type: 'peddler_arrived'; at: Vec }
  | { type: 'wave_called'; wave: number; gold: number }
  | { type: 'ware_bought'; ware: WareId; price: number }
  | { type: 'bond_formed'; bond: BondId }
  | { type: 'fire_spread'; at: Vec }
  | { type: 'relic_chosen'; relic: RelicId | null; goldAwarded: number }
  | { type: 'relic_swapped'; out: RelicId; in: RelicId }
  | { type: 'run_ended'; outcome: 'defeat' | 'victory'; wavesCleared: number; kills: number; sparks: number }
  | { type: 'command_rejected'; command: Command; reason: string }

export interface StepResult {
  state: RunState
  events: GameEvent[]
}

// A standing goal for the account. Target and pay are fixed when drawn.
export interface Contract {
  id: string // ContractDef id
  target: number
  sparks: number
}

/** The named tower with the most kills when a run ended. */
export interface FinestTower {
  type: TowerType
  name: string
  kills: number
  biome: BiomeId
}

export interface Nemesis {
  enemy: EnemyType
  trait: ChampionTrait
  name: string
  wave: number // in the record: where it won. In a run: where it returns
  wins: number // Spires it has broken
  id?: number // in a run, once it has arrived
  slain?: boolean
}

export interface RunSummary {
  avenged?: { name: string; sparks: number } // the old enemy this run felled
  grudge?: Nemesis // who broke it, and will be back
  finest?: FinestTower // absent = no tower earned a name
  contracts?: Contract[] // standing contracts this run fulfilled
  mastered?: TowerType[] // towers whose third path this run opened
  leaks?: { tick: number; wave: number; enemy: EnemyType; damage: number }[]
  outcome: 'defeat' | 'victory'
  seed: string // shareable challenge: ?seed=<seed> replays this battlefield
  biome: BiomeId
  crucible: number
  wavesCleared: number
  kills: number
  sparks: number
  damageByTower: Partial<Record<TowerType, number>>
  killsByEnemy: Partial<Record<EnemyType, number>>
  bestCombo: number // longest unbroken kill streak
  hpByWave: number[]
  trials: TrialId[]
  vow?: VowId // the vow it was fought under
  relics: RelicId[] // the build that carried (or didn't), in pick order
  cataclysms: CataclysmId[] // endless scars endured, in strike order
  unlocked: { id: string; name: string; sparks: number }[] // achievements earned by THIS run
}

// Permanent progression. Lives outside runs; same purity rules.
export interface MetaState {
  schemaVersion: 1
  sparks: number
  totalSparks: number
  runs: number
  victories: number // lifetime victories
  cycleVictories: number // victories since the last ascension — fuels ember gain
  cycleEmbers?: number // Embers banked by this cycle's victories (1 + Crucible rank each); absent = cycleVictories
  cycleSparks?: number // Sparks earned since the last ascension (absent = 0)
  crucibleUnlocked?: number // highest selectable Crucible rank: best rank won + 1 (lifetime)
  crucibleRank?: number // the rank chosen for upcoming runs (clamped to crucibleUnlocked)
  embers: number // ascension currency
  ascensions: number
  upgrades: Record<string, number> // MetaUpgradeId -> level (wiped on ascension)
  emberUpgrades: Record<string, number> // EmberUpgradeId -> level (permanent)
  guardianMilestones?: string[] // banked immediately; survives defeat and ascension
  relicSeals?: RelicSealId[] // rules 6: relic seals broken (lifetime); absent = derived from the record
  contractsKept?: number // lifetime; enough of them earn the Battle Standard
  contracts?: Contract[] // the contract board; absent = not drawn yet
  contractSwapped?: boolean // the one free swap between runs is spent
  bestWave: number // furthest wave ever cleared
  bestWaveByMap: Record<string, number> // mapId (as string key) -> furthest wave cleared there
  lifetimeKills: number
  towerWaves?: Partial<Record<TowerType, number>> // lifetime waves cleared with one standing; enough opens its third path
  finestTower?: FinestTower // the best of every run; absent = none yet
  nemesis?: Nemesis // whoever broke the Spire last and has not been felled since
  stands?: Partial<Record<StandId, number>> // stars earned on each last stand, as bits
  achievements: string[] // earned achievement ids, in earn order
  // Recent runs, newest first. biome/crucible are optional: entries from
  // before they were recorded simply don't have them (no save migration).
  history: {
    outcome: 'defeat' | 'victory'
    wavesCleared: number
    kills: number
    sparks: number
    biome?: BiomeId
    crucible?: number
  }[]
}

import { BIOME_IDS, BIOMES, biomeUnlocked } from './biomes'
import { ENEMIES, TOWER_SPECS, TRIALS } from './content'
import { FORMATION_FIRST_WAVE } from '../engine/formations'
import { bondsHeld } from '../engine/bonds'
import { mastered } from '../engine/mastery'
import { NATIVES } from '../engine/natives'
import type { EnemyType, MetaState, RunState } from '../engine/types'

// Standing contracts: small per-run goals that ask for a different run than
// the last one. Three stand at a time; each names one target, fixed when it
// is drawn, and pays Sparks at the end of the run that meets it.

export interface ContractDef {
  id: string
  name: string
  /** What to do, for a given target. */
  goal: (target: number) => string
  /** Whether this account can meet it at all. */
  available: (meta: MetaState) => boolean
  target: (meta: MetaState) => number
  /** Counts toward the target; may fall as well as rise mid-run. */
  progress: (run: RunState) => number
  /** Share of the standard pay, in percent. */
  payPct: number
}

// A depth the account can reach but not sleepwalk to.
const reach = (meta: MetaState): number => Math.max(4, Math.min(20, meta.bestWave - 2))
const always = (): boolean => true

// `perWave` is about how many a run meets for each wave past the first sighting.
function hunt(id: string, name: string, enemy: EnemyType, perWave: number): ContractDef {
  return {
    id,
    name,
    goal: (n) => `Fell ${n} ${ENEMIES[enemy].name}${enemy === 'healer' ? 'es' : 's'} in one run`,
    available: (meta) => meta.bestWave >= ENEMIES[enemy].unlockWave + 2,
    target: (meta) => Math.max(perWave < 1 ? 2 : 4, Math.floor(perWave * (reach(meta) - ENEMIES[enemy].unlockWave + 1))),
    progress: (run) => run.killsByEnemy[enemy] ?? 0,
    payPct: 80,
  }
}

const damagingTowers = (run: RunState): number => Object.values(run.damageByTower).filter((d) => d > 0).length

export const CONTRACTS: ContractDef[] = [
  hunt('hunt_flier', 'Clip Their Wings', 'flier', 5),
  hunt('hunt_brute', 'Heavy Lifting', 'brute', 1.5),
  hunt('hunt_shieldbearer', 'Shieldbreaker', 'shieldbearer', 2.5),
  hunt('hunt_sapper', 'Cut the Fuse', 'sapper', 0.8),
  hunt('hunt_herald', 'Silence the Horn', 'herald', 0.7),
  hunt('hunt_splitter', 'Come Apart', 'splitter', 2),
  hunt('hunt_wraith', 'Grave Business', 'wraith', 2),
  hunt('hunt_healer', 'No Second Wind', 'healer', 2),
  hunt('hunt_carrier', 'Empty the Nest', 'carrier', 1.5),
  {
    id: 'natives',
    name: 'Local Trouble',
    goal: (n) => `Fell ${n} creatures native to your battlefield in one run`,
    available: (meta) => meta.bestWave >= 9,
    target: (meta) => Math.max(4, Math.floor(1.5 * (reach(meta) - 6))),
    progress: (run) => run.killsByEnemy[NATIVES[run.biome]] ?? 0,
    payPct: 80,
  },
  {
    id: 'clean_gate',
    name: 'Clean Gate',
    goal: (n) => `Clear wave ${n} before anything touches the Spire`,
    available: always,
    target: (meta) => Math.max(3, Math.min(14, Math.floor((meta.bestWave * 2) / 3))),
    progress: (run) => Math.min(run.wavesCleared, (run.leaks?.[0]?.wave ?? Infinity) - 1),
    payPct: 120,
  },
  {
    id: 'streak',
    name: 'Unbroken Rhythm',
    goal: (n) => `Reach a streak of ${n} kills`,
    available: always,
    target: (meta) => Math.max(60, reach(meta) * 30),
    progress: (run) => run.bestCombo,
    payPct: 80,
  },
  {
    id: 'no_cannon',
    name: 'Powder Shortage',
    goal: (n) => `Clear wave ${n} without a Cannon doing damage`,
    available: always,
    target: reach,
    progress: (run) => ((run.damageByTower.cannon ?? 0) > 0 ? 0 : run.wavesCleared),
    payPct: 130,
  },
  {
    id: 'no_arrow',
    name: 'Snapped Strings',
    goal: (n) => `Clear wave ${n} without an Arrow doing damage`,
    available: always,
    target: reach,
    progress: (run) => ((run.damageByTower.arrow ?? 0) > 0 ? 0 : run.wavesCleared),
    payPct: 130,
  },
  {
    id: 'purist',
    name: 'Purist',
    goal: (n) => `Clear wave ${n} with only two kinds of tower doing damage`,
    available: always,
    target: reach,
    progress: (run) => (damagingTowers(run) > 2 ? 0 : run.wavesCleared),
    payPct: 140,
  },
  {
    id: 'arsenal',
    name: 'Full Arsenal',
    goal: (n) => `Deal damage with ${n} kinds of tower in one run`,
    available: always,
    target: (meta) => 4 + Number((meta.upgrades['unlock_tesla'] ?? 0) > 0) + Number((meta.upgrades['unlock_lance'] ?? 0) > 0),
    progress: damagingTowers,
    payPct: 60,
  },
  {
    id: 'veteran',
    name: 'Old Hand',
    goal: (n) => `Have one tower land ${n} killing blows`,
    available: always,
    target: (meta) => Math.max(40, reach(meta) * 10),
    progress: (run) => run.towers.reduce((most, t) => Math.max(most, t.kills), 0),
    payPct: 80,
  },
  {
    id: 'underfoot',
    name: 'Mind Your Step',
    goal: (n) => `Fell ${n} enemies with Spikes in one run`,
    available: always,
    target: (meta) => Math.max(20, reach(meta) * 5),
    progress: (run) => run.towers.reduce((sum, t) => sum + (t.type === 'spikes' ? t.kills : 0), 0),
    payPct: 90,
  },
  {
    id: 'specialists',
    name: 'Specialists',
    goal: (n) => `Field ${n} specialized towers at once`,
    available: (meta) => meta.bestWave >= 6,
    target: (meta) => (meta.bestWave >= 14 ? 4 : 2),
    progress: (run) => run.towers.filter((t) => t.spec !== null).length,
    payPct: 80,
  },
  {
    id: 'shrine',
    name: 'Keeper of the Shrine',
    goal: () => 'Accept the shrine and hold it for a wave',
    available: always,
    target: () => 1,
    progress: (run) => run.shrinesHeld ?? Number(run.shrine?.status === 'won'),
    payPct: 90,
  },
  {
    id: 'assault',
    name: 'Bring Them On',
    goal: () => 'Choose an assault and outlast it',
    available: (meta) => meta.bestWave >= 10,
    target: () => 1,
    progress: (run) => run.assaultsOutlasted?.length ?? 0,
    payPct: 110,
  },
  {
    id: 'formations',
    name: 'Out of Step',
    goal: (n) => `Clear ${n} waves that march in formation`,
    available: (meta) => meta.bestWave >= FORMATION_FIRST_WAVE + 3,
    target: (meta) => Math.max(1, Math.floor((reach(meta) - FORMATION_FIRST_WAVE + 1) / 2)),
    progress: (run) => run.formationsBroken ?? 0,
    payPct: 90,
  },
  {
    id: 'rush',
    name: 'No Time to Lose',
    goal: (n) => `Call ${n} waves early in one run`,
    available: (meta) => meta.bestWave >= 6,
    target: (meta) => Math.max(2, Math.min(6, Math.floor(reach(meta) / 3))),
    progress: (run) => run.wavesCalled ?? 0,
    payPct: 90,
  },
  {
    id: 'dig',
    name: 'Break New Ground',
    goal: (n) => `Clear away ${n} rocks in one run`,
    available: (meta) => meta.bestWave >= 5,
    target: () => 3,
    progress: (run) => run.cleared?.length ?? 0,
    payPct: 80,
  },
  {
    id: 'customer',
    name: 'Good Customer',
    goal: (n) => `Buy ${n} things from the Peddler in one run`,
    available: (meta) => meta.bestWave >= 10,
    target: () => 2,
    progress: (run) => run.waresBought ?? 0,
    payPct: 80,
  },
  {
    id: 'vow',
    name: 'A Promise Kept',
    goal: (n) => `Take a vow and clear wave ${n} under it`,
    available: (meta) => meta.bestWave >= 6,
    target: reach,
    progress: (run) => (run.vow ? run.wavesCleared : 0),
    payPct: 110,
  },
  {
    id: 'bond',
    name: 'Better Together',
    goal: () => 'Hold two relics that share a bond',
    available: (meta) => meta.bestWave >= 12,
    target: () => 1,
    progress: (run) => bondsHeld(run).length,
    payPct: 100,
  },
  {
    id: 'score',
    name: 'Settle the Score',
    goal: () => 'Fell the enemy that broke your Spire',
    available: (meta) => meta.nemesis !== undefined,
    target: () => 1,
    progress: (run) => Number(run.nemesis?.slain ?? false),
    payPct: 110,
  },
  {
    id: 'third_path',
    name: 'The Long Way Round',
    goal: () => 'Raise a tower down a third path',
    available: (meta) => mastered(meta).length > 0,
    target: () => 1,
    progress: (run) => run.towers.filter((t) => TOWER_SPECS[t.type]?.find((sp) => sp.id === t.spec)?.mastery).length,
    payPct: 80,
  },
  {
    id: 'trial',
    name: 'The Hard Way',
    goal: (n) => `Clear wave ${n} under any Trial but ${TRIALS.blackout.name}`,
    available: (meta) => meta.bestWave >= 8,
    target: (meta) => Math.max(4, Math.min(16, meta.bestWave - 5)),
    progress: (run) => (run.trials.some((t) => t !== 'blackout') ? run.wavesCleared : 0),
    payPct: 130,
  },
  ...BIOME_IDS.map((biome): ContractDef => ({
    id: `travel_${biome}`,
    name: `Road to ${BIOMES[biome].name.replace(/^The /, 'the ')}`,
    goal: (n) => `Clear wave ${n} in ${BIOMES[biome].name.replace(/^The /, 'the ')}`,
    // A change of scene, so only once there is more than one scene.
    available: (meta) => biomeUnlocked(meta, biome) && BIOME_IDS.filter((b) => biomeUnlocked(meta, b)).length > 1,
    target: reach,
    progress: (run) => (run.biome === biome ? run.wavesCleared : 0),
    payPct: 100,
  })),
]

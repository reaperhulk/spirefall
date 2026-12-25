import type { MetaState } from '../engine/types'

// Biomes: the battlefield layer of run identity. A biome owns the RULES —
// terrain features, generation style, the strategic situation — while the
// run seed owns the STRUCTURE: every run generates a fresh layout inside the
// biome's constraints (src/engine/mapgen.ts). Progression unlocks biomes;
// randomness never repeats a battlefield.

export type BiomeId = 'verdant' | 'frostfen' | 'emberwaste' | 'highlands' | 'riftlands' | 'shore' | 'barrows'

export interface BiomeDef {
  name: string
  description: string // shown in the picker and codex
  unlockHint: string // shown while locked
  // Structure generation knobs (consumed by generateMap).
  rockClusters: [min: number, max: number]
  rockClusterSize: [min: number, max: number]
  marshBlobs: [min: number, max: number] // frostfen: soft ground pools
  marshBlobSize: [min: number, max: number]
  mesaClusters: [min: number, max: number] // highlands: buildable high ground
  mesaClusterSize: [min: number, max: number]
  vents: [min: number, max: number] // emberwaste: eruption fissures
  chasm: boolean // riftlands: one gorge from edge to edge, crossed by bridges
  tide: boolean // shore: a strip of sand the sea takes back every two waves
  cairns?: boolean // barrows: standing stones beside the road that gather the fallen
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  verdant: {
    name: 'Verdant Reach',
    description: 'Open grassland with scattered rock. The baseline battlefield — your maze is what you make.',
    unlockHint: '',
    rockClusters: [4, 8],
    rockClusterSize: [2, 6],
    marshBlobs: [0, 0],
    marshBlobSize: [0, 0],
    mesaClusters: [0, 0],
    mesaClusterSize: [0, 0],
    vents: [0, 0],
    chasm: false,
    tide: false,
  },
  frostfen: {
    name: 'Frostfen',
    description:
      'Half-frozen marshland. Ground enemies wade through the pools at 80% speed — but nothing can be built on soft ground.',
    unlockHint: 'Defeat the wave 6 guardian (or reach wave 8)',
    rockClusters: [2, 5],
    rockClusterSize: [2, 4],
    marshBlobs: [4, 7],
    marshBlobSize: [3, 8],
    mesaClusters: [0, 0],
    mesaClusterSize: [0, 0],
    vents: [0, 0],
    chasm: false,
    tide: false,
  },
  emberwaste: {
    name: 'Ember Waste',
    description:
      'Scorched ground riven with fissures that erupt every few seconds, searing ground enemies near them. Slag heaps break the open ground — the land fights, and it will not be walled.',
    unlockHint: 'Defeat the wave 12 guardian (or win a run)',
    rockClusters: [4, 7],
    rockClusterSize: [2, 5],
    marshBlobs: [0, 0],
    marshBlobSize: [0, 0],
    mesaClusters: [0, 0],
    mesaClusterSize: [0, 0],
    vents: [3, 5],
    chasm: false,
    tide: false,
  },
  highlands: {
    name: 'The Highlands',
    description:
      'Mesa country. High ground is impassable to the horde but buildable — a tower on a mesa sees 20% further. The overlooks are the battlefield.',
    unlockHint: 'Defeat the wave 18 guardian (or ascend)',
    rockClusters: [2, 4],
    rockClusterSize: [2, 4],
    marshBlobs: [0, 0],
    marshBlobSize: [0, 0],
    mesaClusters: [3, 6],
    mesaClusterSize: [2, 5],
    vents: [0, 0],
    chasm: false,
    tide: false,
  },
  riftlands: {
    name: 'The Riftlands',
    description:
      'A gorge splits the field, and three bridges cross it. Nothing can be built on a bridge, but ground enemies on one take 20% more damage. Your walls decide which crossing they use.',
    unlockHint: 'Win a run in the Highlands (or ascend twice)',
    rockClusters: [2, 4],
    rockClusterSize: [2, 5],
    marshBlobs: [0, 0],
    marshBlobSize: [0, 0],
    mesaClusters: [0, 0],
    mesaClusterSize: [0, 0],
    vents: [0, 0],
    chasm: true,
    tide: false,
  },
  shore: {
    name: 'The Drowned Shore',
    description:
      'The tide turns every two waves. At low water the horde wades straight over the sand at 80% speed; at high water the sea closes it and they must take a causeway. Nothing can be built on the sand.',
    unlockHint: 'Win a run in Frostfen (or ascend twice)',
    rockClusters: [3, 5],
    rockClusterSize: [2, 5],
    marshBlobs: [0, 0],
    marshBlobSize: [0, 0],
    mesaClusters: [0, 0],
    mesaClusterSize: [0, 0],
    vents: [0, 0],
    chasm: false,
    tide: true,
  },
  barrows: {
    name: 'The Barrows',
    description:
      'Burial country. Three cairns stand beside the road and gather whatever falls near them. A cairn that has gathered eight wakes, and its grave-fire burns a third of the health from every foe within six cells. Choose where they fall.',
    unlockHint: 'Win a run in the Ember Waste (or ascend twice)',
    rockClusters: [4, 7],
    rockClusterSize: [2, 4],
    marshBlobs: [0, 0],
    marshBlobSize: [0, 0],
    mesaClusters: [0, 0],
    mesaClusterSize: [0, 0],
    vents: [0, 0],
    chasm: false,
    tide: false,
    cairns: true,
  },
}

export const BIOME_IDS = Object.keys(BIOMES) as BiomeId[]

// Feature numbers (engine-consumed).
export const MARSH_SPEED_PCT = 80 // ground enemies in a pool move at this speed
export const MESA_RANGE_PCT = 120 // a tower on high ground sees this far
export const VENT_PERIOD_TICKS = 90 // eruption every 3s
export const VENT_RADIUS = 1200 // millicells seared around a fissure
export const VENT_DAMAGE_BASE = 2 // scaled by the wave HP curve — tracks ~14% of a runner

export const BRIDGE_DAMAGE_PCT = 120 // ground enemies on a bridge take this much

// The Barrows. Reaches are in millicells, shares in percent of full health.
export const CAIRN_SOULS = 8 // foes a cairn gathers before it wakes
export const CAIRN_REACH = 3600
export const CAIRN_STRIKE = 6000
export const CAIRN_PCT = { foe: 33, guardian: 5 } as const

// The Drowned Shore: two waves of low water, two of high, and round again.
export const TIDE_WAVES = 2
export function highTide(wave: number): boolean {
  return Math.floor((Math.max(1, wave) - 1) / TIDE_WAVES) % 2 === 1
}

// Progression: biomes unlock across the meta ladder. The roll for a new run
// draws from UNLOCKED biomes only; an explicit biome choice (picker, tests)
// may name any biome, and daily runs share one roll across all players.
export function biomeUnlocked(meta: MetaState, id: BiomeId): boolean {
  switch (id) {
    case 'verdant':
      return true
    case 'frostfen':
      return (meta.guardianMilestones ?? []).includes('boss') || meta.bestWave >= 8
    case 'emberwaste':
      return (meta.guardianMilestones ?? []).includes('boss2') || meta.victories >= 1
    case 'highlands':
      return (meta.guardianMilestones ?? []).includes('boss3') || meta.ascensions >= 1
    case 'riftlands':
      return (meta.bestWaveByMap.highlands ?? 0) >= 24 || meta.ascensions >= 2
    case 'shore':
      return (meta.bestWaveByMap.frostfen ?? 0) >= 24 || meta.ascensions >= 2
    case 'barrows':
      return (meta.bestWaveByMap.emberwaste ?? 0) >= 24 || meta.ascensions >= 2
  }
}

export function unlockedBiomes(meta: MetaState): BiomeId[] {
  return BIOME_IDS.filter((b) => biomeUnlocked(meta, b))
}

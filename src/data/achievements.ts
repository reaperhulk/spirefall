import { bondsHeld } from '../engine/bonds'
import { GUARDIAN_MILESTONES, modernRules } from '../engine/campaign'
import { STAND_IDS, STAR_HELD, starCount } from '../engine/stands'
import { BIOME_IDS } from './biomes'
import { LANCE_MAX_STACKS, TOWER_SPECS } from './content'
import type { MetaState, RunState } from '../engine/types'

// Achievements: one-shot goals checked when a run settles. Pure predicates
// over the finished run (and prior meta), each paying a spark bounty on the
// run that first earns it.

export interface AchievementDef {
  id: string
  name: string
  description: string
  sparks: number
  earned: (run: RunState, meta: MetaState) => boolean
}

export const ACHIEVEMENTS: AchievementDef[] = [
  ...GUARDIAN_MILESTONES.map((m, i) => ({
    id: `guardian_${m.enemy}`, name: m.name,
    description: `Defeat the wave ${m.wave} guardian. Unlock ${m.unlock} permanently.`,
    sparks: (i + 1) * 100,
    earned: (run: RunState) => modernRules(run) && (run.killsByEnemy[m.enemy] ?? 0) > 0,
  })),
  {
    id: 'first_blood',
    name: 'First Blood',
    description: 'Finish a run with at least one kill.',
    sparks: 25,
    earned: (run) => run.kills > 0,
  },
  {
    id: 'wave_10',
    name: 'Holding the Line',
    description: 'Clear wave 10 in a single run.',
    sparks: 50,
    earned: (run) => run.wavesCleared >= 10,
  },
  {
    id: 'wave_15',
    name: 'Deep Defense',
    description: 'Clear wave 15 in a single run.',
    sparks: 100,
    earned: (run) => run.wavesCleared >= 15,
  },
  {
    id: 'wave_20',
    name: 'The Long Watch',
    description: 'Clear wave 20 in a single run.',
    sparks: 200,
    earned: (run) => run.wavesCleared >= 20,
  },
  {
    id: 'first_victory',
    name: 'The Cycle Breaks',
    description: 'Win a run.',
    sparks: 300,
    earned: (run) => run.victoryClaimed,
  },
  {
    id: 'horde_slayer',
    name: 'Horde Slayer',
    description: '500 kills in a single run.',
    sparks: 100,
    earned: (run) => run.kills >= 500,
  },
  {
    id: 'collector',
    name: 'Collector',
    description: 'Hold five relics at once.',
    sparks: 100,
    earned: (run) => run.relics.length >= 5,
  },
  {
    id: 'break_ranks',
    name: 'Break Ranks',
    description: 'Clear eight waves that marched in formation in one run.',
    sparks: 200,
    earned: (run) => (run.formationsBroken ?? 0) >= 8,
  },
  {
    id: 'bound',
    name: 'Bound Together',
    description: 'Hold both halves of a relic bond.',
    sparks: 150,
    earned: (run) => bondsHeld(run).length >= 1,
  },
  {
    id: 'twice_bound',
    name: 'Twice Bound',
    description: 'Hold two relic bonds at once.',
    sparks: 300,
    earned: (run) => bondsHeld(run).length >= 2,
  },
  {
    id: 'good_customer',
    name: 'Good Customer',
    description: 'Buy five wares from the peddler in one run.',
    sparks: 200,
    earned: (run) => (run.waresBought ?? 0) >= 5,
  },
  {
    id: 'third_way',
    name: 'The Third Way',
    description: 'End a run with three different third paths standing.',
    sparks: 250,
    earned: (run) => new Set(run.towers.filter((t) => t.spec && TOWER_SPECS[t.type]?.find((sp) => sp.id === t.spec)?.mastery).map((t) => t.spec)).size >= 3,
  },
  {
    id: 'both_ways',
    name: 'Both Ways at Once',
    description: 'Outlast the Second Front.',
    sparks: 250,
    earned: (run) => run.assaultsOutlasted?.includes('second_front') ?? false,
  },
  {
    id: 'stormrider',
    name: 'Stormrider',
    description: 'Survive two Cataclysm strikes in one endless run.',
    sparks: 250,
    earned: (run) => run.cataclysms.length >= 2,
  },
  {
    id: 'tempered',
    name: 'Tempered',
    description: 'Win a run with a Trial active.',
    sparks: 300,
    earned: (run) => run.victoryClaimed && run.trials.length > 0,
  },
  {
    id: 'wave_30',
    name: 'Beyond the Break',
    description: 'Clear wave 30 in a single endless run.',
    sparks: 250,
    earned: (run) => run.wavesCleared >= 30,
  },
  {
    id: 'wave_40',
    name: 'Eye of the Storm',
    description: 'Clear wave 40 in a single endless run.',
    sparks: 400,
    earned: (run) => run.wavesCleared >= 40,
  },
  {
    id: 'cataclysm_1',
    name: 'Into the Dark',
    description: 'Survive your first Cataclysm in an endless run.',
    sparks: 150,
    earned: (run) => run.cataclysms.length >= 1,
  },
  {
    id: 'cataclysm_3',
    name: 'Storm-Sworn',
    description: 'Endure three stacked Cataclysms in one run.',
    sparks: 300,
    earned: (run) => run.cataclysms.length >= 3,
  },
  {
    id: 'cataclysm_6',
    name: 'World-Ender',
    description: 'Endure six stacked Cataclysms in one run.',
    sparks: 600,
    earned: (run) => run.cataclysms.length >= 6,
  },
  {
    id: 'worldwalker',
    name: 'Worldwalker',
    description: 'Win a run in every biome.',
    sparks: 500,
    earned: (run, meta) =>
      BIOME_IDS.every((b) => {
        const best = meta.bestWaveByMap[b] ?? 0
        const withThisRun = run.mapSeed !== '' && run.biome === b ? Math.max(best, run.wavesCleared) : best
        return withThisRun >= 24
      }),
  },
  {
    id: 'ascendant',
    name: 'Ascendant',
    description: 'Ascend for the first time.',
    sparks: 0, // the embers are the reward
    earned: (_run, meta) => meta.ascensions > 0,
  },
  {
    id: 'committed',
    name: 'Committed',
    description: 'Field three specialized (tier-3 path) towers in one run.',
    sparks: 150,
    earned: (run) => run.towers.filter((t) => t.spec !== null).length >= 3,
  },
  {
    id: 'underfoot',
    name: 'Underfoot',
    description: 'Finish a run with 150 kills on your Spikes.',
    sparks: 150,
    earned: (run) => run.towers.reduce((sum, t) => sum + (t.type === 'spikes' ? t.kills : 0), 0) >= 150,
  },
  {
    id: 'oathkeeper',
    name: 'Oathkeeper',
    description: 'Clear wave 24 with a vow sworn.',
    sparks: 250,
    earned: (run) => run.victoryClaimed && run.vow !== undefined,
  },
  {
    id: 'unbroken',
    name: 'Unbroken',
    description: 'Win under the No Mercy trial — the Spire never repaired.',
    sparks: 400,
    earned: (run) => run.victoryClaimed && run.trials.includes('no_mercy'),
  },
  {
    id: 'duelist',
    name: 'Duelist',
    description: 'Win a run in which the Lance out-damaged every other tower.',
    sparks: 450,
    earned: (run) => {
      if (!run.victoryClaimed) return false
      const lance = run.damageByTower.lance ?? 0
      if (lance <= 0) return false
      return Object.entries(run.damageByTower).every(([type, dmg]) => type === 'lance' || dmg < lance)
    },
  },
  {
    id: 'unwavering',
    name: 'Unwavering',
    description: `Ride a lance's climb all the way to the ×${LANCE_MAX_STACKS} cap without letting go of the mark.`,
    sparks: 250,
    earned: (run) => run.maxRampStacks >= LANCE_MAX_STACKS,
  },
  {
    id: 'in_the_dark',
    name: 'Eyes Shut',
    description: 'Win under the Blackout trial — every wave arrived unseen.',
    sparks: 350,
    earned: (run) => run.victoryClaimed && run.trials.includes('blackout'),
  },
  {
    id: 'crucible_3',
    name: 'Thrice-Forged',
    description: 'Win at Crucible rank 3 or higher.',
    sparks: 350,
    earned: (run) => run.victoryClaimed && run.crucible >= 3,
  },
  {
    id: 'headlong',
    name: 'Headlong',
    description: 'Win a run in which you called six waves early.',
    sparks: 250,
    earned: (run) => run.victoryClaimed && (run.wavesCalled ?? 0) >= 6,
  },
  {
    id: 'finders_keepers',
    name: 'Finders, Keepers',
    description: 'Clear away a rock and find gold buried under it.',
    sparks: 60,
    earned: (run) => (run.cachesFound ?? 0) > 0,
  },
  {
    id: 'stand_fast',
    name: 'Stand Fast',
    description: 'Hold every last stand.',
    sparks: 300,
    earned: (_, meta) => STAND_IDS.every((id) => ((meta.stands?.[id] ?? 0) & STAR_HELD) !== 0),
  },
  {
    id: 'constellation',
    name: 'Constellation',
    description: 'Earn every star of every last stand.',
    sparks: 500,
    earned: (_, meta) => STAND_IDS.every((id) => starCount(meta.stands?.[id] ?? 0) === 3),
  },
  {
    id: 'perfect_cycle',
    name: 'Not One Stone',
    description: 'Win with the Spire at full health.',
    sparks: 300,
    earned: (run) => run.victoryClaimed && run.spireHp >= run.spireMaxHp,
  },
]

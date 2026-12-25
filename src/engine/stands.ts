import { ACHIEVEMENTS } from '../data/achievements'
import type { BiomeId } from '../data/biomes'
import type { AbilityId, EnemyType, MetaState, PendingSpawn, RelicId, RunState, StandId, TowerType } from './types'

// Last stands: short battles made by hand. The ground, the gold, the towers
// and every enemy are fixed, so each is a problem with an answer rather than
// a run. They touch no record but their own stars.

export interface StandDef {
  name: string
  brief: string
  hint: string // shown after a loss
  biome: BiomeId
  field: string // the seed its ground is drawn from
  hpPct: number // enemy health, for every wave
  gold: number
  spireHp: number
  towers: TowerType[]
  relics?: RelicId[]
  abilities?: AbilityId[]
  most: number // towers standing at the end, for the third star
  garrison?: [type: TowerType, cx: number, cy: number, tier: 1 | 2 | 3][] // already standing, and already used
  needs?: number // stars before it opens
  waves: [type: EnemyType, count: number, gap: number, after?: number][][]
}

export const STAR_HELD = 1
export const STAR_CLEAN = 2
export const STAR_SPARE = 4
export const STAR_SPARKS = 25
export const STARS = [STAR_HELD, STAR_CLEAN, STAR_SPARE]

export const STANDS: Record<StandId, StandDef> = {
  narrow_road: {
    name: 'The Narrow Road', brief: 'Arrows and cannon against a crowd, then the brutes behind it.',
    hint: 'Cannon hits everything near its mark, so set it where the road doubles back.',
    biome: 'verdant', field: 'narrow', hpPct: 100, gold: 290, spireHp: 10, towers: ['arrow', 'cannon'], most: 4,
    waves: [[['runner', 12, 12]], [['swarmling', 40, 5]], [['brute', 4, 40], ['runner', 15, 8, 60]]],
  },
  rookery: {
    name: 'The Rookery', brief: 'Nothing here walks. Cannon will not help you.',
    hint: 'Fliers ignore the road and head straight for the Spire. Guard the line they take.',
    biome: 'highlands', field: 'rookery', hpPct: 110, gold: 400, spireHp: 10, towers: ['arrow', 'cannon', 'frost', 'tesla'], most: 4,
    waves: [[['flier', 6, 30]], [['flier', 12, 16]], [['flier', 14, 14], ['boss3', 1, 0, 120]]],
  },
  shield_line: {
    name: 'The Shield Line', brief: 'Every shield shrugs off three hits. Many small shots, or a few that count?',
    hint: 'Fast shots strip shields. Slow, heavy ones are for what is left standing.',
    biome: 'frostfen', field: 'shields', hpPct: 120, gold: 420, spireHp: 10, towers: ['arrow', 'sniper', 'spikes', 'frost'], most: 5,
    waves: [[['shieldbearer', 4, 40]], [['shieldbearer', 6, 30], ['brute', 3, 40, 90]], [['shieldbearer', 9, 24], ['carrier', 2, 120, 60]]],
  },
  flood: {
    name: 'The Flood', brief: 'Three hundred of the smallest things there are.',
    hint: 'One wide blast is worth ten arrows here. Spikes go on the road itself.',
    biome: 'emberwaste', field: 'flood', hpPct: 85, gold: 450, spireHp: 12, towers: ['cannon', 'tesla', 'spikes'], most: 5,
    waves: [[['swarmling', 60, 4]], [['swarmling', 100, 3]], [['swarmling', 140, 2], ['runner', 30, 6, 80]]],
  },
  fever_ward: {
    name: 'The Fever Ward', brief: 'Mendwitches heal whatever walks beside them. Sappers silence your guns.',
    hint: 'Set a tower to aim at the strongest and it will find the menders.',
    biome: 'shore', field: 'fever', hpPct: 90, gold: 680, spireHp: 10, towers: ['arrow', 'sniper', 'frost', 'beacon'], most: 6,
    waves: [[['brute', 4, 30], ['healer', 1, 0, 45]], [['brute', 6, 26], ['healer', 2, 60, 40], ['sapper', 2, 60, 30]], [['brute', 8, 22], ['healer', 4, 40, 30], ['sapper', 3, 50, 20]]],
  },
  paupers: {
    name: 'The Pauper’s Siege', brief: 'Barely gold for a wall. A Mint pays after every wave, if you can spare it.',
    hint: 'Invest on the first wave, which is weak. By the third it is too late.',
    biome: 'barrows', field: 'pauper', hpPct: 85, gold: 210, spireHp: 12, towers: ['arrow', 'cannon', 'frost', 'mint'], most: 7,
    waves: [[['runner', 8, 16]], [['runner', 16, 10]], [['brute', 4, 40], ['swarmling', 20, 5]], [['brute', 6, 30], ['runner', 20, 8]], [['splitter', 6, 30], ['brute', 6, 30, 30]]],
  },
  lone_giant: {
    name: 'One Giant', brief: 'A single wave and a single enemy. It has all day, and you have one road.',
    hint: 'Frost buys time and a Beacon buys damage. A Lance grows stronger the longer it burns.',
    biome: 'riftlands', field: 'giant', hpPct: 260, gold: 740, spireHp: 5, towers: ['sniper', 'lance', 'frost', 'beacon'], most: 5,
    waves: [[['boss', 1, 0]]],
  },
  three_crowns: {
    name: 'Three Crowns', brief: 'Spirebreaker, Gravemind and Stormcaller, one after another, with their households.',
    hint: 'The last one flies. Keep gold back for it.',
    biome: 'verdant', field: 'crowns', hpPct: 150, gold: 1050, spireHp: 15, towers: ['arrow', 'cannon', 'frost', 'sniper', 'tesla', 'beacon', 'spikes'], most: 8,
    relics: ['ricochet_strings', 'winters_grip'], abilities: ['meteor'],
    waves: [[['runner', 12, 10], ['boss', 1, 0, 60]], [['shieldbearer', 4, 30], ['boss2', 1, 0, 60]], [['flier', 8, 20], ['boss3', 1, 0, 60]]],
  },
  old_garrison: {
    name: 'The Old Garrison', brief: 'Eight towers already stand, and whoever set them never saw the road. Sell, keep or mend: there is hardly any gold.',
    hint: 'A sold tower returns part of its price. Keep the few that reach the road and move the rest.',
    biome: 'verdant', field: 'garrison', hpPct: 95, gold: 120, spireHp: 10, towers: ['arrow', 'cannon', 'sniper'], most: 7, needs: 9,
    garrison: [['arrow', 3, 1, 2], ['arrow', 20, 1, 2], ['cannon', 2, 12, 2], ['arrow', 14, 2, 1], ['sniper', 21, 12, 1], ['cannon', 12, 12, 1], ['arrow', 6, 12, 1], ['arrow', 17, 12, 1]],
    waves: [[['runner', 15, 12]], [['brute', 5, 36], ['swarmling', 20, 5]], [['brute', 7, 30], ['runner', 20, 8]], [['splitter', 6, 30], ['shieldbearer', 4, 40, 60]]],
  },
  nothing_but_nails: {
    name: 'Nothing but Nails', brief: 'The armory has Spikes, and nothing else at all.',
    hint: 'Spikes lie on the road and strike everything that crosses. Put them where the crowd is slowest, and upgrade.',
    biome: 'frostfen', field: 'nails', hpPct: 60, gold: 600, spireHp: 12, towers: ['spikes'], most: 15, needs: 9,
    waves: [[['runner', 15, 10]], [['swarmling', 24, 6], ['brute', 1, 0, 40]], [['brute', 10, 26]], [['splitter', 8, 30], ['brute', 8, 24, 30]]],
  },
  witching_hour: {
    name: 'The Witching Hour', brief: 'Wraiths step out of the world and back into it. Nothing can touch them while they are gone.',
    hint: 'Slow them and they spend longer in reach. Overlap your towers so one is always ready when they return.',
    biome: 'barrows', field: 'witching', hpPct: 85, gold: 680, spireHp: 10, towers: ['frost', 'tesla', 'arrow', 'beacon'], abilities: ['frost_nova'], most: 6, needs: 9,
    waves: [[['wraith', 5, 30]], [['wraith', 9, 22], ['healer', 2, 60, 40]], [['wraith', 14, 16], ['healer', 3, 50, 30]]],
  },
  last_light: {
    name: 'The Last Light', brief: 'One health. The Hollow Sovereign. Everything you have learned.',
    hint: 'It raises its guard on a rhythm. Save the Meteor and the heavy shots for when the core lies open.',
    biome: 'emberwaste', field: 'lastlight', hpPct: 320, gold: 2300, spireHp: 1, towers: ['arrow', 'cannon', 'frost', 'tesla', 'sniper', 'lance', 'beacon', 'spikes'], most: 10, needs: 18,
    relics: ['longsight', 'heavy_powder', 'keen_sights'], abilities: ['meteor', 'frost_nova', 'bulwark'],
    waves: [[['swarmling', 40, 5], ['brute', 4, 40]], [['shieldbearer', 6, 26], ['wraith', 6, 26, 40]], [['boss_final', 1, 0]]],
  },
}
export const STAND_IDS = Object.keys(STANDS) as StandId[]

export const standSeed = (id: StandId): string => `stand-${id}`
export const standOf = (s: RunState): StandDef | null => (s.stand ? STANDS[s.stand] : null)
export function standFor(seed: string): StandId | null {
  const id = seed.startsWith('stand-') ? seed.slice(6) : ''
  return Object.hasOwn(STANDS, id) ? (id as StandId) : null
}

/** A run made over into a stand: its own ground, purse and tools, and nothing on offer. */
export function takeStand(s: RunState, id: StandId): RunState {
  const def = STANDS[id]
  s.stand = id
  s.biome = def.biome
  s.mapSeed = def.field
  s.gold = def.gold
  s.spireHp = s.spireMaxHp = def.spireHp
  s.availableTowers = [...def.towers]
  s.relics = [...(def.relics ?? [])]
  s.abilities = Object.fromEntries((def.abilities ?? []).map((a) => [a, 0]))
  s.boonOffer = null
  s.hpScalePct = def.hpPct
  // Old towers have seen use: they sell for a used tower's price.
  s.towers = (def.garrison ?? []).map(([type, cx, cy, tier], i) => ({
    id: i + 1, type, tier, spec: null, enhance: 0, cell: { cx, cy }, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 1,
  }))
  s.nextEntityId = s.towers.length + 1
  return s
}

/** The enemies of one wave, in the order they arrive. */
export function standWave(def: StandDef, wave: number): PendingSpawn[] {
  return (def.waves[wave - 1] ?? [])
    .flatMap(([type, count, gap, after = 0]) => Array.from({ length: count }, (_, i) => ({ type, tick: after + i * gap })))
    .sort((a, b) => a.tick - b.tick)
}

/** The stars a finished stand earned, as bits. */
export function starsFor(s: RunState): number {
  const def = standOf(s)
  if (!def || s.phase !== 'victory') return 0
  return STAR_HELD + ((s.leaks ?? []).length === 0 ? STAR_CLEAN : 0) + (s.towers.length <= def.most ? STAR_SPARE : 0)
}
export const starsHeld = (meta: MetaState): number => STAND_IDS.reduce((sum, id) => sum + starCount(meta.stands?.[id] ?? 0), 0)
export const standOpen = (meta: MetaState, id: StandId): boolean => starsHeld(meta) >= (STANDS[id].needs ?? 0)
export const starCount = (stars: number): number => STARS.filter((bit) => (stars & bit) !== 0).length

export interface StandPay { stars: number; fresh: number; sparks: number; earned: string[] }

/** Bank a finished stand. Stars add up over attempts, and each pays once. */
export function settleStand(meta: MetaState, s: RunState): StandPay & { meta: MetaState } {
  const stars = starsFor(s)
  const before = (s.stand && meta.stands?.[s.stand]) || 0
  const fresh = stars & ~before
  if (!s.stand || fresh === 0) return { meta, stars, fresh, sparks: 0, earned: [] }
  const starred = { ...meta, stands: { ...meta.stands, [s.stand]: before | stars } }
  // Only the stands' own two: nothing else counts what happens here.
  const won = ACHIEVEMENTS.filter((a) => ['stand_fast', 'constellation'].includes(a.id) && !meta.achievements.includes(a.id) && a.earned(s, starred))
  const sparks = starCount(fresh) * STAR_SPARKS + won.reduce((sum, a) => sum + a.sparks, 0)
  return {
    meta: {
      ...starred,
      achievements: [...meta.achievements, ...won.map((a) => a.id)],
      sparks: meta.sparks + sparks,
      totalSparks: meta.totalSparks + sparks,
      cycleSparks: (meta.cycleSparks ?? 0) + sparks,
    },
    stars, fresh, sparks, earned: won.map((a) => a.name),
  }
}

// Palette and per-biome theming: every colour the battlefield uses, plus the
// terrain look each biome paints with. Split out of render.ts — it was the
// only part of the renderer with no drawing in it at all.


import type { MapDef } from '../../data/maps'
import type { ChampionTrait, TowerType } from '../../engine/types'
import { settings } from '../settings'
export const CELL_PX = 34


export const ENEMY_COLORS: Record<string, string> = {
  runner: '#f7768e',
  swarmling: '#ff9e64',
  brute: '#db4b4b',
  shieldbearer: '#c0caf5',
  flier: '#7aa2f7',
  healer: '#9ece6a',
  splitter: '#d19a66',
  splitling: '#f0a45d',
  wraith: '#9aa5ce',
  carrier: '#d16d9e',
  sapper: '#e8b04a',
  herald: '#ff8f5a',
  goldback: '#ffd34d',
  thornhog: '#8a9a4a',
  rimestrider: '#9fdcff',
  slagback: '#ff8a3c',
  cliff_ram: '#c79a5e',
  riftshade: '#a98bff',
  shellback: '#e8c9a0',
  wight: '#b9d3c0',
  boss: '#ff007c',
  boss2: '#c53b53',
  boss3: '#ffc777',
  boss4: '#b39dff',
  boss5: '#7fbf5f',
  boss6: '#8fd6e8',
  boss_final: '#ffe6ad',
}


// A champion wears its trait.
export const CHAMPION_COLORS: Record<ChampionTrait, string> = {
  swift: '#ffd166',
  ironhide: '#c3ccd9',
  warded: '#8ab8ff',
  undying: '#8ee08a',
  marshal: '#ff9a5c',
  twice_born: '#d79bff',
}

// High-visibility alternates, derived from the Okabe–Ito colorblind-safe
// palette: hues separate under deuteranopia/protanopia and lightness steps
// disambiguate the rest. Body shapes already differ per type; color assist
// makes the palette pull in the same direction instead of against it.
export const ENEMY_COLORS_ASSIST: Record<string, string> = {
  runner: '#e69f00', // orange
  swarmling: '#f0e442', // yellow
  brute: '#d55e00', // vermillion
  shieldbearer: '#ffffff', // white
  flier: '#56b4e9', // sky blue
  healer: '#009e73', // bluish green
  splitter: '#cc79a7', // reddish purple
  splitling: '#e7b3d0', // lighter step of splitter
  wraith: '#999999', // grey
  carrier: '#aa4499', // deep purple
  sapper: '#ddaa33', // ochre
  herald: '#ff7755', // coral
  goldback: '#ffe94d', // bright gold
  thornhog: '#aabb44', // olive
  rimestrider: '#bbeeff', // ice
  slagback: '#ee7733', // orange
  cliff_ram: '#ccaa77', // sand
  riftshade: '#bb99ff', // violet
  shellback: '#eeddbb', // cream
  wight: '#ccddcc', // bone
  boss: '#ee3377', // magenta
  boss2: '#0077bb', // strong blue
  boss3: '#eecc66', // pale gold
  boss4: '#ddccff', // pale violet
  boss5: '#117733', // deep green
  boss6: '#66ccee', // sky blue (Okabe–Ito adjacent)
  boss_final: '#fff3c4', // near white
}


// Live palette lookup: reads the settings singleton each call, so toggling
// color assist recolors the very next frame.
export function enemyColor(type: string): string {
  const table = settings.colorAssist ? ENEMY_COLORS_ASSIST : ENEMY_COLORS
  return table[type] ?? ENEMY_COLORS[type] ?? '#ffd76e'
}


const TOWER_BEAM_COLORS: Record<string, string> = {
  arrow: '#9ece6a',
  cannon: '#e0af68',
  frost: '#7dcfff',
  tesla: '#bb9af7',
  sniper: '#73daca',
  lance: '#f7768e',
  spikes: '#c3ccd9',
}
// Okabe–Ito hues: arrow green vs lance red is the classic confusable pair.
const TOWER_BEAM_COLORS_ASSIST: Record<string, string> = {
  arrow: '#f0e442', // yellow
  cannon: '#e69f00', // orange
  frost: '#56b4e9', // sky blue
  tesla: '#cc79a7', // reddish purple
  sniper: '#009e73', // bluish green
  lance: '#d55e00', // vermillion
  spikes: '#e8eef6',
}
export function towerBeamColor(type: string): string {
  return (settings.colorAssist ? TOWER_BEAM_COLORS_ASSIST[type] : TOWER_BEAM_COLORS[type]) ?? '#ffffff'
}

export const COLORS = {
  bg: '#19232c',
  gridLine: '#151b28',
  rock: '#2c3448',
  rockEdge: '#3a445c',
  path: '#324349',
  spawn: '#8856ff',
  spire: '#e5c07b',
  towers: {
    arrow: '#9ece6a',
    cannon: '#e0af68',
    frost: '#7dcfff',
    tesla: '#bb9af7',
    sniper: '#73daca',
    mint: '#e5c07b',
    beacon: '#ff9e64',
    lance: '#f7768e',
    spikes: '#c3ccd9',
  } as Record<TowerType, string>,
  hpBack: '#30354a',
  hpFill: '#9ece6a',
  ghostOk: 'rgba(158, 206, 106, 0.35)',
  ghostBad: 'rgba(219, 75, 75, 0.35)',
  range: 'rgba(255, 255, 255, 0.08)',
  rangeEdge: 'rgba(255, 255, 255, 0.25)',
}


// Per-map terrain palettes: each battlefield reads distinct at a glance.
// Presentation only — the sim never sees color. Keyed by map name so map
// reordering can't silently swap themes.
export type PropKind = 'tuft' | 'puddle' | 'crack' | 'pebbles' | 'bones' | 'ember'


export interface MapTheme {
  bg: string
  checker: string
  path: string
  gridLine: string
  rock: string
  rockEdge: string
  mote: string // ambient drifting particles: fireflies, spray, dust, embers
  props: PropKind // scattered ground detail baked into the terrain layer
  propColor: string
}


export const DEFAULT_THEME: MapTheme = {
  bg: COLORS.bg,
  checker: '#0d1119',
  path: COLORS.path,
  gridLine: COLORS.gridLine,
  rock: COLORS.rock,
  rockEdge: COLORS.rockEdge,
  mote: '#9aa5ce',
  props: 'pebbles',
  propColor: '#2a3248',
}


export const MAP_THEMES: Record<string, MapTheme> = {
  // Verdant lowlands: mossy greens, drifting fireflies.
  Greenfield: { bg: '#183932', checker: '#1d4036', path: '#647259', gridLine: '#152f2a', rock: '#354c48', rockEdge: '#708e77', mote: '#b8e08a', props: 'tuft', propColor: '#629362' },
  // Flooded cuts: cold blue slate, hanging spray.
  'The Channels': { bg: '#183049', checker: '#1d3851', path: '#48798a', gridLine: '#132133', rock: '#364e69', rockEdge: '#7cacc2', mote: '#8fd0ff', props: 'puddle', propColor: '#1a2c44' },
  // Fortress stone: neutral grey masonry, settling dust.
  'The Bulwark': { bg: '#0f0f12', checker: '#131318', path: '#17171e', gridLine: '#1d1d26', rock: '#34343f', rockEdge: '#4a4a59', mote: '#9a9aa8', props: 'crack', propColor: '#232329' },
  // Sun-scoured desert: warm sand on the wind.
  'The Serpent': { bg: '#302625', checker: '#392e29', path: '#81674c', gridLine: '#2a2115', rock: '#604938', rockEdge: '#b29267', mote: '#e0c080', props: 'pebbles', propColor: '#71573d' },
  // Ashen wastes: scorched violet dusk, rising embers.
  Crossroads: { bg: '#100b14', checker: '#150e1b', path: '#1b1223', gridLine: '#23172e', rock: '#3a2c4a', rockEdge: '#503e66', mote: '#c586e0', props: 'bones', propColor: '#4a3c5c' },
  // Split country at dusk: violet slate over a cold glow from below.
  'The Riftlands': { bg: '#23223a', checker: '#292844', path: '#6d6788', gridLine: '#1b1a2d', rock: '#454163', rockEdge: '#9088b8', mote: '#8fe0d4', props: 'crack', propColor: '#3a3859' },
  // Salt flats under a grey-gold sky.
  'The Drowned Shore': { bg: '#4b4a33', checker: '#525038', path: '#a3926b', gridLine: '#3d3d2b', rock: '#4c5655', rockEdge: '#93a19a', mote: '#d7ecec', props: 'tuft', propColor: '#a7ad68' },
  // Burial country after sundown: heather and wet slate, with something lit under it.
  'The Barrows': { bg: '#383244', checker: '#3f394d', path: '#877b84', gridLine: '#2c2737', rock: '#454a52', rockEdge: '#8f98a0', mote: '#a8f0cf', props: 'tuft', propColor: '#7d5f86' },
  // Forge iron: rust and heat, sparks off the anvil.
  'The Gauntlet': { bg: '#291922', checker: '#321e25', path: '#855143', gridLine: '#2b1a12', rock: '#51343a', rockEdge: '#b26b50', mote: '#ff9d5c', props: 'ember', propColor: '#5c2f16' },
}


// Generated battlefields carry their biome's display name; each aliases a
// fitting palette (Frostfen borrows the cold Channels slate, Ember Waste the
// forge heat, the Highlands the desert mesa tones).
const BIOME_THEME_ALIAS: Record<string, string> = {
  'Verdant Reach': 'Greenfield',
  Frostfen: 'The Channels',
  'Ember Waste': 'The Gauntlet',
  'The Highlands': 'The Serpent',
}


export function mapTheme(map: MapDef): MapTheme {
  return MAP_THEMES[map.name] ?? MAP_THEMES[BIOME_THEME_ALIAS[map.name] ?? ''] ?? DEFAULT_THEME
}

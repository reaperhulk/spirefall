import type { CellPos } from '../engine/types'

// Map layouts as string art: '.' open ground, '#' rock, 'S' spawn gate,
// 'T' the Spire. Every row must be exactly WIDTH chars; parse() validates.
export const MAP_WIDTH = 24
export const MAP_HEIGHT = 14

import type { BiomeId } from './biomes'

export interface MapDef {
  id: number
  name: string
  situation?: string
  tactic?: string
  width: number
  height: number
  rocks: boolean[] // index = cy * width + cx
  spawn: CellPos
  spire: CellPos
  // Biome terrain (generated maps; empty on the fixed legacy layouts):
  biome: BiomeId | null
  marsh: boolean[] // soft ground: unbuildable, slows ground enemies
  mesa: boolean[] // high ground: enemy-impassable, buildable, +range
  vents: number[] // cell indices of eruption fissures
  // Riftlands only. Gorge cells are also rocks (impassable, unbuildable), so
  // these two flags carry just what differs from any other rock or ground.
  chasm?: boolean[]
  bridge?: boolean[] // walkable, unbuildable, and exposed to fire
  cairns?: number[] // the Barrows: cells of the standing stones (also rocks)
  tidal?: boolean[] // the Drowned Shore: wet sand (as marsh) at low water, sea (as rock) at high
  uncleared?: MapDef // as generated, before any rock was paid away
  otherTide?: MapDef // the same shore at the other state of the tide
}

const ART: { name: string; rows: string[] }[] = [
  {
    name: 'Greenfield',
    rows: [
      '........................',
      '........................',
      '......#........#........',
      '........................',
      '...#................#...',
      '........................',
      'S......................T',
      '........................',
      '...#................#...',
      '........................',
      '......#........#........',
      '........................',
      '........................',
      '........................',
    ],
  },
  {
    name: 'The Channels',
    rows: [
      '........................',
      '..######......######....',
      '........................',
      '........................',
      '..####....####....####..',
      '........................',
      'S......................T',
      '........................',
      '..####....####....####..',
      '........................',
      '........................',
      '..######......######....',
      '........................',
      '........................',
    ],
  },
  {
    name: 'The Bulwark',
    rows: [
      '........................',
      '........................',
      '........##....##........',
      '........#......#........',
      '........................',
      '...........##...........',
      'S.........#..#.........T',
      '...........##...........',
      '........................',
      '........#......#........',
      '........##....##........',
      '........................',
      '........................',
      '........................',
    ],
  },
  {
    name: 'The Serpent',
    rows: [
      '....#.........#.........',
      '....#.........#.........',
      '....#.........#.........',
      '....#.........#.........',
      '....#....#....#....#....',
      '....#....#....#....#....',
      'S...#....#....#....#...T',
      '....#....#....#....#....',
      '....#....#....#....#....',
      '....#....#....#....#....',
      '.........#.........#....',
      '.........#.........#....',
      '.........#.........#....',
      '.........#.........#....',
    ],
  },
  {
    name: 'Crossroads',
    rows: [
      '........................',
      '........................',
      '.....#............#.....',
      '.....#............#.....',
      '.....#............#.....',
      '..........####..........',
      'S.........####.........T',
      '..........####..........',
      '..........####..........',
      '.....#............#.....',
      '.....#............#.....',
      '.....#............#.....',
      '........................',
      '........................',
    ],
  },
  {
    // Picker-only (see RANDOM_MAP_POOL): a forced serpentine — the horde
    // marches the full switchback and every corridor is a kill box, but the
    // gaps are wide enough that mazing them still matters.
    name: 'The Gauntlet',
    rows: [
      'S.......................',
      '........................',
      '....####################',
      '........................',
      '........................',
      '........................',
      '####################....',
      '........................',
      '........................',
      '........................',
      '....####################',
      '........................',
      '........................',
      '.......................T',
    ],
  },
]

function parse(id: number, name: string, rows: string[]): MapDef {
  if (rows.length !== MAP_HEIGHT) throw new Error(`map ${name}: expected ${MAP_HEIGHT} rows, got ${rows.length}`)
  const rocks: boolean[] = new Array<boolean>(MAP_WIDTH * MAP_HEIGHT).fill(false)
  let spawn: CellPos | null = null
  let spire: CellPos | null = null
  rows.forEach((row, cy) => {
    if (row.length !== MAP_WIDTH) throw new Error(`map ${name} row ${cy}: expected ${MAP_WIDTH} chars, got ${row.length}`)
    for (let cx = 0; cx < MAP_WIDTH; cx++) {
      const ch = row[cx]
      if (ch === '#') rocks[cy * MAP_WIDTH + cx] = true
      else if (ch === 'S') spawn = { cx, cy }
      else if (ch === 'T') spire = { cx, cy }
      else if (ch !== '.') throw new Error(`map ${name}: unknown char '${ch}'`)
    }
  })
  if (!spawn || !spire) throw new Error(`map ${name}: missing spawn or spire`)
  return { id, name, width: MAP_WIDTH, height: MAP_HEIGHT, rocks, spawn, spire, biome: null, marsh: [], mesa: [], vents: [] }
}

export const MAPS: MapDef[] = ART.map((a, i) => parse(i, a.name, a.rows))

// The seed's map roll draws from the first N maps only. Maps past the pool
// are picker-only: adding one never shifts existing seed→map assignments,
// so goldens, the balance envelope, and shared daily seeds stay stable.
export const RANDOM_MAP_POOL = 5

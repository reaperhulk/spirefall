import { withCleared } from './clearing'
import { BIOMES, highTide, type BiomeId } from '../data/biomes'
import { MAP_HEIGHT, MAP_WIDTH, type MapDef } from '../data/maps'
import { blockedGrid, cellIndex, distanceField, getMap, pathFrom } from './grid'
import { deriveStream, nextInt, rngFromSeed, type Rng } from './rng'
import type { CellPos } from './types'

// Seeded battlefield generation: the biome owns the RULES (feature mix,
// density), the seed owns the STRUCTURE. Pure and deterministic — the
// generator draws from its own local stream derived from (seed, biome,
// attempt), so it can never disturb the run's wave/combat/relic streams.

// A generated layout must be playable: gate reaches Spire with no towers,
// and there's enough open ground to actually build a defense.
const MIN_BUILDABLE_CELLS = 160

interface Draw {
  rng: Rng
}

function draw(d: Draw, min: number, max: number): number {
  const r = nextInt(d.rng, min, max)
  d.rng = r.rng
  return r.value
}

// Drop a blob of `size` cells by seeded random walk from a center.
function blob(d: Draw, grid: boolean[], center: CellPos, size: number, forbidden: (c: CellPos) => boolean): void {
  let c = { ...center }
  for (let i = 0; i < size; i++) {
    if (c.cx >= 1 && c.cx < MAP_WIDTH - 1 && c.cy >= 0 && c.cy < MAP_HEIGHT && !forbidden(c)) {
      grid[c.cy * MAP_WIDTH + c.cx] = true
    }
    const dir = draw(d, 0, 3)
    c = {
      cx: c.cx + (dir === 0 ? 1 : dir === 1 ? -1 : 0),
      cy: c.cy + (dir === 2 ? 1 : dir === 3 ? -1 : 0),
    }
  }
}

// One gorge, two cells wide, wandering from the top edge to the bottom. Each
// third of the field gets a bridge, so there is always a shortest crossing and
// always another one to send the horde to.
function carveChasm(d: Draw, map: MapDef): void {
  const chasm = new Array<boolean>(map.rocks.length).fill(false)
  const bridge = new Array<boolean>(map.rocks.length).fill(false)
  const crossings = [draw(d, 1, 3), draw(d, 5, 8), draw(d, 10, 12)]
  let left = draw(d, 9, 13)
  for (let cy = 0; cy < map.height; cy++) {
    // Bridges run straight: the gorge only bends between them.
    if (cy > 0 && !crossings.includes(cy) && !crossings.includes(cy - 1)) {
      left = Math.max(8, Math.min(14, left + draw(d, -1, 1)))
    }
    const row = cy * map.width
    const spans = crossings.includes(cy)
    for (let cx = left; cx < left + 2; cx++) {
      chasm[row + cx] = !spans
      bridge[row + cx] = spans
      map.rocks[row + cx] = !spans
    }
    // Both bridgeheads stay clear of scattered rock.
    if (spans) for (const cx of [left - 2, left - 1, left + 2, left + 3]) map.rocks[row + cx] = false
  }
  map.chasm = chasm
  map.bridge = bridge
}

// A strip of sand from edge to edge, six cells wide. Two stone causeways, two
// cells across, stay dry near the ends of it, and one islet sits in the middle
// where a few towers can cover the short way over.
function floodShore(d: Draw, map: MapDef): void {
  const tidal = new Array<boolean>(map.rocks.length).fill(false)
  const north = draw(d, 1, 2)
  const south = draw(d, 11, 12)
  const islet = draw(d, 5, 7)
  let left = draw(d, 8, 10)
  for (let cy = 0; cy < map.height; cy++) {
    const dry = cy === north || cy === north - 1 || cy === south || cy === south - 1
    if (cy > 0 && !dry) left = Math.max(7, Math.min(11, left + draw(d, -1, 1)))
    const row = cy * map.width
    // The causeways and their landings stay clear of scattered rock.
    for (let cx = left - 2; cx < left + 8; cx++) map.rocks[row + cx] = false
    if (dry) continue
    for (let cx = left; cx < left + 6; cx++) {
      const onIslet = (cy === islet || cy === islet + 1) && (cx === left + 2 || cx === left + 3)
      tidal[row + cx] = !onIslet
    }
  }
  map.tidal = tidal
  map.marsh = tidal.slice()
  linkTides(map)
}

/** Builds the high-water twin of a low-water map and ties the two together. */
function linkTides(low: MapDef): void {
  const high: MapDef = { ...low, marsh: low.marsh.map(() => false), rocks: low.rocks.map((r, i) => r || low.tidal![i]!), otherTide: low }
  low.otherTide = high
}

// Three cairns, each a step or two off the road the horde takes over bare
// ground: one a short walk from the gate, where a first defence can use it,
// one halfway, and one on the last stretch.
function raiseCairns(map: MapDef, seed: string): void {
  const d: Draw = { rng: deriveStream(seed, 'cairns') }
  const road = pathFrom(map, distanceField(map, blockedGrid(map, [])), map.spawn)
  const onRoad = new Set(road.map((c) => cellIndex(map, c)))
  const cairns: number[] = []
  for (const mid of [3, Math.floor(road.length / 2), Math.floor((road.length * 4) / 5)]) {
    const spots: number[] = []
    for (const c of road.slice(mid - 1, mid + 2)) {
      for (const [dx, dy] of [[0, 2], [0, -2], [2, 0], [-2, 0], [0, 1], [0, -1]] as const) {
        const cell = { cx: c.cx + dx, cy: c.cy + dy }
        if (cell.cx < 3 || cell.cx > map.width - 4 || cell.cy < 1 || cell.cy > map.height - 2) continue
        const i = cellIndex(map, cell)
        if (!onRoad.has(i) && !map.rocks[i] && !map.mesa[i] && !cairns.includes(i)) spots.push(i)
      }
    }
    if (spots.length === 0) continue
    const spot = spots[draw(d, 0, spots.length - 1)]!
    map.rocks[spot] = true
    if (playable(map)) cairns.push(spot)
    else map.rocks[spot] = false
  }
  map.cairns = cairns
}

function attempt(biome: BiomeId, mapSeed: string, salt: number): MapDef {
  const def = BIOMES[biome]
  const d: Draw = { rng: rngFromSeed(`${mapSeed} biome-${biome} ${salt}`) }

  // Gates stay in the CENTER band: a near-edge gate opens a wide flank
  // detour that a gate-anchored early defense cannot cover — fresh runs
  // collapsed at wave ~5 on edge rolls. Rock structure carries the variety.
  const spawn = { cx: 0, cy: draw(d, 5, MAP_HEIGHT - 6) }
  const spire = { cx: MAP_WIDTH - 1, cy: draw(d, 5, MAP_HEIGHT - 6) }
  const size = MAP_WIDTH * MAP_HEIGHT
  const rocks: boolean[] = new Array<boolean>(size).fill(false)
  const marsh: boolean[] = new Array<boolean>(size).fill(false)
  const mesa: boolean[] = new Array<boolean>(size).fill(false)
  const vents: number[] = []

  // Keep the gate mouths open: nothing lands within 2 cells of either.
  const nearGate = (c: CellPos): boolean =>
    (Math.abs(c.cx - spawn.cx) <= 2 && Math.abs(c.cy - spawn.cy) <= 2) ||
    (Math.abs(c.cx - spire.cx) <= 2 && Math.abs(c.cy - spire.cy) <= 2)

  const clusters = draw(d, def.rockClusters[0], def.rockClusters[1])
  for (let i = 0; i < clusters; i++) {
    const center = { cx: draw(d, 2, MAP_WIDTH - 3), cy: draw(d, 1, MAP_HEIGHT - 2) }
    blob(d, rocks, center, draw(d, def.rockClusterSize[0], def.rockClusterSize[1]), nearGate)
  }

  if (def.marshBlobs[1] > 0) {
    const blobs = draw(d, def.marshBlobs[0], def.marshBlobs[1])
    for (let i = 0; i < blobs; i++) {
      const center = { cx: draw(d, 2, MAP_WIDTH - 3), cy: draw(d, 1, MAP_HEIGHT - 2) }
      blob(d, marsh, center, draw(d, def.marshBlobSize[0], def.marshBlobSize[1]), (c) => nearGate(c) || rocks[c.cy * MAP_WIDTH + c.cx]!)
    }
  }

  if (def.mesaClusters[1] > 0) {
    const clusters2 = draw(d, def.mesaClusters[0], def.mesaClusters[1])
    for (let i = 0; i < clusters2; i++) {
      const center = { cx: draw(d, 3, MAP_WIDTH - 4), cy: draw(d, 1, MAP_HEIGHT - 2) }
      blob(d, mesa, center, draw(d, def.mesaClusterSize[0], def.mesaClusterSize[1]), (c) => nearGate(c) || rocks[c.cy * MAP_WIDTH + c.cx]!)
    }
  }

  const map: MapDef = {
    id: -1, // generated maps live outside the fixed registry
    name: BIOMES[biome].name,
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    rocks,
    spawn,
    spire,
    biome,
    marsh,
    mesa,
    vents,
  }

  if (def.chasm) carveChasm(d, map)
  if (def.tide) floodShore(d, map)

  if (def.vents[1] > 0) {
    const count = draw(d, def.vents[0], def.vents[1])
    for (let i = 0; i < count; ) {
      const c = { cx: draw(d, 4, MAP_WIDTH - 5), cy: draw(d, 1, MAP_HEIGHT - 2) }
      const idx = cellIndex(map, c)
      i++
      if (!rocks[idx] && !mesa[idx] && !nearGate(c) && !vents.includes(idx)) vents.push(idx)
    }
  }

  return map
}

function playable(map: MapDef): boolean {
  const field = distanceField(map, blockedGrid(map, []))
  if (field[cellIndex(map, map.spawn)] === -1) return false
  if (map.otherTide) {
    const flooded = map.otherTide
    if (distanceField(flooded, blockedGrid(flooded, []))[cellIndex(map, map.spawn)] === -1) return false
  }
  let buildable = 0
  for (let i = 0; i < map.rocks.length; i++) {
    if (!map.rocks[i] && !map.marsh[i] && !map.bridge?.[i]) buildable += 1
  }
  return buildable >= MIN_BUILDABLE_CELLS
}

export function generateMap(biome: BiomeId, mapSeed: string): MapDef {
  for (let salt = 0; salt < 8; salt++) {
    const map = attempt(biome, mapSeed, salt)
    if (playable(map)) return map
  }
  // Statistically unreachable (8 independent rolls), but the engine never
  // throws mid-run: fall back to a bare, always-playable field.
  const fallback = attempt(biome, mapSeed, 0)
  fallback.rocks.fill(false)
  fallback.mesa.fill(false)
  fallback.marsh.fill(false)
  fallback.vents.length = 0
  delete fallback.chasm
  delete fallback.tidal
  delete fallback.otherTide
  delete fallback.bridge
  return fallback
}

// Authored strategic structures over seeded biome detail. Broad openings
// retain build freedom; failed combinations fall back to the original roll.
export const authoredPattern = (seed: string): number => nextInt(rngFromSeed(`${seed}:structure`), 0, 2).value
export function authoredMap(biome: BiomeId, seed: string): MapDef {
  const map = generateMap(biome, seed)
  const original = map.rocks.slice()
  const pattern = authoredPattern(seed)
  for (let y = 1; y < map.height - 1; y++) {
    if (pattern === 0) {
      if (y < 8) map.rocks[y * map.width + 9] = true
      if (y > 5) map.rocks[y * map.width + 16] = true
    } else if (pattern === 1) {
      if (y < 5 || y > 9) map.rocks[y * map.width + 12] = true
    } else if (y > 4 && y < 10) {
      map.rocks[y * map.width + 12] = true
      map.mesa[y * map.width + 10] = !map.marsh[y * map.width + 10]
    }
  }
  if (!playable(map)) map.rocks = original
  return map
}

// Six recognizable tactical situations. Terrain is versioned independently
// of random streams, so imported runs never silently receive a new maze.
export function tacticalMap(biome: BiomeId, seed: string): MapDef {
  if (BIOMES[biome].chasm) {
    // The gorge is the structure; ramparts across it would only seal bridges.
    const map = generateMap(biome, seed)
    map.situation = 'Three crossings'
    map.tactic = 'Wall off the short crossing to send the horde to the bridge your towers already cover.'
    return map
  }
  if (BIOMES[biome].tide) {
    const map = generateMap(biome, seed)
    for (const m of [map, map.otherTide]) {
      if (!m) continue
      m.situation = 'Two waves ebb, two waves flood'
      m.tactic = 'Low water opens the sand; high water sends the horde round by a causeway. Cover the ground both roads share, near the gate and near the Spire.'
    }
    return map
  }
  const pattern = nextInt(rngFromSeed(`${seed}:tactics`), 0, 5).value
  const map = pattern < 3 ? authoredMap(biome, seed) : generateMap(biome, seed)
  const original = { rocks: map.rocks.slice(), mesa: map.mesa.slice(), marsh: map.marsh.slice() }
  const situations = [
    ['Broken ramparts', 'Use the gaps as firing lanes; reserve a rear line for fliers.'],
    ['The watchroad', 'Choose which bend to fortify, then cover the exposed final approach.'],
    ['Old fort', 'Use the central fort as an anchor; leave room for splash coverage.'],
    ['Forked causeway', 'A central island creates two approaches. Your placements decide which remains open.'],
    ['Twin overlooks', 'Build on raised ground at both ends to cover the entrance and protect the Spire.'],
    ['The sluice', 'Staggered baffles create repeated firing windows; spread control between turns.'],
  ]
  const set = (x: number, y: number, raised = false) => {
    const n = y * map.width + x
    map.rocks[n] = !raised; map.mesa[n] = raised; map.marsh[n] = false
  }
  if (pattern === 3) {
    for (let x = 10; x <= 13; x++) for (let y = 5; y <= 8; y++) set(x, y)
    set(8, 4, true); set(15, 9, true)
  } else if (pattern === 4) {
    for (const x of [6, 17]) for (const y of [3, 4, 9, 10]) set(x, y, true)
  } else if (pattern === 5) {
    for (let y = 3; y <= 7; y++) set(8, y)
    for (let y = 7; y <= 11; y++) set(16, y)
  }
  if (!playable(map)) Object.assign(map, original)
  if (BIOMES[biome].cairns) raiseCairns(map, seed)
  // Patterns 0–2 build an authored structure, which rolls its OWN pattern:
  // name the battlefield after the structure it actually has.
  const named = pattern < 3 ? authoredPattern(seed) : pattern
  map.situation = situations[named]![0]!
  map.tactic = map.cairns ? 'Fell the horde beside the cairns: each one that fills burns whatever still walks near it.' : situations[named]![1]!
  return map
}

// The run's battlefield. Generated maps are pure functions of (biome, seed),
// memoized because callers ask every tick; legacy saves (mapSeed === '')
// still resolve through the fixed-map registry.
const genCache = new Map<string, MapDef>()

export function getRunMap(s: { mapId: number; biome: BiomeId; mapSeed: string; layoutVersion?: number; wave?: number; phase?: string; cleared?: number[] }): MapDef {
  if (s.mapSeed === '') return getMap(s.mapId)
  const key = `${s.layoutVersion ?? 1}:${s.biome}:${s.mapSeed}`
  let map = genCache.get(key)
  if (!map) {
    map = s.layoutVersion === 3 ? tacticalMap(s.biome, s.mapSeed) : s.layoutVersion === 2 ? authoredMap(s.biome, s.mapSeed) : generateMap(s.biome, s.mapSeed)
    if (genCache.size > 64) genCache.clear() // long sessions: bots churn seeds
    genCache.set(key, map)
  }
  // The tide turns between waves: building already shows the water the next
  // wave will find.
  if (map.otherTide && highTide((s.wave ?? 0) + (s.phase === 'build' ? 1 : 0))) map = map.otherTide
  return s.cleared ? withCleared(map, s.cleared) : map
}

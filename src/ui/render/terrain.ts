// The ground: the cached terrain bake (rocks, marsh, mesas, vents, props) and
// the battle scars stamped on top of it. Both are canvas caches keyed by map,
// which is why they live together and away from the per-frame passes.


// --- battle scars -----------------------------------------------------------
// A persistent decal canvas the same size as the field: every kill stamps a
// small scorch + color fleck, and the whole layer slowly fades, so heavy
// fighting visibly scars the ground where it happened. Keyed by map+seed —
// a new run starts on clean earth.

import type { BiomeId } from '../../data/biomes'
import { MAP_HEIGHT, MAP_WIDTH } from '../../data/maps'
import type { MapDef } from '../../data/maps'
import type { Vec } from '../../engine/types'
import { drawBiomeGround, drawBiomeRock } from './biome-ground'
import { drawShore } from './shore'
import { circle, ellipse, glow, px } from './primitives'
import { CELL_PX } from './theme'
import type { MapTheme, PropKind } from './theme'
const DECALS = { key: -1, canvas: null as HTMLCanvasElement | null, lastFade: 0 }


export function stampDecal(key: number, at: Vec, color: string): void {
  if (!DECALS.canvas || DECALS.key !== key) {
    DECALS.canvas = document.createElement('canvas')
    DECALS.canvas.width = MAP_WIDTH * CELL_PX
    DECALS.canvas.height = MAP_HEIGHT * CELL_PX
    DECALS.key = key
    DECALS.lastFade = performance.now()
  }
  const g = DECALS.canvas.getContext('2d')!
  const x = px(at.x)
  const y = px(at.y)
  const n = hash01(Math.round(at.x), Math.round(at.y), 3)
  g.save()
  g.translate(x, y)
  g.rotate(n * Math.PI * 2)
  g.globalAlpha = 0.16
  g.fillStyle = '#000000'
  ellipse(g, 0, 0, 5 + n * 4, 3.5 + n * 2)
  g.fill()
  g.globalAlpha = 0.1
  g.fillStyle = color
  for (let i = 0; i < 3; i++) {
    const a = n * 7 + i * 2.1
    circle(g, Math.cos(a) * (3 + i * 2), Math.sin(a) * (2 + i * 1.4), 1.3)
    g.fill()
  }
  g.restore()
}


export function drawDecals(ctx: CanvasRenderingContext2D, runId: number): void {
  if (!DECALS.canvas || DECALS.key !== runId) return
  // The battlefield forgets slowly: every ~1.5s the layer loses a little.
  const now = performance.now()
  if (now - DECALS.lastFade > 1500) {
    DECALS.lastFade = now
    const g = DECALS.canvas.getContext('2d')!
    g.save()
    g.globalCompositeOperation = 'destination-out'
    g.globalAlpha = 0.06
    g.fillRect(0, 0, DECALS.canvas.width, DECALS.canvas.height)
    g.restore()
  }
  ctx.drawImage(DECALS.canvas, 0, 0)
}


// --- terrain layer ----------------------------------------------------------
// The whole static battlefield — ground noise, checker, grid, props, rocks
// with shadows, vignette — is rendered ONCE per map to an offscreen canvas
// and blitted per frame. Richer than the old per-cell loop, and cheaper.
// Everything is seeded by integer hashes: same map, same ground, no RNG.

// What grows, settles or cools on high ground: [top, patches]. The Highlands
// keep bare sandstone.
const MESA_TOPS: Partial<Record<BiomeId, readonly [string, string]>> = {
  verdant: ['#3f7048', '#5b9358'],
  frostfen: ['#a9cbd9', '#d8edf4'],
  emberwaste: ['#5b3a3a', '#3b2429'],
  barrows: ['#58694f', '#74865f'],
}

const TERRAIN_CACHE = { was: null as HTMLCanvasElement | null, turnedAt: -1e9, map: null as MapDef | null, theme: null as MapTheme | null, dpr: 0, canvas: null as HTMLCanvasElement | null }


function hash01(a: number, b: number, salt = 0): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(salt, 2246822519)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}


function drawProp(g: CanvasRenderingContext2D, kind: PropKind, x: number, y: number, n: number, theme: MapTheme): void {
  g.strokeStyle = theme.propColor
  g.fillStyle = theme.propColor
  g.lineWidth = 1
  switch (kind) {
    case 'tuft': {
      ellipse(g, x, y + 3, 5, 1.6)
      g.fillStyle = '#091e2070'
      g.fill()
      g.beginPath()
      for (let i = -1; i <= 1; i++) {
        g.moveTo(x + i * 2, y + 3)
        g.quadraticCurveTo(x + i * 2 + i, y - 1, x + i * 3 + n * 2, y - 4 - n * 3)
      }
      g.stroke()
      if (n > 0.68) {
        g.fillStyle = '#ffdc80'
        circle(g, x + 4, y - 6, 1.4)
        g.fill()
        circle(g, x - 2, y - 3, 1)
        g.fill()
      }
      break
    }
    case 'puddle': {
      g.globalAlpha = 0.55
      ellipse(g, x, y, 5 + n * 4, 2.5 + n * 2)
      g.fill()
      g.fillStyle = '#93cde9'
      g.fillRect(x - 3, y, 4 + 3 * n, 0.8)
      g.globalAlpha = 0.35
      g.strokeStyle = '#8fd0ff'
      g.beginPath()
      g.ellipse(x, y, 5 + n * 4, 2.5 + n * 2, 0, Math.PI * 1.1, Math.PI * 1.7)
      g.stroke()
      g.globalAlpha = 1
      break
    }
    case 'crack': {
      g.beginPath()
      g.moveTo(x - 5, y + 2 - n * 4)
      g.lineTo(x - 1, y + n * 3)
      g.lineTo(x + 2, y - 2 + n * 2)
      g.lineTo(x + 6, y + 1 + n * 3)
      g.stroke()
      break
    }
    case 'pebbles': {
      for (let i = 0; i < 3; i++) {
        const px2 = x + (hash01(i, Math.round(x), 7) - 0.5) * 10
        const py2 = y + (hash01(i, Math.round(y), 11) - 0.5) * 8
        g.fillStyle = '#130f19'
        circle(g, px2 + 1, py2 + 1, 2)
        g.fill()
        g.fillStyle = theme.propColor
        circle(g, px2, py2, 1 + hash01(i, Math.round(x + y), 13) * 1.4)
        g.fill()
      }
      break
    }
    case 'bones': {
      g.save()
      g.translate(x, y)
      g.rotate(n * Math.PI)
      g.beginPath()
      g.moveTo(-4, 0)
      g.lineTo(4, 0)
      g.moveTo(-1.5, -2.5)
      g.lineTo(-1.5, 2.5)
      g.stroke()
      g.restore()
      break
    }
    case 'ember': {
      glow(g, x, y, 12, '#ff6a32', 0.28)
      g.beginPath()
      g.moveTo(x - 4, y + 1)
      g.lineTo(x + 1, y - 1)
      g.lineTo(x + 4, y + 1 - n * 2)
      g.stroke()
      g.globalAlpha = 0.5 + n * 0.4
      g.fillStyle = '#ff9d5c'
      circle(g, x + 1, y - 1, 1)
      g.fill()
      g.globalAlpha = 1
      break
    }
  }
}


// The gorge (Riftlands): a lit lip, a rock face dropping into dark, and a cold
// river of light far below. Open edges only, so the two columns read as one.
function drawChasm(g: CanvasRenderingContext2D, map: MapDef, theme: MapTheme): void {
  const gorge = (cx: number, cy: number): boolean => {
    if (cy < 0 || cy >= map.height) return true // it runs on past the field
    const cell = cy * map.width + cx
    return map.chasm![cell] === true || map.bridge![cell] === true
  }
  const S = CELL_PX
  const river: [number, number][] = []
  for (let cy = 0; cy < map.height; cy++) {
    let first = -1
    for (let cx = 0; cx < map.width; cx++) {
      if (!gorge(cx, cy)) continue
      if (first < 0) first = cx
      g.fillStyle = '#07070f'
      g.fillRect(cx * S, cy * S, S, S)
    }
    river.push([(first + 1) * S, (cy + 0.5) * S])
  }
  // The light below: one soft ribbon through the middle of every row.
  g.save()
  g.lineJoin = 'round'
  for (const [width, color] of [[34, '#1d5a6a2c'], [20, '#2c8f9634'], [9, '#5fd8cf3c'], [2.5, '#a8f0e66a']] as const) {
    g.beginPath()
    g.moveTo(river[0]![0], 0)
    river.forEach(([x, y], i) => {
      const next = river[i + 1] ?? [x, map.height * S]
      g.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2)
    })
    g.lineTo(river[river.length - 1]![0], map.height * S)
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke()
  }
  g.restore()
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if (!gorge(cx, cy)) continue
      const x = cx * S
      const y = cy * S
      for (const [side, open] of [[0, !gorge(cx - 1, cy)], [1, !gorge(cx + 1, cy)]] as const) {
        if (!open) continue
        // Broken strata step down from the lip toward the dark.
        for (let i = 0; i < 4; i++) {
          const depth = 5 + hash01(cx * 5 + i, cy, 61 + side) * 8
          const top = y + (i * S) / 4
          g.fillStyle = theme.rock
          g.fillRect(side ? x + S - depth : x, top, depth, S / 4 + 0.5)
          g.fillStyle = '#00000055'
          g.fillRect(side ? x + S - depth : x + depth - 2, top, 2, S / 4 + 0.5)
        }
        g.fillStyle = theme.rockEdge
        g.fillRect(side ? x + S - 2 : x, y, 2, S)
      }
      if (!gorge(cx, cy - 1)) {
        g.fillStyle = theme.rock
        g.fillRect(x, y, S, 10)
        g.fillStyle = theme.rockEdge
        g.fillRect(x, y, S, 2)
      }
      if (!gorge(cx, cy + 1)) {
        g.fillStyle = theme.rockEdge
        g.fillRect(x, y + S - 2, S, 2)
      }
    }
  }
}

/** Plank bridges, drawn over the road so a crossing never looks like ground. */
export function drawBridges(ctx: CanvasRenderingContext2D, map: MapDef): void {
  if (!map.bridge) return
  const S = CELL_PX
  for (let cell = 0; cell < map.bridge.length; cell++) {
    if (!map.bridge[cell]) continue
    const cx = cell % map.width
    const x = cx * S
    const y = Math.floor(cell / map.width) * S
    ctx.fillStyle = '#05050c'
    ctx.fillRect(x, y + 2, S, S - 4)
    for (let i = 0; i < 5; i++) {
      const sag = hash01(cell, i, 71)
      ctx.fillStyle = sag > 0.5 ? '#8a6b4c' : '#7a5d42'
      ctx.fillRect(x + (i * S) / 5 + 0.7, y + 5 + sag * 1.5, S / 5 - 1.4, S - 11)
      ctx.fillStyle = '#c69f7140'
      ctx.fillRect(x + (i * S) / 5 + 0.7, y + 5 + sag * 1.5, S / 5 - 1.4, 1.5)
    }
    // Rope rails, with a post at each bridgehead.
    ctx.fillStyle = '#d8bd8d'
    ctx.fillRect(x, y + 3, S, 1.6)
    ctx.fillRect(x, y + S - 5, S, 1.6)
    const head = !map.bridge[cell - 1] ? x : !map.bridge[cell + 1] ? x + S - 4 : null
    if (head !== null) {
      ctx.fillStyle = '#4d3a2b'
      ctx.fillRect(head, y, 4, 8)
      ctx.fillRect(head, y + S - 8, 4, 8)
    }
  }
}


export function terrainLayer(map: MapDef, theme: MapTheme, dpr = Math.min(2, window.devicePixelRatio || 1)): HTMLCanvasElement {
  // Maps are immutable, memoized engine values. Counts and display names
  // cannot identify their geometry: two different seeds can share both.
  if (TERRAIN_CACHE.canvas && TERRAIN_CACHE.map === map && TERRAIN_CACHE.theme === theme && TERRAIN_CACHE.dpr === dpr) return TERRAIN_CACHE.canvas
  const w = map.width * CELL_PX
  const h = map.height * CELL_PX
  const canvas = document.createElement('canvas')
  canvas.width = w * dpr
  canvas.height = h * dpr
  const g = canvas.getContext('2d')!
  g.scale(dpr, dpr)

  // Ground: base wash + soft checker.
  g.fillStyle = theme.bg
  g.fillRect(0, 0, w, h)
  g.fillStyle = theme.checker
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if ((cx + cy) % 2 === 0) g.fillRect(cx * CELL_PX, cy * CELL_PX, CELL_PX, CELL_PX)
    }
  }

  // Bake soft pools of skylight across several cells at a time.
  for (let i = 0; i < 14; i++) {
    const x = hash01(i, map.id, 51) * w
    const y = hash01(i, map.id, 52) * h
    glow(g, x, y, 65 + 105 * hash01(i, map.id, 53), theme.mote, 0.085)
  }

  if (map.biome) drawBiomeGround(g, map.biome, w, h, hash01)

  // Speckle noise: hashed light/dark grain breaks up the flat fills.
  for (let y = 0; y < h; y += 5) {
    for (let x = 0; x < w; x += 5) {
      const n = hash01(x, y, map.id + 1)
      if (n > 0.86) {
        g.globalAlpha = 0.028 + (n - 0.86) * 0.2
        g.fillStyle = '#ffffff'
        g.fillRect(x + n * 3, y + n * 2, 2.8, 1.2)
      } else if (n < 0.14) {
        g.globalAlpha = 0.05 + n * 0.2
        g.fillStyle = '#000000'
        g.fillRect(x + n * 4, y + n * 5, 2.1, 1.6)
      }
    }
  }
  g.globalAlpha = 1

  // Grid, baked faintly under everything dynamic.
  g.strokeStyle = theme.gridLine
  g.lineWidth = 1
  g.beginPath()
  for (let x = 0; x <= map.width; x++) {
    g.moveTo(x * CELL_PX + 0.5, 0)
    g.lineTo(x * CELL_PX + 0.5, h)
  }
  for (let y = 0; y <= map.height; y++) {
    g.moveTo(0, y * CELL_PX + 0.5)
    g.lineTo(w, y * CELL_PX + 0.5)
  }
  g.stroke()

  g.fillStyle = '#e5faff26'
  for (let y = CELL_PX; y < h; y += CELL_PX) {
    for (let x = CELL_PX; x < w; x += CELL_PX) g.fillRect(x - 0.5, y - 0.5, 2, 2)
  }

  // Scattered props on open ground (never on rocks or the gates).
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if (map.rocks[cy * map.width + cx]) continue
      if ((cx === map.spawn.cx && cy === map.spawn.cy) || (cx === map.spire.cx && cy === map.spire.cy)) continue
      const n = hash01(cx, cy, map.id + 5)
      if (n > 0.16) continue
      const ox = cx * CELL_PX + 6 + hash01(cx, cy, 21) * (CELL_PX - 12)
      const oy = cy * CELL_PX + 6 + hash01(cx, cy, 22) * (CELL_PX - 12)
      g.globalAlpha = 0.8
      drawProp(g, theme.props, ox, oy, hash01(cx, cy, 23), theme)
      g.globalAlpha = 1
    }
  }

  // Marsh pools (Frostfen): soft dark water with a pale sheen — reads as
  // "wet, unbuildable" at a glance. Merged blobs get one continuous look
  // because adjacent cells share edge-free fills.
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if (!map.marsh[cy * map.width + cx] || map.tidal) continue
      const x = cx * CELL_PX
      const y = cy * CELL_PX
      // Pools round off wherever two open banks meet, over a narrow ice shelf.
      const wet = (dx: number, dy: number): boolean =>
        cx + dx >= 0 && cx + dx < map.width && cy + dy >= 0 && cy + dy < map.height && map.marsh[(cy + dy) * map.width + cx + dx] === true
      const [n0, e0, s0, w0] = [wet(0, -1), wet(1, 0), wet(0, 1), wet(-1, 0)]
      const corners = (r: number): number[] => [n0 || w0 ? 0 : r, n0 || e0 ? 0 : r, s0 || e0 ? 0 : r, s0 || w0 ? 0 : r]
      g.fillStyle = '#5b8ea3'
      g.beginPath()
      g.roundRect(x, y, CELL_PX, CELL_PX, corners(13))
      g.fill()
      const water = g.createLinearGradient(x, y, x, y + CELL_PX)
      water.addColorStop(0, '#102c3e')
      water.addColorStop(0.5, '#13475a')
      water.addColorStop(1, '#102c3e')
      g.fillStyle = water
      const [left, top] = [w0 ? 0 : 2.5, n0 ? 0 : 2.5]
      g.beginPath()
      g.roundRect(x + left, y + top, CELL_PX - left - (e0 ? 0 : 2.5), CELL_PX - top - (s0 ? 0 : 2.5), corners(11))
      g.fill()
      const n = hash01(cx, cy, 31)
      g.globalAlpha = 0.3
      g.fillStyle = '#8fd0ff'
      ellipse(g, x + CELL_PX * (0.3 + n * 0.4), y + CELL_PX * (0.35 + n * 0.3), CELL_PX * 0.28, CELL_PX * 0.08)
      g.strokeStyle = '#8fd0ff'
      g.stroke()
      g.fillRect(x + 6 + n * 9, y + 22, 8, 1)
      g.fillRect(x + 16 + n * 7, y + 25, 4, 1)
      g.globalAlpha = 1
    }
  }

  if (map.chasm) drawChasm(g, map, theme)
  if (map.tidal) drawShore(g, map, hash01)

  // Mesas (Highlands): raised blocks — lit top face, dark cliff edge on the
  // south side, so "high ground" reads without true elevation.
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if (!map.mesa[cy * map.width + cx]) continue
      const x = cx * CELL_PX
      const y = cy * CELL_PX
      const raised = (dx: number, dy: number): boolean =>
        cx + dx >= 0 && cx + dx < map.width && cy + dy >= 0 && cy + dy < map.height && map.mesa[(cy + dy) * map.width + cx + dx] === true
      const [above, right, below, left] = [raised(0, -1), raised(1, 0), raised(0, 1), raised(-1, 0)]
      const round = (r: number): number[] => [above || left ? 0 : r, above || right ? 0 : r, below || right ? 0 : r, below || left ? 0 : r]
      const cliff = below ? 0 : 9
      if (!below || !right) {
        g.fillStyle = 'rgba(0, 0, 0, 0.32)'
        g.beginPath()
        g.roundRect(x + 4, y + 5, CELL_PX, CELL_PX, round(7))
        g.fill()
      }
      // The exposed south face, then the lit top standing above it.
      g.fillStyle = theme.rock
      g.beginPath()
      g.roundRect(x, y, CELL_PX, CELL_PX, round(6))
      g.fill()
      if (cliff) {
        g.fillStyle = '#00000059'
        g.beginPath()
        g.roundRect(x, y + CELL_PX - cliff, CELL_PX, cliff, [0, 0, right ? 0 : 6, left ? 0 : 6])
        g.fill()
        for (let i = 0; i < 4; i++) {
          g.fillStyle = i % 2 ? '#00000045' : '#ffffff14'
          g.fillRect(x + 3 + 7 * i + 5 * hash01(cx, cy, i), y + CELL_PX - cliff + 1, 2, cliff - 2)
        }
      }
      const top = MESA_TOPS[map.biome ?? 'highlands']
      g.fillStyle = top?.[0] ?? theme.rockEdge
      g.globalAlpha = top ? 1 : 0.42
      g.beginPath()
      g.roundRect(x, y, CELL_PX, CELL_PX - cliff, round(6))
      g.fill()
      if (top) {
        // Broad soft patches, and a ragged lip hanging over the face.
        g.fillStyle = top[1]
        for (let i = 0; i < 3; i++) {
          ellipse(g, x + 6 + hash01(cx, cy, 151 + i) * 22, y + 4 + hash01(cx, cy, 154 + i) * (CELL_PX - cliff - 9), 6, 2.6)
          g.fill()
        }
        g.fillStyle = top[0]
        if (cliff) for (let i = 0; i < 4; i++) {
          ellipse(g, x + 5 + i * 8, y + CELL_PX - cliff, 5, 1.6 + hash01(cx, cy, 157 + i) * 3)
          g.fill()
        }
        g.fillStyle = theme.rockEdge
      }
      g.globalAlpha = 0.9
      if (!above) g.fillRect(x + (left ? 0 : 5), y, CELL_PX - (left ? 0 : 5) - (right ? 0 : 5), 2)
      if (!left) g.fillRect(x, y + (above ? 0 : 5), 1.6, CELL_PX - cliff - (above ? 0 : 5))
      g.globalAlpha = 0.5
      if (cliff) g.fillRect(x, y + CELL_PX - cliff - 1, CELL_PX, 1.4)
      g.globalAlpha = 1
      const n = hash01(cx, cy, 37)
      g.globalAlpha = 0.12
      g.fillStyle = '#ffffff'
      g.fillRect(x + 4 + n * 10, y + 6 + n * 8, 6, 2)
      g.globalAlpha = 1
    }
  }

  // Vents (Ember Waste): glowing fissures — a dark crack with molten veins.
  for (const idx of map.vents) {
    const cx = idx % map.width
    const cy = Math.floor(idx / map.width)
    const x = cx * CELL_PX + CELL_PX / 2
    const y = cy * CELL_PX + CELL_PX / 2
    glow(g, x, y, 28, '#ff5317', 0.42)
    g.strokeStyle = 'rgba(0, 0, 0, 0.6)'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(x - 10, y - 6)
    g.lineTo(x - 2, y + 2)
    g.lineTo(x + 4, y - 3)
    g.lineTo(x + 10, y + 6)
    g.stroke()
    g.strokeStyle = '#ff7a3c'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(x - 10, y - 6)
    g.lineTo(x - 2, y + 2)
    g.lineTo(x + 4, y - 3)
    g.lineTo(x + 10, y + 6)
    g.stroke()
    g.strokeStyle = '#ffcf68'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(x - 2, y + 2)
    g.lineTo(x + 4, y - 3)
    g.lineTo(x + 2, y - 8)
    g.lineTo(x + 7, y - 12)
    g.stroke()
  }

  // Rocks: drop shadow, faceted body, lit face — baked, with per-cell jitter.
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if (!map.rocks[cy * map.width + cx] || map.chasm?.[cy * map.width + cx] || map.tidal?.[cy * map.width + cx] || map.cairns?.includes(cy * map.width + cx)) continue
      if (map.biome) {
        drawBiomeRock(g, map.biome, cx * CELL_PX, cy * CELL_PX, hash01(cx, cy, 48), theme)
        continue
      }
      const jitter = Math.floor(hash01(cx, cy, 48) * 8)
      const x = cx * CELL_PX + 2
      const y = cy * CELL_PX + 2
      const s = CELL_PX - 4
      g.fillStyle = 'rgba(0, 0, 0, 0.35)'
      ellipse(g, x + s / 2 + 2, y + s - 2, s * 0.55, s * 0.18)
      g.fill()
      g.fillStyle = theme.rock
      g.beginPath()
      g.moveTo(x + 4 + jitter, y)
      g.lineTo(x + s - 2, y + 2 + jitter / 2)
      g.lineTo(x + s, y + s - 4 + (jitter % 2))
      g.lineTo(x + s - 6, y + s)
      g.lineTo(x + 2, y + s - 2)
      g.lineTo(x, y + 6 - (jitter % 3))
      g.closePath()
      g.fill()
      g.fillStyle = theme.rockEdge
      g.beginPath()
      g.moveTo(x + 4 + jitter, y)
      g.lineTo(x + s - 2, y + 2 + jitter / 2)
      g.lineTo(x + 12 + jitter, y + 11 + jitter)
      g.lineTo(x + 3, y + 8)
      g.closePath()
      g.globalAlpha = 0.5
      g.fill()
      g.globalAlpha = 1
      g.fillStyle = '#08121a69'
      g.beginPath()
      g.moveTo(x + s - 2, y + 2 + jitter / 2)
      g.lineTo(x + 12 + jitter, y + 11 + jitter)
      g.lineTo(x + s - 6, y + s)
      g.lineTo(x + s, y + s - 4 + (jitter % 2))
      g.fill()
      g.strokeStyle = '#ecffdc4a'
      g.lineWidth = 1.2
      g.beginPath()
      g.moveTo(x + 3, y + 8)
      g.lineTo(x + 4 + jitter, y + 1)
      g.lineTo(x + 18, y + 2)
      g.stroke()
      if (theme.props === 'tuft' && jitter >= 3) {
        g.fillStyle = '#52734b'
        ellipse(g, x + 7, y + s - 3, 7, 2.5)
        g.fill()
        drawProp(g, theme.props, x + 5, y + s - 6, jitter / 8, theme)
      }
      g.globalAlpha = 1
    }
  }

  // Landmarks occupy existing rock cells only: decoration never changes or
  // disguises a legal route. Two separated anchors give each biome a material
  // identity. All geometry is baked once with the terrain, not every frame.
  const landmarks: number[] = []
  const born = map.uncleared ?? map // clearing a rock must not move a landmark
  for (let i=0;i<map.rocks.length;i++) {
    if (!born.rocks[i] || !born.rocks[i+1] || map.chasm?.[i] || map.chasm?.[i+1] || map.tidal?.[i] || map.tidal?.[i+1] || map.cairns?.includes(i) || map.cairns?.includes(i+1) || i % map.width >= map.width-2) continue
    if (landmarks.some(at => Math.abs(at%map.width-i%map.width)+Math.abs(Math.floor(at/map.width)-Math.floor(i/map.width)) < 9)) continue
    landmarks.push(i)
    if (landmarks.length === 2) break
  }
  for (const at of landmarks) {
    if (!map.rocks[at] || !map.rocks[at+1]) continue
    const x = at%map.width*CELL_PX, y = Math.floor(at/map.width)*CELL_PX
    g.save(); g.translate(x,y)
    if (map.biome === 'frostfen' || map.biome === 'highlands' || map.biome === 'shore' || map.biome === 'barrows') {
      g.fillStyle = '#00000055'
      ellipse(g, 35, 30, 31, 5)
      g.fill()
    } else {
      g.fillStyle = '#101820'
      g.fillRect(4, 6, 60, 25)
    }
    if (map.biome === 'frostfen') {
      // Split ice obelisk, with pale facets and dark seams.
      for (const [cx,top] of [[14,2],[32,6],[51,0]]) {
        g.fillStyle = '#729aae';g.beginPath();g.moveTo(cx!-8,30);g.lineTo(cx!-5,top!+6);g.lineTo(cx!,top!);g.lineTo(cx!+7,top!+11);g.lineTo(cx!+9,30);g.closePath();g.fill()
        g.fillStyle = '#18456580'
        g.beginPath()
        g.moveTo(cx!, top!)
        g.lineTo(cx! + 7, top! + 11)
        g.lineTo(cx! + 9, 30)
        g.lineTo(cx! - 1, 30)
        g.fill()
        g.strokeStyle = '#bcdee8';g.lineWidth = 2;g.beginPath();g.moveTo(cx!,top!+2);g.lineTo(cx!-1,27);g.stroke()
      }
    } else if (map.biome === 'emberwaste') {
      // A ruined forge: basalt teeth around a banked orange furnace.
      g.fillStyle = '#5a4242';g.fillRect(5,9,58,21)
      for (let n=0;n<4;n++) g.fillRect(6+n*15,3,9,10)
      g.fillStyle = '#281d24';g.fillRect(23,14,22,16)
      g.fillStyle = '#e38a54';g.fillRect(27,22,14,5)
      glow(g, 34, 24, 17, '#ff6926', 0.58)
      g.fillStyle = '#39202a'
      for (let i = 0; i < 3; i++) g.fillRect(29 + i * 4, 19, 1.5, 10)
      g.strokeStyle = '#a2664e';g.beginPath();g.moveTo(14,11);g.lineTo(20,19);g.lineTo(15,29);g.stroke()
    } else if (map.biome === 'riftlands') {
      // A toll house that lost its keeper: twin piers and a lamp still lit.
      g.fillStyle = '#6c668c';g.fillRect(6,6,15,25);g.fillRect(47,6,15,25)
      g.fillStyle = '#4a4566';g.fillRect(21,14,26,17)
      g.fillStyle = '#a79fd0';g.fillRect(4,3,19,4);g.fillRect(45,3,19,4);g.fillRect(21,13,26,2)
      glow(g, 34, 21, 16, '#8fe0d4', 0.6)
      g.fillStyle = '#d9fff8';g.fillRect(32,18,4,6)
    } else if (map.biome === 'shore') {
      // The keel of something that came in on the flood and stayed.
      g.strokeStyle = '#8d7455';g.lineWidth = 4;g.beginPath();g.moveTo(5,25);g.quadraticCurveTo(34,34,63,20);g.stroke()
      g.strokeStyle = '#b89c74';g.lineWidth = 2.4
      for (let n=0;n<6;n++) { const x0 = 11+n*9; g.beginPath();g.moveTo(x0,27);g.quadraticCurveTo(x0-3,14,x0+4,5+Math.abs(n-2.5)*2);g.stroke() }
      g.strokeStyle = '#5b4a38';g.lineWidth = 1.5;g.beginPath();g.moveTo(10,15);g.lineTo(58,12);g.stroke()
    } else if (map.biome === 'barrows') {
      // A long barrow: turf over a stone door that has not quite been shut.
      g.fillStyle = '#4a5a49';g.beginPath();g.moveTo(2,31);g.quadraticCurveTo(8,4,34,3);g.quadraticCurveTo(60,4,66,31);g.closePath();g.fill()
      g.fillStyle = '#66795d';g.beginPath();g.moveTo(5,27);g.quadraticCurveTo(12,7,34,5);g.quadraticCurveTo(22,12,20,29);g.closePath();g.fill()
      g.fillStyle = '#7d868e';g.fillRect(23,12,5,19);g.fillRect(41,12,5,19);g.fillRect(20,8,29,6)
      g.fillStyle = '#0b0d12';g.fillRect(28,14,13,17)
      glow(g, 35, 25, 13, '#9ff5cf', 0.55)
    } else if (map.biome === 'highlands') {
      // Wind-cut cairn and torn pennant, low enough to respect cell bounds.
      g.fillStyle = '#98765d';g.fillRect(8,24,52,7);g.fillRect(16,16,38,7);g.fillRect(23,8,23,7)
      g.strokeStyle = '#cfb293';g.lineWidth = 2;g.beginPath();g.moveTo(11,25);g.lineTo(56,25);g.moveTo(20,17);g.lineTo(49,17);g.moveTo(39,0);g.lineTo(39,12);g.stroke()
      g.fillStyle = '#e77f58';g.beginPath();g.moveTo(40,1);g.lineTo(62,4);g.lineTo(53,5);g.lineTo(59,9);g.lineTo(40,6);g.closePath();g.fill()
    } else {
      // Mossed gate remains: an arch over a sealed, unwalkable foundation.
      g.fillStyle = '#6a7e79';g.fillRect(7,8,13,22);g.fillRect(48,8,13,22);g.fillRect(15,3,38,9)
      g.fillStyle = '#384c4b';g.fillRect(22,13,24,17)
      g.strokeStyle = '#adba9c';g.lineWidth = 2;g.beginPath();g.moveTo(10,9);g.lineTo(10,26);g.moveTo(17,5);g.lineTo(49,5);g.stroke()
      g.fillStyle = '#d5b56e'
      g.beginPath()
      g.moveTo(29, 4)
      g.lineTo(38, 4)
      g.lineTo(36, 14)
      g.lineTo(31, 14)
      g.fill()
      g.fillStyle = '#6c935d';g.fillRect(5,24,20,5);g.fillRect(45,27,18,4);g.fillRect(22,5,6,3)
    }
    g.restore()
  }

  // Vignette + a whisper of top-left light: the field reads lit, not flat.
  const light = g.createLinearGradient(0, 0, w, h)
  light.addColorStop(0, 'rgba(255, 255, 255, 0.045)')
  light.addColorStop(0.5, 'rgba(255, 255, 255, 0)')
  g.fillStyle = light
  g.fillRect(0, 0, w, h)
  const vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.62)
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.42)')
  g.fillStyle = vig
  g.fillRect(0, 0, w, h)

  // The tide turns, or a rock is cleared: keep the old ground to dissolve
  // into the new. The same field in another state still shares its gate.
  const turned = TERRAIN_CACHE.map !== null && TERRAIN_CACHE.map.spawn === map.spawn && TERRAIN_CACHE.dpr === dpr
  TERRAIN_CACHE.was = turned ? TERRAIN_CACHE.canvas : null
  TERRAIN_CACHE.turnedAt = turned ? performance.now() : -1e9
  TERRAIN_CACHE.map = map
  TERRAIN_CACHE.theme = theme
  TERRAIN_CACHE.dpr = dpr
  TERRAIN_CACHE.canvas = canvas
  return canvas
}

const TURN_MS = 1800

/** The water that was, still draining (or filling) for a moment after the turn. */
export function drawTurningTide(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const age = (performance.now() - TERRAIN_CACHE.turnedAt) / TURN_MS
  if (!TERRAIN_CACHE.was) return
  if (age >= 1) {
    TERRAIN_CACHE.was = null
    return
  }
  ctx.save()
  ctx.globalAlpha = (1 - age) ** 1.5
  ctx.drawImage(TERRAIN_CACHE.was, 0, 0, w, h)
  ctx.restore()
}

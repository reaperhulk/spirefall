// What each battlefield is made of. Every biome shares the same handful of
// tactical layouts, so the material has to do the telling: groves and boulders
// in the lowlands, ice in the fen, basalt in the waste, stacked sandstone on
// the heights, slate shards over the rift. Presentation only — a blocked cell
// is blocked whatever it is drawn as. Baked once with the rest of the terrain.

import type { BiomeId } from '../../data/biomes'
import { circle, ellipse, glow } from './primitives'
import type { MapTheme } from './theme'

type G = CanvasRenderingContext2D
type Hash = (a: number, b: number, salt?: number) => number

function shape(g: G, fill: string, points: readonly number[]): void {
  g.fillStyle = fill
  g.beginPath()
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!)
  g.closePath()
  g.fill()
}

function shadow(g: G, w: number): void {
  g.fillStyle = 'rgba(0, 0, 0, 0.38)'
  ellipse(g, 19, 29, w, 5)
  g.fill()
}

// A round-crowned tree seen from above and a little to the south.
function tree(g: G, n: number): void {
  shadow(g, 15)
  g.fillStyle = '#4a3b2c'
  g.fillRect(14, 22, 4, 8)
  const crowns = ['#1e4a37', '#2b6143', '#3f7d4d', '#62a05c'] as const
  crowns.forEach((color, i) => {
    g.fillStyle = color
    const r = 13 - i * 3
    const lean = i * 1.3
    for (const [dx, dy] of [[-3, 1], [4, 2], [0, -3]] as const) {
      circle(g, 16 + dx * (1 - i * 0.2) - lean, 14 + dy - lean + n, r - 2)
      g.fill()
    }
  })
}

function boulder(g: G, n: number, theme: MapTheme): void {
  shadow(g, 16)
  shape(g, theme.rock, [5 + n * 4, 5, 22, 3 + n * 3, 30, 12, 30, 25, 23, 30, 6, 30, 2, 20, 3, 11])
  shape(g, theme.rockEdge, [5 + n * 4, 5, 22, 3 + n * 3, 25, 9, 14, 14, 4, 13])
  shape(g, '#08121a55', [30, 12, 30, 25, 23, 30, 18, 30, 23, 14])
  g.fillStyle = '#5c8a53'
  ellipse(g, 10, 28, 9, 3)
  g.fill()
  ellipse(g, 14 + n * 4, 7, 7, 2.4)
  g.fill()
}

function ice(g: G, n: number): void {
  shadow(g, 16)
  g.fillStyle = '#c9e4ee'
  ellipse(g, 16, 28, 15, 4.5)
  g.fill()
  const spikes = [[9, 10 + n * 6, 6], [23, 8 + (1 - n) * 7, 6], [16, 1 + n * 4, 8]] as const
  for (const [x, top, half] of spikes) {
    shape(g, '#7fb4cc', [x - half, 27, x - half + 1, top + 9, x, top, x, 29])
    shape(g, '#3f7391', [x, 29, x, top, x + half - 1, top + 11, x + half, 27])
    shape(g, '#e4f6fb', [x - half + 2, top + 10, x, top, x - 0.5, top + 14])
  }
}

function basalt(g: G, n: number): void {
  shadow(g, 16)
  // Hexagonal columns, cooled at different heights, still hot at the root.
  const columns = [[8, 9 + n * 5], [24, 7 + (1 - n) * 6], [16, 3 + n * 3], [9, 18], [24, 19 - n * 2]] as const
  for (const [x, top] of columns) {
    shape(g, '#2f2029', [x - 8, top + 3, x + 8, top + 3, x + 8, 28, x, 31, x - 8, 28])
    shape(g, '#52363b', [x - 8, top + 3, x, top + 6, x, 31, x - 8, 28])
    shape(g, '#8f635b', [x - 8, top + 3, x - 4, top, x + 4, top, x + 8, top + 3, x + 4, top + 6, x - 4, top + 6])
  }
  if (n > 0.45) {
    glow(g, 16, 29, 13, '#ff5a1f', 0.55)
    g.strokeStyle = '#ff9a4c'
    g.lineWidth = 1.3
    g.beginPath()
    g.moveTo(16, 31)
    g.lineTo(15, 26)
    g.lineTo(17, 22)
    g.lineTo(16, 17 + n * 3)
    g.stroke()
  }
}

function sandstone(g: G, n: number): void {
  shadow(g, 16)
  // Wind-carved strata: each band sits a little off the one beneath it.
  const bands = ['#5a3f34', '#7d5a43', '#99714f', '#c0935f'] as const
  bands.forEach((color, i) => {
    const inset = i * 2.6
    const slide = (n - 0.5) * i * 2.4
    const y = 23 - i * 7
    g.fillStyle = color
    g.beginPath()
    g.roundRect(1 + inset + slide, y, 30 - inset * 2, 8.5, 3)
    g.fill()
    g.fillStyle = '#00000038'
    g.fillRect(3 + inset + slide, y + 6.5, 27 - inset * 2, 2)
  })
  g.fillStyle = '#e9c48c'
  g.fillRect(12 + (n - 0.5) * 7, 2.6, 9, 1.6)
}

function slate(g: G, n: number): void {
  shadow(g, 15)
  const lean = (n - 0.5) * 8
  for (const [x, top, half] of [[7, 13, 5], [25, 10, 6], [16, 2, 7]] as const) {
    shape(g, '#5d5783', [x - half, 29, x - half + 2 + lean, top + 5, x + lean, top, x + 1, 30])
    shape(g, '#36325a', [x + 1, 30, x + lean, top, x + half - 1 + lean, top + 7, x + half, 28])
    shape(g, '#aaa2d6', [x + lean, top, x + lean + 1.6, top + 2, x + 2, 26, x, 26])
  }
}

// Sea stack: wave-cut rock with weed at the foot and salt on its head.
function seaStack(g: G, n: number): void {
  shadow(g, 16)
  shape(g, '#39464a', [3, 29, 5 + n * 3, 12, 13, 4 + n * 4, 23, 5, 29, 14, 30, 28, 17, 31])
  shape(g, '#61706f', [3, 29, 5 + n * 3, 12, 13, 4 + n * 4, 17, 13, 14, 30])
  shape(g, '#c6d2c8', [5 + n * 3, 12, 13, 4 + n * 4, 23, 5, 19, 9, 13, 9])
  g.fillStyle = '#4d6b3f'
  ellipse(g, 11, 28, 10, 3)
  g.fill()
  ellipse(g, 25, 28, 6, 2.4)
  g.fill()
}

// A slab grave with moss on it, or a yew that has outlived the reading of them.
function grave(g: G, n: number): void {
  shadow(g, 14)
  if (n > 0.6) {
    g.strokeStyle = '#4a3f45'
    g.lineCap = 'round'
    for (const [w, x1, y1, x2, y2] of [[5, 16, 29, 15, 15], [3, 15, 17, 6, 8], [3, 15, 16, 25, 6], [2, 8, 10, 3, 11], [2, 23, 8, 29, 11], [2, 15, 16, 16, 3]] as const) {
      g.lineWidth = w
      g.beginPath()
      g.moveTo(x1, y1)
      g.lineTo(x2, y2)
      g.stroke()
    }
    g.fillStyle = '#5a7a5c'
    for (const [x, y] of [[5, 7], [27, 6], [16, 3], [29, 11], [3, 12]] as const) {
      ellipse(g, x, y, 5, 3)
      g.fill()
    }
    return
  }
  const lean = (n - 0.3) * 10
  for (const [x, top, half] of [[10, 9, 6], [23, 12 - n * 6, 6]] as const) {
    g.fillStyle = '#3b4048'
    g.beginPath()
    g.roundRect(x - half + 2, top + 1, half * 2, 28 - top, [half, half, 0, 0])
    g.fill()
    g.fillStyle = '#6d757e'
    g.beginPath()
    g.roundRect(x - half + lean * 0.2, top, half * 2 - 1.5, 28 - top, [half, half, 0, 0])
    g.fill()
    g.fillStyle = '#2c313855'
    for (let i = 0; i < 3; i++) g.fillRect(x - half + 3 + lean * 0.2, top + 6 + i * 4, half * 1.2 - i, 1.4)
    g.fillStyle = '#6f8f63'
    ellipse(g, x, 28, half + 2, 2.6)
    g.fill()
  }
}

/** One blocked cell, drawn as whatever this biome is built from. */
export function drawBiomeRock(g: G, biome: BiomeId, x: number, y: number, n: number, theme: MapTheme): void {
  g.save()
  g.translate(x + 2, y + 1)
  if (biome === 'frostfen') ice(g, n)
  else if (biome === 'emberwaste') basalt(g, n)
  else if (biome === 'highlands') sandstone(g, n)
  else if (biome === 'riftlands') slate(g, n)
  else if (biome === 'shore') seaStack(g, n)
  else if (biome === 'barrows') grave(g, n)
  else if (n > 0.42) tree(g, (n - 0.42) * 3)
  else boulder(g, n * 2, theme)
  g.restore()
}

/** Broad ground texture under the grid: what the open field is, underfoot. */
export function drawBiomeGround(g: G, biome: BiomeId, w: number, h: number, hash: Hash): void {
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const at = (i: number, salt: number): [number, number] => [hash(i, 1, salt) * w, hash(i, 2, salt) * h]
  if (biome === 'verdant') {
    // Meadow: darker clover patches, then drifts of small flowers.
    for (let i = 0; i < 18; i++) {
      const [x, y] = at(i, 81)
      g.fillStyle = i % 3 ? '#2d5f4040' : '#0f2a2645'
      for (let k = 0; k < 5; k++) {
        ellipse(g, x + (hash(i, k, 82) - 0.5) * 90, y + (hash(i, k, 83) - 0.5) * 46, 26 + hash(i, k, 84) * 26, 12 + hash(i, k, 85) * 10)
        g.fill()
      }
    }
    for (let i = 0; i < 16; i++) {
      const [x, y] = at(i, 86)
      g.fillStyle = ['#f3e2a0', '#e8b7c6', '#cfe6f2'][i % 3]!
      g.globalAlpha = 0.65
      for (let k = 0; k < 7; k++) g.fillRect(x + (hash(i, k, 87) - 0.5) * 44, y + (hash(i, k, 88) - 0.5) * 26, 1.8, 1.8)
      g.globalAlpha = 1
    }
  } else if (biome === 'frostfen') {
    // Snow drifts with a wind-packed crest, all blown the same way.
    for (let i = 0; i < 22; i++) {
      const [x, y] = at(i, 91)
      const len = 46 + hash(i, 3, 92) * 80
      g.fillStyle = '#b9dcea1c'
      ellipse(g, x, y, len, 10 + hash(i, 4, 92) * 12)
      g.fill()
      g.strokeStyle = '#d9f0f838'
      g.lineWidth = 1.6
      g.beginPath()
      g.moveTo(x - len * 0.8, y + 2)
      g.quadraticCurveTo(x, y - 11, x + len * 0.8, y - 1)
      g.stroke()
    }
  } else if (biome === 'emberwaste') {
    // A crust over something hot: long branching seams, dark with a lit core.
    for (let i = 0; i < 11; i++) {
      let [x, y] = at(i, 101)
      const path: [number, number][] = [[x, y]]
      let angle = hash(i, 5, 102) * 6.28
      for (let k = 0; k < 7; k++) {
        angle += (hash(i, k, 103) - 0.5) * 1.5
        x += Math.cos(angle) * 21
        y += Math.sin(angle) * 15
        path.push([x, y])
      }
      for (const [width, color] of [[6, '#120a0e70'], [1.4, i % 3 ? '#8f3d2660' : '#ff7a3c8a']] as const) {
        g.strokeStyle = color
        g.lineWidth = width
        g.beginPath()
        for (const [px, py] of path) g.lineTo(px, py)
        g.stroke()
      }
    }
  } else if (biome === 'highlands') {
    // Contour terraces: the whole field steps, like a map of itself.
    for (let i = 0; i < 7; i++) {
      const [x, y] = at(i, 111)
      for (let ring = 5; ring > 0; ring--) {
        const spot = (k: number): [number, number] => {
          const a = (k / 12) * Math.PI * 2
          const r = ring * 21 * (0.8 + 0.34 * hash(i, k % 12, 112))
          return [x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 0.8]
        }
        g.beginPath()
        for (let k = 0; k <= 12; k++) {
          const [px, py] = spot(k)
          const [nx, ny] = spot(k + 1)
          if (k === 0) g.moveTo((px + nx) / 2, (py + ny) / 2)
          else g.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2)
        }
        g.fillStyle = '#c99b620d'
        g.fill()
        g.strokeStyle = '#d9b27a26'
        g.lineWidth = 1.2
        g.stroke()
      }
    }
  } else if (biome === 'shore') {
    // Dune grass country: long low swells of sand running with the coast.
    for (let i = 0; i < 24; i++) {
      const [x, y] = at(i, 131)
      const len = 26 + hash(i, 3, 132) * 40
      g.fillStyle = i % 3 ? '#f0dfa31c' : '#20301f38'
      ellipse(g, x, y, 14 + hash(i, 4, 132) * 10, len)
      g.fill()
      g.strokeStyle = '#f5e6b03a'
      g.lineWidth = 1.4
      g.beginPath()
      g.moveTo(x - 4, y - len * 0.8)
      g.quadraticCurveTo(x + 11, y, x - 4, y + len * 0.8)
      g.stroke()
    }
  } else if (biome === 'barrows') {
    // Low mounds, each with its lit western shoulder, and heather between.
    for (let i = 0; i < 12; i++) {
      const [x, y] = at(i, 141)
      const r = 26 + hash(i, 3, 142) * 30
      for (const [dx, dy, k, fill] of [[4, 5, 1.05, '#12101a50'], [0, 0, 1, '#4d4a5760'], [-5, -5, 0.68, '#6d6a7534']] as const) {
        g.fillStyle = fill
        ellipse(g, x + dx, y + dy, r * 1.35 * k, r * 0.7 * k)
        g.fill()
      }
    }
    for (let i = 0; i < 46; i++) {
      const [x, y] = at(i, 143)
      g.fillStyle = i % 3 ? '#8a5f9455' : '#b48ab84a'
      for (let k = 0; k < 6; k++) {
        ellipse(g, x + (hash(i, k, 144) - 0.5) * 34, y + (hash(i, k, 145) - 0.5) * 16, 2.6, 1.6)
        g.fill()
      }
    }
  } else {
    // Riftlands: plates of ground pulled apart, a little light between them.
    for (let i = 0; i < 26; i++) {
      const [x, y] = at(i, 121)
      const r = 24 + hash(i, 3, 122) * 34
      const points: number[] = []
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + hash(i, k, 123)
        points.push(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 0.75)
      }
      shape(g, i % 2 ? '#4a457630' : '#15132a3c', points)
      g.strokeStyle = i % 4 ? '#0e0d1c66' : '#8fe0d42e'
      g.lineWidth = 1.4
      g.stroke()
    }
  }
  g.restore()
}


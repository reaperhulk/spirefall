// The Drowned Shore's strip of sand, at either state of the tide. The shape of
// it is the same map cells both times; only the water differs.
import type { MapDef } from '../../data/maps'
import { circle, ellipse } from './primitives'
import { CELL_PX } from './theme'

type G = CanvasRenderingContext2D
type Hash = (a: number, b: number, salt?: number) => number

const S = CELL_PX

function strip(g: G, map: MapDef, grow: number): void {
  g.beginPath()
  const wet = (cx: number, cy: number): boolean =>
    cy < 0 || cy >= map.height ? map.tidal![(cy < 0 ? 0 : map.height - 1) * map.width + cx] === true : cx >= 0 && cx < map.width && map.tidal![cy * map.width + cx] === true
  for (let cy = 0; cy < map.height; cy++) {
    for (let cx = 0; cx < map.width; cx++) {
      if (!wet(cx, cy)) continue
      const [n, e, s, w] = [wet(cx, cy - 1), wet(cx + 1, cy), wet(cx, cy + 1), wet(cx - 1, cy)]
      const r = 14
      g.roundRect(
        cx * S - (w ? 0.5 : grow), cy * S - (n ? 0.5 : grow),
        S + (w ? 0.5 : grow) + (e ? 0.5 : grow), S + (n ? 0.5 : grow) + (s ? 0.5 : grow),
        [n || w ? 0 : r, n || e ? 0 : r, s || e ? 0 : r, s || w ? 0 : r],
      )
    }
  }
}

export function drawShore(g: G, map: MapDef, hash: Hash): void {
  const flood = map.marsh.every((m) => !m)
  const w = map.width * S
  const h = map.height * S
  g.save()
  // A beach of pale sand round the whole strip, then the strip itself.
  strip(g, map, 5)
  g.fillStyle = flood ? '#d3c490' : '#b3a474'
  g.fill()
  strip(g, map, flood ? 2 : 1)
  g.fillStyle = flood ? '#e4f1e6' : '#cabb88' // foam line, or the last damp edge
  g.fill()
  strip(g, map, -1)
  g.clip()
  if (flood) {
    const sea = g.createLinearGradient(0, 0, 0, h)
    sea.addColorStop(0, '#1d5f73')
    sea.addColorStop(0.5, '#174c63')
    sea.addColorStop(1, '#1f6475')
    g.fillStyle = sea
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 70; i++) {
      const x = hash(i, 1, 141) * w
      const y = hash(i, 2, 141) * h
      const len = 9 + hash(i, 3, 141) * 15
      g.strokeStyle = i % 4 ? '#7fd0d455' : '#e6fbf4aa'
      g.lineWidth = i % 4 ? 1.6 : 1.2
      g.beginPath()
      g.moveTo(x - len, y)
      g.quadraticCurveTo(x - len / 2, y - 4, x, y)
      g.quadraticCurveTo(x + len / 2, y - 4, x + len, y)
      g.stroke()
    }
  } else {
    g.fillStyle = '#8b8061'
    g.fillRect(0, 0, w, h)
    // Sheets of standing wet, still holding the sky.
    for (let i = 0; i < 30; i++) {
      g.fillStyle = i % 2 ? '#7fb3b024' : '#4a544a30'
      ellipse(g, hash(i, 1, 144) * w, hash(i, 2, 144) * h, 40 + hash(i, 3, 144) * 60, 12 + hash(i, 4, 144) * 14)
      g.fill()
    }
    // Ripple marks, all left by the same retreating water.
    for (let y = 4; y < h; y += 8) {
      g.strokeStyle = y % 16 === 4 ? '#5e584260' : '#d8cc9f55'
      g.lineWidth = 1.3
      g.setLineDash([18 + (y % 5) * 7, 9 + (y % 7) * 3])
      g.beginPath()
      for (let x = 0; x <= w; x += 12) g.lineTo(x, y + Math.sin(x * 0.05 + y * 0.31) * 2.6 + (hash(x, y, 142) - 0.5) * 1.6)
      g.stroke()
    }
    g.setLineDash([])
    // Pools it left behind, shells, and a stranded star or two.
    for (let i = 0; i < 90; i++) {
      const x = hash(i, 1, 143) * w
      const y = hash(i, 2, 143) * h
      const n = hash(i, 3, 143)
      if (i % 2) {
        g.fillStyle = '#2f5a63'
        ellipse(g, x, y, 7 + n * 9, 3 + n * 3)
        g.fill()
        g.strokeStyle = '#9fd3d0a0'
        g.lineWidth = 1
        g.beginPath()
        g.ellipse(x, y, 7 + n * 9, 3 + n * 3, 0, Math.PI * 1.05, Math.PI * 1.7)
        g.stroke()
      } else if (i % 10 === 0) {
        g.strokeStyle = '#e08a62'
        g.lineWidth = 2.2
        g.lineCap = 'round'
        for (let k = 0; k < 5; k++) {
          const a = n * 6 + (k * Math.PI * 2) / 5
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2)
          g.stroke()
        }
      } else {
        g.fillStyle = '#efe6cb'
        circle(g, x, y, 1.1 + n)
        g.fill()
      }
    }
  }
  g.restore()
}

/** Light on moving water, over the baked sea. A few strokes per frame. */
export function drawSwell(ctx: G, map: MapDef, t: number): void {
  if (!map.tidal || map.marsh.some(Boolean)) return
  ctx.save()
  ctx.strokeStyle = '#d9fbf3'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  for (let cell = 0; cell < map.tidal.length; cell++) {
    if (!map.tidal[cell] || (cell * 7) % 5 !== 0) continue
    const rise = Math.sin(t * 0.035 + cell * 1.7)
    if (rise < 0) continue
    const x = ((cell % map.width) + 0.5) * S + Math.sin(t * 0.012 + cell) * 5
    const y = (Math.floor(cell / map.width) + 0.5) * S + rise * 4
    ctx.moveTo(x - 7 * rise, y)
    ctx.quadraticCurveTo(x, y - 3.5, x + 7 * rise, y)
  }
  ctx.globalAlpha = 0.55
  ctx.stroke()
  ctx.restore()
}

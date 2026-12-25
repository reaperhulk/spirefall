// The nine towers, seen from just above: machines on plinths, not icons. A
// tier adds mass (plinth, bands, limbs, stones); a specialization changes the
// machine itself, so a build can be read off the board without selecting it.
// Local units: a cell is about 26 across at tier 3, and +x is the aim.
import type { Tower } from '../../engine/types'
import { circle, ellipse, glow, polygon, roundRect } from './primitives'
import { COLORS } from './theme'

type Ctx = CanvasRenderingContext2D
type Body = Pick<Tower, 'type' | 'tier' | 'id' | 'spec'>
type Points = readonly (readonly [number, number])[]

const WOOD = ['#4a3422', '#7a5636', '#a57c50'] as const
const STEEL = ['#2b3440', '#5d6b7a', '#a9b8c6'] as const

function shape(ctx: Ctx, points: Points, fill: string): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

function line(ctx: Ctx, points: Points, color: string, width: number): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

/** A tube along +x, lit along its upper edge. */
function tube(ctx: Ctx, from: number, to: number, half: number, tones: readonly [string, string, string]): void {
  ctx.fillStyle = tones[0]
  ctx.fillRect(from, -half - 0.6, to - from, half * 2 + 1.2)
  ctx.fillStyle = tones[1]
  ctx.fillRect(from, -half, to - from, half * 2)
  ctx.fillStyle = tones[2]
  ctx.fillRect(from, -half + 0.4, to - from, half * 0.55)
}

function plinth(ctx: Ctx, tier: number, dark: string, edge: string): void {
  const r = 7.6 + tier * 0.8
  ctx.fillStyle = '#0a0f16'
  ellipse(ctx, 0, 1.6, r + 0.8, r + 0.4)
  ctx.fill()
  ctx.fillStyle = dark
  ctx.strokeStyle = edge
  ctx.lineWidth = 1
  if (tier === 1) circle(ctx, 0, 0, r)
  else polygon(ctx, 0, 0, r + 0.6, 8, Math.PI / 8)
  ctx.fill()
  ctx.stroke()
  if (tier === 3) {
    ctx.fillStyle = edge
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2
      circle(ctx, Math.cos(a) * (r - 1.4), Math.sin(a) * (r - 1.4), 0.9)
      ctx.fill()
    }
  }
}

function bolt(ctx: Ctx, y: number, from: number, to: number): void {
  line(ctx, [[from, y], [to - 2, y]], '#f2e6c4', 1.2)
  shape(ctx, [[to + 1.5, y], [to - 2.6, y - 2], [to - 1.4, y], [to - 2.6, y + 2]], '#ffffff')
}

function arrow(ctx: Ctx, t: Body, aim: number): void {
  plinth(ctx, t.tier, '#1f2c1d', '#4c6b36')
  ctx.rotate(aim)
  const color = COLORS.towers.arrow
  const span = t.spec === 'longbow' ? 12 : 7 + t.tier
  const volley = t.spec === 'volley'
  tube(ctx, -8, 5, volley ? 4.2 : 1.8, WOOD)
  const limbs = (x: number, reach: number, width: number): void => {
    ctx.strokeStyle = '#24361a'
    ctx.lineWidth = width + 1.4
    for (const pass of [0, 1]) {
      if (pass) {
        ctx.strokeStyle = color
        ctx.lineWidth = width
      }
      ctx.beginPath()
      ctx.moveTo(x - 4, -reach)
      ctx.quadraticCurveTo(x + 5, -reach * 0.45, x + 1, 0)
      ctx.quadraticCurveTo(x + 5, reach * 0.45, x - 4, reach)
      ctx.stroke()
    }
  }
  limbs(3, span, 1.4 + t.tier * 0.35)
  if (t.tier === 3 && !t.spec) limbs(-0.5, span - 2.5, 1.4)
  line(ctx, [[-1, -span], [-5, 0], [-1, span]], '#e9f3d6', 0.7) // drawn string
  if (t.spec === 'skyhook') {
    // A harpoon on a coil of line, and a claw to close on wings.
    for (const r of [4.6, 3.2]) {
      circle(ctx, -5, 0, r)
      ctx.strokeStyle = '#d8c79a'
      ctx.lineWidth = 1.1
      ctx.stroke()
    }
    line(ctx, [[-5, 0], [12, 0]], '#f2e6c4', 1.4)
    for (const y of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(10, 0)
      ctx.quadraticCurveTo(13, y * 6.5, 17.5, y * 2.6)
      ctx.strokeStyle = STEEL[2]
      ctx.lineWidth = 2
      ctx.stroke()
    }
    return
  }
  if (volley) for (const y of [-3, 0, 3]) bolt(ctx, y, -5, y ? 9.5 : 12)
  else bolt(ctx, 0, -5, t.spec === 'longbow' ? 16 : 10 + t.tier)
}

function cannon(ctx: Ctx, t: Body, aim: number, t0: number): void {
  plinth(ctx, t.tier, '#33281a', '#7a5a2a')
  ctx.rotate(aim)
  const tones = ['#5a3f1c', '#c08d46', '#f3cd8b'] as const
  if (t.spec === 'mortar') {
    // A pot aimed at the sky: all bore, with a coal waiting in it.
    circle(ctx, 1, 0, 9.4)
    ctx.fillStyle = tones[0]
    ctx.fill()
    circle(ctx, 1, 0, 8.4)
    ctx.fillStyle = tones[1]
    ctx.fill()
    ctx.strokeStyle = tones[2]
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(1, 0, 7.4, Math.PI * 0.9, Math.PI * 1.7)
    ctx.stroke()
    circle(ctx, 2.2, 0, 5.4)
    ctx.fillStyle = '#17110c'
    ctx.fill()
    glow(ctx, 2.8, 0, 5, '#ff7a3c', 0.55 + 0.2 * Math.sin(t0 * 0.09 + t.id))
    for (const y of [-8.6, 8.6]) shape(ctx, [[-5, y - 1.4], [4, y - 1.4], [4, y + 1.4], [-5, y + 1.4]], STEEL[1])
    return
  }
  if (t.spec === 'breaker') {
    // A ram: square steel barrel and a wedge that means it.
    tube(ctx, -6, 11, 4.6, STEEL)
    shape(ctx, [[10, -6.6], [13, -6.6], [17.5, 0], [13, 6.6], [10, 6.6]], tones[0])
    shape(ctx, [[10.6, -5.6], [12.6, -5.6], [16.2, 0], [10.6, 0]], tones[2])
    shape(ctx, [[10.6, 0], [16.2, 0], [12.6, 5.6], [10.6, 5.6]], tones[1])
    ctx.fillStyle = tones[1]
    for (const x of [-4, 1, 6]) ctx.fillRect(x, -5.4, 1.8, 10.8)
    return
  }
  if (t.spec === 'thunderclap') {
    // A bell cast as a gun: a wide brass mouth, still ringing.
    tube(ctx, -7, 5, 3.4, tones)
    shape(ctx, [[3, -4], [13, -9.6], [15.5, -9.6], [15.5, 9.6], [13, 9.6], [3, 4]], tones[0])
    shape(ctx, [[4, -3.2], [13, -8.4], [13, 8.4], [4, 3.2]], tones[1])
    shape(ctx, [[4, -3.2], [13, -8.4], [13, -4], [4, -1.4]], tones[2])
    ellipse(ctx, 14.6, 0, 1.8, 7.6)
    ctx.fillStyle = '#17110c'
    ctx.fill()
    const ring = (t0 * 0.03 + t.id * 0.4) % 1
    ctx.globalAlpha = 0.5 * (1 - ring)
    ctx.strokeStyle = tones[2]
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(10, 0, 7 + ring * 8, -0.7, 0.7)
    ctx.stroke()
    ctx.globalAlpha = 1
    return
  }
  const half = 2.7 + t.tier * 0.5
  tube(ctx, 0, 11 + t.tier, half, tones)
  ctx.fillStyle = tones[0]
  for (let i = 0; i < t.tier; i++) ctx.fillRect(12 + t.tier - i * 4 - 2.2, -half - 1, 2.2, half * 2 + 2)
  circle(ctx, 0, 0, 5.6 + t.tier * 0.4)
  ctx.fillStyle = tones[0]
  ctx.fill()
  circle(ctx, 0, 0, 4.9 + t.tier * 0.4)
  ctx.fillStyle = tones[1]
  ctx.fill()
  ellipse(ctx, -1.2, -1.6, 2.6, 1.6)
  ctx.fillStyle = tones[2]
  ctx.fill()
}

/** One crystal: a kite with a lit face and a shaded one. */
function crystal(ctx: Ctx, x: number, y: number, angle: number, length: number, width: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  shape(ctx, [[-length * 0.25, 0], [length * 0.2, -width], [length, 0]], '#d9f6ff')
  shape(ctx, [[-length * 0.25, 0], [length * 0.2, width], [length, 0]], '#4d9fd0')
  ctx.restore()
}

function frost(ctx: Ctx, t: Body, t0: number): void {
  plinth(ctx, t.tier, '#17303f', '#4f91b5')
  const color = COLORS.towers.frost
  const pulse = 0.75 + 0.25 * Math.sin(t0 * 0.12 + t.id)
  glow(ctx, 0, 0, 12, color, 0.35 * pulse)
  if (t.spec === 'blizzard') {
    // The crystal spins up its own weather.
    ctx.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const a = t0 * 0.045 + (i * Math.PI * 2) / 3
      for (const [r, width, tone] of [[11.5, 2.6, '#8fdcffaa'], [8, 1.6, '#e6faff']] as const) {
        ctx.beginPath()
        ctx.arc(0, 0, r, a, a + 1.35)
        ctx.strokeStyle = tone
        ctx.lineWidth = width
        ctx.stroke()
      }
    }
    ctx.lineCap = 'butt'
    for (let i = 0; i < 6; i++) crystal(ctx, 0, 0, (i * Math.PI) / 3 + t0 * 0.01, 5.6, 1.7)
    return
  }
  if (t.spec === 'permafrost') {
    // Ground frozen through: a crown of heavy spikes.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.2
      crystal(ctx, Math.cos(a) * 3, Math.sin(a) * 3, a, i % 2 ? 8 : 11, i % 2 ? 2 : 2.8)
    }
    polygon(ctx, 0, 0, 4.4, 6, 0.3)
    ctx.fillStyle = '#eafaff'
    ctx.fill()
    return
  }
  if (t.spec === 'glacier') {
    // One block, and whatever it caught last still inside.
    for (const [r, tone] of [[11, '#2f6f98'], [9.6, '#8fd2ee']] as const) {
      polygon(ctx, 0, 0, r, 6, 0.26)
      ctx.fillStyle = tone
      ctx.fill()
    }
    shape(ctx, [[-8, -5], [-1, -9], [3, -3], [-5, 1]], '#dff6ff')
    shape(ctx, [[1, 8], [8, 4], [4, 1], [-3, 4]], '#4d9fd0')
    ctx.globalAlpha = 0.55 + 0.25 * pulse
    ellipse(ctx, 0.5, 0.5, 4, 2.6, 0.5)
    ctx.fillStyle = '#17405c'
    ctx.fill()
    ctx.globalAlpha = 1
    line(ctx, [[-6, 4], [-1, 1], [1, -4]], '#ffffffaa', 0.9)
    return
  }
  const shards = [0, 2, 4][t.tier - 1]!
  for (let i = 0; i < shards; i++) {
    const a = Math.PI / 4 + (i * Math.PI * 2) / shards
    crystal(ctx, Math.cos(a) * 5, Math.sin(a) * 5, a, 6.4, 1.9)
  }
  // The heart: a cut gem, every facet its own shade of cold.
  const facets = ['#e6faff', '#a5e2ff', '#5fb4e6', '#3a84b5', '#4d9fd0', '#bdecff']
  const r = 6.2 + t.tier * 0.5
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI * 0.83
    const b = a + Math.PI / 3
    shape(ctx, [[0, 0], [Math.cos(a) * r, Math.sin(a) * r], [Math.cos(b) * r, Math.sin(b) * r]], facets[i]!)
  }
  polygon(ctx, 0, 0, r * 0.45, 6, Math.PI / 6)
  ctx.globalAlpha = pulse
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.globalAlpha = 1
}

function spark(ctx: Ctx, from: readonly [number, number], to: readonly [number, number], seed: number, width = 1.1): void {
  const [x0, y0] = from
  const [x1, y1] = to
  const kink = (n: number): number => Math.sin(seed * 1.7 + n * 2.6) * 2
  line(ctx, [from, [x0 + (x1 - x0) * 0.35 + kink(1), y0 + (y1 - y0) * 0.35 + kink(2)], [x0 + (x1 - x0) * 0.7 - kink(3), y0 + (y1 - y0) * 0.7 + kink(4)], to], '#f1e8ff', width)
}

function orb(ctx: Ctx, x: number, y: number, r: number, power: number): void {
  glow(ctx, x, y, r * 2.4, COLORS.towers.tesla, power)
  circle(ctx, x, y, r)
  ctx.fillStyle = '#a57de8'
  ctx.fill()
  circle(ctx, x - r * 0.25, y - r * 0.3, r * 0.5)
  ctx.fillStyle = '#f6efff'
  ctx.fill()
}

function tesla(ctx: Ctx, t: Body, t0: number): void {
  plinth(ctx, t.tier, '#241a33', '#6a548c')
  const beat = Math.floor(t0 * 0.16) + t.id * 3
  const power = 0.5 + 0.3 * Math.abs(Math.sin(t0 * 0.1 + t.id))
  if (t.spec === 'lattice') {
    const pylons = [0, 1, 2].map((i) => [Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 3) * 9.6, Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 3) * 9.6] as const)
    pylons.forEach((p) => line(ctx, [[0, 0], p], '#4a3a6a', 3))
    pylons.forEach((p, i) => spark(ctx, p, pylons[(i + 1) % 3]!, beat + i))
    pylons.forEach(([x, y]) => orb(ctx, x, y, 2.6, power * 0.8))
    orb(ctx, 0, 0, 3.4, power)
    return
  }
  if (t.spec === 'capacitor') {
    for (const side of [-1, 1]) {
      roundRect(ctx, side * 8 - 3, -10, 6, 20, 1.5)
      ctx.fillStyle = '#4a3a6a'
      ctx.fill()
      ctx.strokeStyle = '#c9b0f5'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = '#d9c5ff'
      for (let i = 0; i < 4; i++) ctx.fillRect(side * 8 - 1.8, -7.6 + i * 4.2, 3.6, 1.8)
    }
    glow(ctx, 0, 0, 9, COLORS.towers.tesla, power)
    for (const y of [-6, 0, 6]) spark(ctx, [-5, y], [5, y * 0.6], beat + y, 1.5)
    return
  }
  if (t.spec === 'backlash') {
    // Two horns nearly closed, and an arc that cannot find the way out.
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(0, 0, 9, side * 0.45 + (side < 0 ? Math.PI : 0), side * 0.45 + (side < 0 ? Math.PI : 0) + 2.3)
      ctx.strokeStyle = '#4a3a6a'
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.strokeStyle = '#b89be8'
      ctx.lineWidth = 2.4
      ctx.stroke()
    }
    const turn = t0 * 0.2 + t.id
    for (let i = 0; i < 3; i++) {
      const from = turn + i * 2.1
      spark(ctx, [Math.cos(from) * 7, Math.sin(from) * 7], [Math.cos(from + 2.4) * 7, Math.sin(from + 2.4) * 7], beat + i, 1.2)
    }
    orb(ctx, 0, 0, 2.6, power)
    return
  }
  // A coil from above: windings around a charged ball.
  for (let ring = t.tier; ring >= 1; ring--) {
    circle(ctx, 0, 0, 4 + ring * 1.7)
    ctx.strokeStyle = ring % 2 ? '#7a5fb0' : '#4a3a6a'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    line(ctx, [[Math.cos(a) * 4, Math.sin(a) * 4], [Math.cos(a) * (6 + t.tier * 1.4), Math.sin(a) * (6 + t.tier * 1.4)]], '#cbb6f2', 1.2)
  }
  orb(ctx, 0, 0, 3.6 + t.tier * 0.4, power)
  const a = t0 * 0.31 + t.id * 2.1
  spark(ctx, [Math.cos(a) * 4, Math.sin(a) * 4], [Math.cos(a) * (8 + t.tier), Math.sin(a) * (8 + t.tier)], beat)
}

function sniper(ctx: Ctx, t: Body, aim: number, t0: number): void {
  plinth(ctx, t.tier, '#17302c', '#3f7a70')
  ctx.rotate(aim)
  const color = COLORS.towers.sniper
  const tones = ['#1f3d38', '#4fae9f', '#b6f3e8'] as const
  // Bipod, swung out under the barrel.
  if (t.tier > 1) for (const y of [-6, 6]) line(ctx, [[5, 0], [9, y]], STEEL[1], 1.3)
  shape(ctx, [[-10, -2.8], [-3, -1.8], [-3, 1.8], [-10, 2.8]], WOOD[1])
  if (t.spec === 'overpen') {
    // Two rails, and the light that runs between them.
    tube(ctx, -4, 3, 4, STEEL)
    for (const y of [-3.2, 3.2]) {
      ctx.fillStyle = tones[0]
      ctx.fillRect(0, y - 1.7, 17, 3.4)
      ctx.fillStyle = tones[1]
      ctx.fillRect(0, y - 1.1, 17, 2.2)
    }
    const run = (t0 * 0.35 + t.id * 5) % 15
    line(ctx, [[1, 0], [16, 0]], '#7ff5e2', 1.2)
    glow(ctx, 1 + run, 0, 4, '#c9fff6', 0.8)
    ctx.fillStyle = tones[2]
    for (const x of [4, 9, 14]) ctx.fillRect(x, -5, 1.4, 10)
    return
  }
  tube(ctx, -4, 12 + t.tier, 1.6 + t.tier * 0.15, tones)
  ctx.fillStyle = tones[0]
  ctx.fillRect(11 + t.tier, -2.8, 3, 5.6)
  ctx.fillStyle = color
  ctx.fillRect(11.8 + t.tier, -2.2, 1.4, 4.4)
  if (t.spec === 'executor') {
    // One great lens, red and patient.
    circle(ctx, 0, 0, 5.4)
    ctx.fillStyle = '#10211f'
    ctx.fill()
    ctx.strokeStyle = tones[2]
    ctx.lineWidth = 1.3
    ctx.stroke()
    glow(ctx, 0, 0, 6, '#ff5a4d', 0.55 + 0.25 * Math.sin(t0 * 0.07 + t.id))
    line(ctx, [[-5, 0], [5, 0]], '#ff9a8c', 0.8)
    line(ctx, [[0, -5], [0, 5]], '#ff9a8c', 0.8)
    circle(ctx, 0, 0, 1.4)
    ctx.fillStyle = '#ffe1da'
    ctx.fill()
    return
  }
  if (t.spec === 'trophy') {
    // Antlers over the stock, and tallies cut in the barrel.
    for (const y of [-1, 1]) {
      line(ctx, [[-5, y * 2], [-7, y * 6], [-4, y * 10.5]], '#efe2c0', 1.8)
      line(ctx, [[-6.6, y * 5], [-1.6, y * 7.4]], '#efe2c0', 1.4)
      line(ctx, [[-6, y * 7.4], [-9.6, y * 9]], '#efe2c0', 1.3)
    }
    ctx.fillStyle = '#efe2c0'
    for (const x of [5, 7, 9, 11]) ctx.fillRect(x, -1.6, 0.8, 3.2)
  }
  roundRect(ctx, -2, -2.4, 6 + t.tier, 4.8, 2)
  ctx.fillStyle = '#10211f'
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 0.9
  ctx.stroke()
  circle(ctx, 2.4 + t.tier, 0, 1.4)
  ctx.fillStyle = '#d5fff7'
  ctx.fill()
}

function beacon(ctx: Ctx, t: Body, t0: number): void {
  plinth(ctx, t.tier, '#33251a', '#8a5a38')
  const color = COLORS.towers.beacon
  // A ring of standing stones, one more for each tier, around a fire.
  const stones = 3 + t.tier
  for (let i = 0; i < stones; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / stones
    ctx.save()
    ctx.translate(Math.cos(a) * 8.4, Math.sin(a) * 8.4)
    ctx.rotate(a)
    ctx.fillStyle = '#2a1d14'
    ctx.fillRect(-1.8, -2.4, 4, 4.8)
    ctx.fillStyle = '#b98358'
    ctx.fillRect(-1.8, -2, 2.6, 4)
    ctx.restore()
  }
  circle(ctx, 0, 0, 5.2)
  ctx.fillStyle = '#1c110b'
  ctx.fill()
  glow(ctx, 0, 0, 9 + t.tier * 1.6, color, 0.6 + 0.2 * Math.sin(t0 * 0.08 + t.id))
  for (const [size, tone, lag] of [[4.6, '#ff7a35', 0], [3.1, '#ffb45c', 1.4], [1.7, '#fff0c4', 2.6]] as const) {
    const grow = size * (0.75 + t.tier * 0.12)
    const lean = Math.sin(t0 * 0.13 + t.id + lag) * 1.2
    ctx.beginPath()
    ctx.moveTo(-grow, 1.6)
    ctx.quadraticCurveTo(-grow, -grow, lean, -grow * 2)
    ctx.quadraticCurveTo(grow, -grow, grow, 1.6)
    ctx.quadraticCurveTo(0, grow + 1.4, -grow, 1.6)
    ctx.fillStyle = tone
    ctx.fill()
  }
  const halo = t0 * 0.05 + t.id
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.globalAlpha = 0.55
  for (const start of [halo, halo + Math.PI]) {
    ctx.beginPath()
    ctx.arc(0, 0, 12, start, start + 2.1)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

function lance(ctx: Ctx, t: Body, aim: number, t0: number): void {
  plinth(ctx, t.tier, '#321920', '#8a3f4f')
  ctx.rotate(aim)
  const color = COLORS.towers.lance
  const tones = ['#5a2430', '#d9576f', '#ffc3cd'] as const
  // The cradle that throws it.
  for (const y of [-1, 1]) shape(ctx, [[-6, y * 6], [3, y * 4.4], [5, y * 2.2], [-6, y * 2.6]], STEEL[y < 0 ? 2 : 1])
  tube(ctx, -9, 13, 1.1 + t.tier * 0.25, tones)
  if (t.spec === 'momentum') {
    // Fins that fill with light: it is always about to be faster.
    for (let i = 0; i < 3; i++) {
      const x = -9 + i * 5
      const lit = 0.45 + 0.55 * Math.max(0, Math.sin(t0 * 0.14 - i * 0.9 + t.id))
      ctx.globalAlpha = lit
      line(ctx, [[x, -7.5], [x + 5, 0], [x, 7.5]], '#ffd3da', 1.8)
    }
    ctx.globalAlpha = 1
  }
  if (t.spec === 'skewer') {
    // Barbed the whole way: whatever goes on does not come off.
    for (const x of [2, 7, 12]) shape(ctx, [[x + 4, 0], [x - 1, -4.4], [x + 0.8, 0], [x - 1, 4.4]], tones[2])
    shape(ctx, [[21, 0], [13.5, -3.6], [15, 0], [13.5, 3.6]], '#ffffff')
    return
  }
  if (t.spec === 'sunlance') {
    // A burning glass at the hilt, and rays along the shaft.
    glow(ctx, -2, 0, 13, '#ffc46b', 0.5 + 0.2 * Math.sin(t0 * 0.09 + t.id))
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + t0 * 0.008
      line(ctx, [[-2 + Math.cos(a) * 6, Math.sin(a) * 6], [-2 + Math.cos(a) * 9.4, Math.sin(a) * 9.4]], '#ffd98a', 1.5)
    }
    circle(ctx, -2, 0, 5)
    ctx.fillStyle = '#ffb347'
    ctx.fill()
    circle(ctx, -2.8, -0.8, 2.8)
    ctx.fillStyle = '#fff3cf'
    ctx.fill()
  }
  const head = 3 + t.tier * 0.5
  shape(ctx, [[20, 0], [12.5, -head], [13.8, 0]], tones[2])
  shape(ctx, [[20, 0], [12.5, head], [13.8, 0]], color)
  ctx.fillStyle = tones[0]
  ctx.fillRect(-10, -2.8, 3, 5.6)
}

function mint(ctx: Ctx, t: Body): void {
  plinth(ctx, t.tier, '#2e2614', '#8a6a2a')
  const stack = (x: number, y: number, count: number, r: number): void => {
    for (let i = 0; i < count; i++) {
      ellipse(ctx, x, y - i * 2.1, r, r * 0.52)
      ctx.fillStyle = '#6d5120'
      ctx.fill()
      ellipse(ctx, x, y - i * 2.1 - 0.8, r, r * 0.52)
      ctx.fillStyle = i === count - 1 ? '#f0cf85' : '#c49a45'
      ctx.fill()
    }
    const top = y - (count - 1) * 2.1 - 0.8
    ellipse(ctx, x, top, r * 0.62, r * 0.3)
    ctx.strokeStyle = '#9a752c'
    ctx.lineWidth = 0.9
    ctx.stroke()
  }
  if (t.tier === 1) stack(0, 3, 3, 6.4)
  else {
    stack(-3.8, 0.5, t.tier + 1, 5)
    stack(4.4, 1.5, t.tier, 4.6)
    if (t.tier === 3) {
      stack(0, 7, 2, 4.8)
      shape(ctx, [[0, -1], [3, 2], [0, 5.4], [-3, 2]], '#7fe3c9')
      shape(ctx, [[0, -1], [0, 5.4], [-3, 2]], '#d3fff3')
    }
  }
}

/** A plate in the road. `up` is how far the teeth stand out of it, 0 to 1. */
export function spikes(ctx: Ctx, t: Body, up: number): void {
  const r = 10.6
  ctx.fillStyle = 'rgba(4, 7, 11, 0.55)'
  roundRect(ctx, -r - 1, -r, (r + 1) * 2, (r + 1) * 2, 3)
  ctx.fill()
  ctx.fillStyle = ['#3a332c', '#38404a', '#454450'][t.tier - 1]!
  ctx.strokeStyle = ['#6e5c48', '#7d8a98', '#c2a866'][t.tier - 1]!
  ctx.lineWidth = 1.1
  roundRect(ctx, -r, -r, r * 2, r * 2, 2.4)
  ctx.fill()
  ctx.stroke()
  if (t.spec === 'mantrap') {
    // Two toothed jaws that snap across the plate.
    const gape = 8.4 - up * 5.4
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(0, 0, 9, gape, 0, side < 0 ? Math.PI : 0, side < 0 ? Math.PI * 2 : Math.PI)
      ctx.strokeStyle = STEEL[1]
      ctx.lineWidth = 2.2
      ctx.stroke()
      for (let i = -2; i <= 2; i++) {
        const y = side * gape * Math.sqrt(1 - (i * 3.4) ** 2 / 81)
        shape(ctx, [[i * 3.4 - 1.5, y], [i * 3.4, y - side * 4.2], [i * 3.4 + 1.5, y]], STEEL[2])
      }
    }
    circle(ctx, 0, 0, 2)
    ctx.fillStyle = '#e0af68'
    ctx.fill()
    return
  }
  if (t.spec === 'impaler') {
    // One stake where there were many, tall as the thing it is for.
    const tall = 7 + up * 13
    for (const [x, y] of [[-6.5, -5], [6.5, -5], [-6.5, 6], [6.5, 6]] as const) {
      shape(ctx, [[x - 1.6, y + 1], [x, y - 2 - up * 4], [x + 1.6, y + 1]], STEEL[1])
    }
    ellipse(ctx, 0, 4.4, 4.6, 2.4)
    ctx.fillStyle = '#12161c'
    ctx.fill()
    shape(ctx, [[-3.4, 4.6], [0, 4.6 - tall], [0, 5.6]], STEEL[2])
    shape(ctx, [[0, 4.6 - tall], [3.4, 4.6], [0, 5.6]], STEEL[1])
    shape(ctx, [[-1.2, 4.6 - tall * 0.68], [0, 4.6 - tall], [1.2, 4.6 - tall * 0.68]], '#d9576f')
    return
  }
  const loose = t.spec === 'caltrops'
  const rows = t.tier === 1 ? 2 : 3
  const gap = (r * 2) / (rows + 1)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < rows; col++) {
      // Caltrops lie where they were thrown; the rest stand in ranks.
      const jx = loose ? ((row * 5 + col * 3) % 4) - 1.5 : 0
      const jy = loose ? ((row * 3 + col * 7) % 4) - 1.5 : 0
      const x = -r + gap * (col + 1) + jx
      const y = -r + gap * (row + 1) + jy
      ctx.fillStyle = '#12161c'
      ellipse(ctx, x, y + 1, 2.3, 1.5)
      ctx.fill()
      const tall = 2.4 + up * (5.4 + t.tier)
      if (loose) {
        for (const a of [0.4, 2.5, 4.6]) shape(ctx, [[x, y], [x + Math.cos(a) * (4 + up * 2), y + Math.sin(a) * (3.4 + up * 2)], [x + Math.cos(a + 0.7) * 1.4, y + Math.sin(a + 0.7) * 1.4]], STEEL[2])
        continue
      }
      shape(ctx, [[x - 1.9, y + 1], [x, y - tall], [x, y + 1.4]], STEEL[2])
      shape(ctx, [[x, y - tall], [x + 1.9, y + 1], [x, y + 1.4]], STEEL[1])
    }
  }
}

export function drawTowerBody(ctx: Ctx, t: Body, aim: number, t0: number): void {
  switch (t.type) {
    case 'arrow': return arrow(ctx, t, aim)
    case 'cannon': return cannon(ctx, t, aim, t0)
    case 'frost': return frost(ctx, t, t0)
    case 'tesla': return tesla(ctx, t, t0)
    case 'sniper': return sniper(ctx, t, aim, t0)
    case 'beacon': return beacon(ctx, t, t0)
    case 'lance': return lance(ctx, t, aim, t0)
    case 'mint': return mint(ctx, t)
    case 'spikes': return spikes(ctx, t, 0.6)
  }
}

// The six named bosses, each with its own silhouette so a player knows which
// fight walked in before reading a word. Drawn around the origin; `r` is the
// body radius the hit rings and health bar are laid out against.
import type { EnemyType } from '../../engine/types'
import { mix } from './creatures'
import { circle, ellipse, glow, hexToRgba } from './primitives'

export interface BossPose {
  heading: number
  r: number
  phase: number // walk cycle, already scaled by the creature's own pace
  t: number // ambient clock
  color: string
  hatch: number // 0..1, how close the next brood is
}

const DARK = '#160a16'

// Lit from the crest, falling off to a dark flank: gives the big bodies weight.
function lit(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number): CanvasGradient {
  const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r)
  g.addColorStop(0, mix(color, '#ffffff', 0.4))
  g.addColorStop(0.45, color)
  g.addColorStop(1, mix(color, DARK, 0.55))
  return g
}

function poly(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], r: number): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)))
  ctx.closePath()
}

// Spirebreaker: a siege beetle. Plated back, planted legs, a forked ram.
function spirebreaker(ctx: CanvasRenderingContext2D, { heading, r, phase, color }: BossPose): void {
  ctx.rotate(heading)
  ctx.strokeStyle = color
  ctx.lineWidth = 2.4
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const step = Math.sin(phase * 1.4 + i * 2.1 + (side > 0 ? Math.PI : 0)) * 0.18
      const ox = 0.45 - i * 0.5
      ctx.beginPath()
      ctx.moveTo(ox * r, side * 0.5 * r)
      ctx.lineTo((ox + 0.1 + step) * r, side * 1.05 * r)
      ctx.lineTo((ox - 0.12 + step) * r, side * 1.3 * r)
      ctx.stroke()
    }
  }
  ctx.fillStyle = color
  poly(ctx, [[0.65, -0.22], [1.55, -0.5], [1.2, -0.16], [1.2, 0.16], [1.55, 0.5], [0.65, 0.22]], r)
  ctx.fill()
  ctx.fillStyle = DARK
  ellipse(ctx, -0.15 * r, 0, r * 1.02, r * 0.86)
  ctx.fill()
  ctx.fillStyle = lit(ctx, color, 0.05 * r, 0, r * 1.05)
  ellipse(ctx, -0.15 * r, 0, r * 0.92, r * 0.76)
  ctx.fill()
  ctx.strokeStyle = DARK
  ctx.lineWidth = 1.8
  for (const x of [0.35, -0.1, -0.55]) {
    ctx.beginPath()
    ctx.moveTo(x * r, -0.7 * r)
    ctx.quadraticCurveTo((x - 0.22) * r, 0, x * r, 0.7 * r)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0.4 * r, 0)
  ctx.lineTo(-1.05 * r, 0)
  ctx.stroke()
  ctx.fillStyle = '#fff2b6'
  for (const side of [-1, 1]) {
    circle(ctx, 0.66 * r, side * 0.26 * r, r * 0.1)
    ctx.fill()
  }
}

// Gravemind: a swollen brain dragging tendrils, sacs bulging as they ripen.
function gravemind(ctx: CanvasRenderingContext2D, { heading, r, phase, t, color, hatch }: BossPose): void {
  ctx.rotate(heading)
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  for (let i = 0; i < 5; i++) {
    const y = (i - 2) * 0.32
    const wave = Math.sin(phase + i * 1.3) * 0.25
    ctx.lineWidth = 3 - Math.abs(i - 2) * 0.5
    ctx.beginPath()
    ctx.moveTo(-0.5 * r, y * r)
    ctx.quadraticCurveTo(-1.1 * r, (y + wave) * r, -1.65 * r, (y * 1.3 - wave) * r)
    ctx.stroke()
  }
  ctx.lineCap = 'butt'
  const throb = 1 + 0.04 * Math.sin(t * 0.12)
  const lobes = [[0.35, -0.38, 0.52], [0.35, 0.38, 0.52], [-0.3, -0.42, 0.55], [-0.3, 0.42, 0.55], [0.02, 0, 0.66]] as const
  ctx.fillStyle = DARK
  for (const [x, y, s] of lobes) { circle(ctx, x * r, y * r, (s + 0.09) * r * throb); ctx.fill() }
  ctx.fillStyle = lit(ctx, color, 0.05 * r, 0, r * 1.05)
  for (const [x, y, s] of lobes) { circle(ctx, x * r, y * r, s * r * throb); ctx.fill() }
  ctx.strokeStyle = 'rgba(30, 6, 16, 0.75)'
  ctx.lineWidth = 1.6
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(0.3 * r, side * 0.42 * r, 0.26 * r, 0.4, 3.6)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(-0.32 * r, side * 0.42 * r, 0.28 * r, 2.4, 5.8)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0.8 * r, 0)
  ctx.lineTo(-0.8 * r, 0)
  ctx.stroke()
  ctx.fillStyle = '#ffd28f'
  for (const [x, y] of [[-0.72, -0.55], [-0.85, 0.05], [-0.68, 0.6]] as const) {
    circle(ctx, x * r, y * r, r * (0.1 + 0.16 * hatch))
    ctx.fill()
  }
}

function airShadow(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)'
  ellipse(ctx, 3, r * 0.95, r * 1.1, r * 0.35)
  ctx.fill()
}

// Stormcaller: a storm-ray. Broad beating wings with a live arc between them.
function stormcaller(ctx: CanvasRenderingContext2D, { heading, r, phase, t, color }: BossPose): void {
  airShadow(ctx, r)
  ctx.translate(0, -3)
  ctx.rotate(heading)
  ctx.scale(1.2, 1.2)
  const beat = 0.82 + 0.22 * Math.sin(phase * 1.5)
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-0.6 * r, 0)
  ctx.quadraticCurveTo(-1.3 * r, Math.sin(phase) * 0.35 * r, -1.9 * r, 0)
  ctx.stroke()
  const wing = lit(ctx, color, 0.2 * r, 0, r * 1.75)
  for (const side of [-1, 1]) {
    ctx.fillStyle = wing
    poly(ctx, [[0.75, side * 0.12], [0.1, side * 1.55 * beat], [-0.35, side * 1.75 * beat], [-0.2, side * 1.0 * beat], [-0.6, side * 0.95 * beat], [-0.75, side * 0.2]], r)
    ctx.fill()
    ctx.strokeStyle = 'rgba(70, 42, 8, 0.7)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(0.35 * r, side * 0.2 * r)
    ctx.lineTo(-0.2 * r, side * 1.45 * beat * r)
    ctx.moveTo(0.05 * r, side * 0.2 * r)
    ctx.lineTo(-0.35 * r, side * 0.95 * beat * r)
    ctx.stroke()
  }
  ctx.fillStyle = '#3c2508'
  poly(ctx, [[1.05, 0], [0.45, -0.3], [-0.7, -0.2], [-0.7, 0.2], [0.45, 0.3]], r)
  ctx.fill()
  ctx.strokeStyle = '#f4fbff'
  ctx.lineWidth = 1.5
  const flick = Math.floor(t / 4)
  ctx.beginPath()
  for (let i = 0; i <= 6; i++) {
    const y = (i / 6 - 0.5) * 2.3 * beat
    const x = -0.15 + (((flick * 7 + i * 5) % 5) - 2) * 0.09
    if (i === 0) ctx.moveTo(x * r, y * r)
    else ctx.lineTo(x * r, y * r)
  }
  ctx.stroke()
  ctx.fillStyle = '#f4fbff'
  for (const side of [-1, 1]) { circle(ctx, 0.62 * r, side * 0.13 * r, r * 0.08); ctx.fill() }
}

// Veilwarden: an empty hood trailing its own shroud.
function veilwarden(ctx: CanvasRenderingContext2D, { heading, r, phase, t, color }: BossPose): void {
  ctx.rotate(heading)
  const base = ctx.globalAlpha
  for (let i = 2; i >= 0; i--) {
    const drift = Math.sin(phase * 0.7 + i) * 0.14
    ctx.globalAlpha = base * (0.28 + (2 - i) * 0.22)
    ctx.fillStyle = i === 0 ? lit(ctx, color, 0.1 * r, 0, r * 1.6) : color
    ctx.beginPath()
    ctx.moveTo((0.75 - i * 0.1) * r, 0)
    ctx.bezierCurveTo(0.4 * r, -1.25 * r, -0.7 * r, -1.0 * r, (-1.25 - i * 0.3) * r, (-0.75 + drift) * r)
    ctx.lineTo((-0.85 - i * 0.2) * r, -0.3 * r)
    ctx.lineTo((-1.45 - i * 0.3) * r, drift * r)
    ctx.lineTo((-0.85 - i * 0.2) * r, 0.3 * r)
    ctx.lineTo((-1.25 - i * 0.3) * r, (0.75 + drift) * r)
    ctx.bezierCurveTo(-0.7 * r, 1.0 * r, 0.4 * r, 1.25 * r, (0.75 - i * 0.1) * r, 0)
    ctx.fill()
  }
  ctx.globalAlpha = base
  ctx.fillStyle = '#120f24'
  ellipse(ctx, 0.22 * r, 0, r * 0.42, r * 0.5)
  ctx.fill()
  ctx.fillStyle = '#f3ecff'
  const blink = Math.sin(t * 0.05) > -0.95 ? 0.14 : 0.03
  for (const side of [-1, 1]) { ellipse(ctx, 0.36 * r, side * 0.2 * r, r * 0.08, r * blink); ctx.fill() }
}

// Blightmother: a rotting bloom, spores lifting off on every breath.
function blightmother(ctx: CanvasRenderingContext2D, { r, phase, t, color }: BossPose): void {
  const breathe = 1 + 0.06 * Math.sin(phase * 0.6)
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7 + t * 0.004
    ctx.save()
    ctx.rotate(a)
    ctx.fillStyle = DARK
    ellipse(ctx, 0.75 * r * breathe, 0, r * 0.5, r * 0.36)
    ctx.fill()
    ctx.fillStyle = lit(ctx, color, 0.85 * r, 0, r * 0.6)
    ellipse(ctx, 0.75 * r * breathe, 0, r * 0.43, r * 0.29)
    ctx.fill()
    ctx.strokeStyle = 'rgba(20, 45, 14, 0.8)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(0.4 * r, 0)
    ctx.lineTo(1.05 * r, 0)
    ctx.stroke()
    ctx.restore()
  }
  ctx.fillStyle = '#26351b'
  circle(ctx, 0, 0, r * 0.55)
  ctx.fill()
  ctx.fillStyle = '#e3f58c'
  circle(ctx, 0, 0, r * 0.3 * breathe)
  ctx.fill()
  ctx.fillStyle = '#26351b'
  ellipse(ctx, 0, 0, r * 0.08, r * 0.26)
  ctx.fill()
  for (let i = 0; i < 6; i++) {
    const age = (t * 0.008 + i / 6) % 1
    const a = i * 2.4
    ctx.fillStyle = `rgba(227, 245, 140, ${0.8 * (1 - age)})`
    circle(ctx, Math.cos(a) * r * (0.6 + age), Math.sin(a) * r * (0.6 + age), 1.6)
    ctx.fill()
  }
}

// Zephyrhost: the eye of a small cyclone, its flight circling the wall.
function zephyrhost(ctx: CanvasRenderingContext2D, { r, phase, t, color, hatch }: BossPose): void {
  airShadow(ctx, r)
  ctx.translate(0, -3)
  ctx.strokeStyle = color
  for (let i = 0; i < 4; i++) {
    const a = t * 0.05 * (i % 2 === 0 ? 1 : 0.7) + (i * Math.PI) / 2
    ctx.lineWidth = 3.2 - i * 0.5
    ctx.beginPath()
    ctx.arc(0, 0, r * (0.62 + i * 0.2), a, a + 2.3)
    ctx.stroke()
  }
  ctx.fillStyle = '#123039'
  circle(ctx, 0, 0, r * 0.5)
  ctx.fill()
  ctx.fillStyle = '#f0fdff'
  circle(ctx, 0, 0, r * (0.2 + 0.03 * Math.sin(phase)))
  ctx.fill()
  for (let i = 0; i < 3; i++) {
    const a = -t * 0.035 + (i * Math.PI * 2) / 3
    ctx.save()
    ctx.translate(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3)
    ctx.rotate(a - Math.PI / 2)
    const s = r * (0.2 + 0.1 * hatch)
    ctx.fillStyle = '#d7f5fb'
    poly(ctx, [[1.2, 0], [-0.8, -1], [-0.3, 0], [-0.8, 1]], s)
    ctx.fill()
    ctx.restore()
  }
}

const BODIES: Partial<Record<EnemyType, (ctx: CanvasRenderingContext2D, pose: BossPose) => void>> = {
  boss: spirebreaker,
  boss2: gravemind,
  boss3: stormcaller,
  boss4: veilwarden,
  boss5: blightmother,
  boss6: zephyrhost,
}

/** Draws a named boss; returns false for anything without a body here. */
export function drawBossBody(ctx: CanvasRenderingContext2D, type: EnemyType, pose: BossPose): boolean {
  const body = BODIES[type]
  if (!body) return false
  // A breathing aura marks royalty from across the board.
  const base = ctx.globalAlpha
  glow(ctx, 0, 0, pose.r * 2, pose.color, 0.3 * base)
  ctx.strokeStyle = hexToRgba(pose.color, 0.3)
  ctx.lineWidth = 1
  circle(ctx, 0, 0, pose.r * 1.5 + Math.sin(pose.t * 0.08) * 2)
  ctx.stroke()
  body(ctx, pose)
  ctx.lineWidth = 1
  return true
}

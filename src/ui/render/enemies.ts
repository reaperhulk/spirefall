// The enemy pass: bodies, health, status tells, and the per-entity heading and
// spawn-pop caches that make them move like creatures instead of sprites.


import { getRunMap } from '../../engine/mapgen'
import { ENEMIES, EXECUTE_THRESHOLD_PCT } from '../../data/content'
import type { Enemy, EnemyType, Vec } from '../../engine/types'
import { drawBossBody } from './bosses'
import type { GameSession } from '../session'
import { settings } from '../settings'
import { animTime, circle, drawStar, easeOutBack, ellipse, glow, px, roundRect } from './primitives'
import { CHAMPION_COLORS, COLORS, enemyColor } from './theme'
const ENEMY_RADIUS: Record<string, number> = {
  runner: 8,
  swarmling: 5,
  brute: 12,
  shieldbearer: 10,
  flier: 7,
  healer: 10,
  splitter: 9,
  splitling: 5,
  wraith: 8,
  carrier: 13,
  sapper: 9,
  herald: 11,
  goldback: 11,
  boss: 16,
  boss2: 16,
  boss3: 15,
  boss4: 17,
  boss5: 18,
  boss6: 18,
  boss_final: 22,
}


// Last known facing per enemy id — enemies keep their heading while standing
// still (walled in, spawn tick). Render-only cache, cleared when it grows.
const headings = new Map<number, number>()


// First time the renderer saw each enemy id, for the spawn pop-in. Wall
// clock is fine: it's a one-shot 220ms flourish, not sim state.
const firstSeen = new Map<number, number>()
let previousSession = -1
let previousFrame: import('../../engine/types').RunState | null = null
const prevById = new Map<number, Enemy>()


// Enemies are little creatures now: bodies orient along their movement
// heading and animate with sim-time walk cycles (frozen on pause, faster on
// fast-forward), each offset by id so packs don't march in lockstep.
export function drawEnemies(ctx: CanvasRenderingContext2D, session: GameSession, focusedId: number | null = null): void {
  const t0 = animTime(session)
  const state = session.state
  const alpha = session.alpha
  if (previousSession !== session.renderId) { headings.clear(); firstSeen.clear(); previousSession = session.renderId }
  if (previousFrame !== session.prev) {
    prevById.clear()
    for (const p of session.prev.enemies) prevById.set(p.id, p)
    previousFrame = session.prev
  }
  if (headings.size > 600) headings.clear()
  if (firstSeen.size > 600) firstSeen.clear()
  const wallNow = performance.now()
  const spire = getRunMap(state).spire

  for (const e of session.state.enemies) {
    const prev = prevById.get(e.id)
    const pos: Vec = prev
      ? { x: prev.pos.x + (e.pos.x - prev.pos.x) * alpha, y: prev.pos.y + (e.pos.y - prev.pos.y) * alpha }
      : e.pos
    if (prev) {
      const dx = e.pos.x - prev.pos.x
      const dy = e.pos.y - prev.pos.y
      if (dx !== 0 || dy !== 0) headings.set(e.id, Math.atan2(dy, dx))
    }
    const heading = headings.get(e.id) ?? 0
    const x = px(pos.x)
    const y = px(pos.y)
    const r = (ENEMY_RADIUS[e.type] ?? 8) * (e.champion ? 1.35 : 1)
    const color = enemyColor(e.type)
    // Walk phase scales with the creature's own speed so slows visibly
    // drag the gait too.
    const gait = e.slowTicks > 0 ? e.slowFactor / 100 : 1
    const phase = t0 * 0.22 * gait * (e.speed / 100) + e.id * 1.7

    // Spawn pop-in: new arrivals scale up with a little overshoot.
    if (!firstSeen.has(e.id)) firstSeen.set(e.id, wallNow)
    const popAge = (wallNow - firstSeen.get(e.id)!) / 220
    const pop = popAge < 1 && !settings.reducedMotion ? 0.4 + 0.6 * easeOutBack(popAge) : 1

    // Ground shadow anchors every walker to the field (airborne enemies —
    // fliers, Stormcaller, Zephyrhost — draw their own, smaller and offset;
    // phased enemies cast none — nothing there to cast it (that covers
    // Veilwarden too, not just wraiths).
    if (!ENEMIES[e.type].flying && !e.phased) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)'
      ellipse(ctx, x, y + r * 0.55, r * 0.95 * pop, r * 0.32 * pop)
      ctx.fill()
    }

    if (e.champion) {
      // Somebody: a turning ring of runes in its trait's color, and a crown.
      const trait = CHAMPION_COLORS[e.champion]
      glow(ctx, x, y, r * 2.4, trait, 0.5)
      ctx.save()
      ctx.translate(x, y)
      ctx.strokeStyle = trait
      ctx.lineWidth = 1.8
      circle(ctx, 0, 0, r + 6)
      ctx.setLineDash([7, 4])
      ctx.lineDashOffset = settings.reducedMotion ? 0 : -t0 * 0.25
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#ffd67a'
      ctx.strokeStyle = '#3a2708'
      ctx.lineWidth = 1
      ctx.beginPath()
      const top = -r - 20
      ctx.moveTo(-7, top + 8)
      ctx.lineTo(-8, top)
      ctx.lineTo(-3.5, top + 4)
      ctx.lineTo(0, top - 2)
      ctx.lineTo(3.5, top + 4)
      ctx.lineTo(8, top)
      ctx.lineTo(7, top + 8)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }

    ctx.save()
    ctx.translate(x, y)
    ctx.scale(pop, pop)
    drawCreature(ctx, e, { heading, r, phase, t: t0, color })
    ctx.restore()

    // Status tells, in one visual language: slows ring blue, haste streaks
    // amber, burns flicker ember, brittleness crazes the body with pale ice.
    if (e.slowTicks > 0 && e.slowFactor <= 100) {
      ctx.strokeStyle = COLORS.towers.frost
      ctx.beginPath()
      ctx.arc(x, y, r + 3, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (e.slowTicks > 0 && e.slowFactor > 100) {
      // Keep the wake behind the creature through bends in the path.
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(heading)
      ctx.strokeStyle = 'rgba(255, 199, 119, 0.65)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      for (const side of [-1, 0, 1]) {
        const dy = side * r * 0.4
        ctx.moveTo(-r - (side === 0 ? 10 : 6), dy)
        ctx.lineTo(-r - 1, dy)
      }
      ctx.stroke()
      ctx.restore()
    }
    if (e.burnTicks > 0) {
      const flick = 0.5 + 0.5 * Math.sin(t0 * 0.9 + e.id * 2.3)
      glow(ctx, x, y - r * 0.5, r * 1.6, '#ff7a3c', 0.25 + 0.2 * flick)
      ctx.fillStyle = '#ffb27a'
      ctx.globalAlpha = 0.7
      ellipse(ctx, x + r * 0.35, y - r - 2 - flick * 2, 1.8, 3.2 + flick * 1.5)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    if (e.brittleTicks > 0) {
      ctx.strokeStyle = 'rgba(200, 235, 255, 0.85)'
      ctx.lineWidth = 1
      // Craze lines: three fixed-angle cracks across the body.
      for (const a of [0.6, 2.2, 4.1]) {
        const dx = Math.cos(a)
        const dy = Math.sin(a)
        ctx.beginPath()
        ctx.moveTo(x - dx * r * 0.8, y - dy * r * 0.8)
        ctx.lineTo(x + dx * r * 0.5, y + dy * r * 0.5)
        ctx.stroke()
      }
    }
    // Out on a bridge with nowhere to dodge: the extra damage, worn openly.
    if (e.exposed) {
      ctx.strokeStyle = '#ffb27a'
      ctx.lineWidth = 1.5
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(x + side * (r + 8), y - 4)
        ctx.lineTo(x + side * (r + 4), y)
        ctx.lineTo(x + side * (r + 8), y + 4)
        ctx.stroke()
      }
      ctx.lineWidth = 1
    }
    // Fresh hits flash the body white for a blink.
    const hitAt = session.hits.get(e.id)
    if (hitAt !== undefined) {
      const hitAge = (performance.now() - hitAt) / 110
      if (hitAge < 1) {
        ctx.fillStyle = '#ffffff'
        ctx.globalAlpha = 0.55 * (1 - hitAge)
        circle(ctx, x, y, r)
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
    // Small threats stay plain. Heavy creatures get corner brackets;
    // imminent leaks get an arrow, so urgency does not depend on hue.
    if (e.type.startsWith('boss') || ENEMIES[e.type].elite) {
      ctx.strokeStyle = e.type.startsWith('boss') ? '#ffe6ad' : '#f0bccb'
      ctx.lineWidth = 1.5
      for (const side of [-1,1]) { ctx.beginPath();ctx.moveTo(x+side*(r+4),y-4);ctx.lineTo(x+side*(r+4),y-r-3);ctx.lineTo(x+side*(r-1),y-r-3);ctx.stroke() }
    }
    if ((e.pos.x-(spire.cx*1000+500))**2+(e.pos.y-(spire.cy*1000+500))**2 < 2500**2) {
      ctx.fillStyle = '#fff0d0';ctx.beginPath();ctx.moveTo(x-4,y-r-14);ctx.lineTo(x+4,y-r-14);ctx.lineTo(x,y-r-9);ctx.closePath();ctx.fill()
    }
    if ((e.frostStacks ?? 0) > 0) {
      ctx.fillStyle = '#c8f8ff';ctx.strokeStyle = '#244d68';ctx.lineWidth = 1
      for (let i=0;i<(e.frostStacks ?? 0);i++) {
        const sx = x + (i-((e.frostStacks ?? 0)-1)/2)*6
        ctx.beginPath();ctx.moveTo(sx,y+r+1);ctx.lineTo(sx+2.5,y+r+5);ctx.lineTo(sx,y+r+9);ctx.lineTo(sx-2.5,y+r+5);ctx.closePath();ctx.fill();ctx.stroke()
      }
    }
    drawBossMechRing(ctx, e, x, y, r)
    // Defense stats are worn openly: ⛨N = shield (hits ≤ N bounce),
    // ▣N = armor (every hit loses N, min 1 lands).
    if (e.shield > 0 || e.armor > 0) {
      ctx.font = 'bold 8px ui-monospace, monospace'
      ctx.textAlign = 'center'
      const parts: string[] = []
      if (e.shield > 0) parts.push(`⛨${e.shield}`)
      if (e.armor > 0) parts.push(`▣${e.armor}`)
      // Give the ice-stack diamonds their own row. Outline the lettering
      // so a shield value remains legible over pale terrain and other foes.
      const baseline = y + r + ((e.frostStacks ?? 0) > 0 ? 18 : 9)
      const label = parts.join(' ')
      ctx.strokeStyle = '#101522'
      ctx.lineWidth = 2.5
      ctx.strokeText(label, x, baseline)
      ctx.lineWidth = 1
      ctx.fillStyle = e.shield > 0 ? '#c0caf5' : '#a8b0c8'
      ctx.fillText(label, x, baseline)
      ctx.textAlign = 'left'
    }
    // HP bar: color tells the story at a glance — green, amber, then red.
    if (e.hp < e.maxHp) {
      const bw = r * 2
      const frac = e.hp / e.maxHp
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
      ctx.fillRect(x - r - 0.5, y - r - 6.5, bw + 1, 4)
      ctx.fillStyle = COLORS.hpBack
      ctx.fillRect(x - r, y - r - 6, bw, 3)
      ctx.fillStyle = frac > 0.5 ? COLORS.hpFill : frac > 0.25 ? '#e0af68' : '#db4b4b'
      ctx.fillRect(x - r, y - r - 6, bw * frac, 3)
    }

    // A reticle marks the creature the side brief is describing.
    if (e.id === focusedId) {
      ctx.strokeStyle = '#fff2b6'
      ctx.lineWidth = 1.5
      for (let q = 0; q < 4; q++) {
        const a = (q * Math.PI) / 2 + Math.PI / 4
        ctx.beginPath()
        ctx.arc(x, y, r + 8, a - 0.35, a + 0.35)
        ctx.stroke()
      }
      ctx.lineWidth = 1
    }

    // Execute window: while the blade is ready, a wounded enemy wears a
    // pulsing gold ring — click it to finish it. Ring gone = blade cooling.
    if (
      state.executeCd === 0 &&
      !e.phased &&
      e.hp > 0 &&
      e.hp * 100 <= e.maxHp * EXECUTE_THRESHOLD_PCT
    ) {
      ctx.strokeStyle = '#e0af68'
      ctx.globalAlpha = 0.55 + 0.3 * Math.sin(t0 * 0.3)
      ctx.setLineDash([3, 3])
      circle(ctx, x, y, r + 4)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
  }
}


// One creature around the origin, with no board, health or status around it —
// the battlefield, the Codex and the scouting report all draw this.
type Creature = Pick<Enemy, 'id' | 'type' | 'phased' | 'broodCooldown' | 'mechActiveTicks' | 'mechCooldown' | 'jamCooldown'>
function drawCreature(
  ctx: CanvasRenderingContext2D,
  e: Creature,
  { heading, r, phase, t: t0, color }: { heading: number; r: number; phase: number; t: number; color: string },
): void {
  switch (e.type) {
    case 'runner':
      drawWalker(ctx, heading, r, phase, color)
      break
    case 'swarmling':
    case 'splitling': {
      // Small skitterers: quick lateral wiggle + antennae.
      const wiggle = Math.sin(phase * 2.3) * 1.5
      ctx.rotate(heading)
      ctx.translate(0, wiggle)
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * 1.15, r * 0.85)
      ctx.fill()
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.moveTo(r * 0.8, -1)
      ctx.lineTo(r * 1.7, -3 + Math.sin(phase * 2.3) * 1)
      ctx.moveTo(r * 0.8, 1)
      ctx.lineTo(r * 1.7, 3 + Math.cos(phase * 2.3) * 1)
      ctx.stroke()
      break
    }
    case 'brute': {
      // Heavy stomper: squash-and-stretch on a slow cycle, shoulder plates.
      const stomp = 1 + 0.07 * Math.sin(phase * 0.7)
      ctx.rotate(heading)
      ctx.scale(stomp, 2 - stomp)
      ctx.fillStyle = color
      roundRect(ctx, -r, -r * 0.85, r * 2, r * 1.7, 4)
      ctx.fill()
      ctx.fillStyle = '#7a2a2a'
      ctx.fillRect(-r * 0.7, -r * 0.85, r * 0.5, r * 1.7) // back plate
      ctx.fillStyle = '#0b0e14'
      ctx.fillRect(r * 0.35, -r * 0.4, r * 0.35, r * 0.8) // visor
      break
    }
    case 'shieldbearer': {
      ctx.rotate(heading)
      const sway = Math.sin(phase) * 0.08
      ctx.rotate(sway)
      ctx.fillStyle = color
      circle(ctx, 0, 0, r * 0.85)
      ctx.fill()
      // The shield itself: a thick arc held toward the direction of travel.
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(0, 0, r + 1.5, -Math.PI / 2.6, Math.PI / 2.6)
      ctx.stroke()
      ctx.lineWidth = 1
      break
    }
    case 'flier': {
      // Airborne: bobbing body, flapping wings, shadow on the ground below.
      const flap = Math.sin(phase * 3.1)
      const hover = Math.sin(phase * 0.9) * 1.5
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      ellipse(ctx, 2, 6, r * 0.9, r * 0.35) // ground shadow
      ctx.fill()
      ctx.translate(0, hover - 2)
      ctx.rotate(heading)
      ctx.fillStyle = color
      for (const side of [-1, 1]) {
        ctx.beginPath() // wings
        ctx.moveTo(-r * 0.2, 0)
        ctx.lineTo(-r * 0.9, side * r * (0.9 + 0.55 * flap))
        ctx.lineTo(r * 0.25, side * r * 0.3)
        ctx.closePath()
        ctx.fill()
      }
      ellipse(ctx, 0, 0, r * 1.05, r * 0.5)
      ctx.fill()
      ctx.fillStyle = '#0b0e14'
      circle(ctx, r * 0.55, 0, 1.4) // eye
      ctx.fill()
      break
    }
    case 'healer': {
      // Robed mender: slow glide, pulsing halo.
      const pulse = (t0 * 0.05 + e.id) % 1
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.5 * (1 - pulse)
      circle(ctx, 0, 0, r + 2 + pulse * 6)
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.rotate(heading)
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * 1.05, r * 0.9)
      ctx.fill()
      ctx.rotate(-heading)
      ctx.fillStyle = '#0b0e14'
      ctx.fillRect(-1.5, -5, 3, 10)
      ctx.fillRect(-5, -1.5, 10, 3)
      break
    }
    case 'splitter': {
      // A blob barely holding together: two cores jiggling inside.
      const jiggle = Math.sin(phase * 1.6) * r * 0.22
      ctx.rotate(heading)
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * (1.05 + 0.06 * Math.sin(phase)), r * (0.95 - 0.06 * Math.sin(phase)))
      ctx.fill()
      ctx.fillStyle = enemyColor('splitling')
      circle(ctx, -r * 0.35, jiggle, r * 0.32)
      ctx.fill()
      circle(ctx, r * 0.35, -jiggle, r * 0.32)
      ctx.fill()
      break
    }
    case 'wraith': {
      // A ghost: wispy body with a trailing tail, translucent while phased.
      const wisp = Math.sin(phase * 1.4)
      ctx.globalAlpha = e.phased ? 0.3 : 0.9
      ctx.rotate(heading)
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * 1.1, r * 0.7)
      ctx.fill()
      ctx.beginPath() // tail
      ctx.moveTo(-r * 0.6, 0)
      ctx.quadraticCurveTo(-r * 1.6, wisp * r * 0.6, -r * 2.1, wisp * r * 0.2)
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.fillStyle = '#0b0e14'
      circle(ctx, r * 0.5, 0, 1.5)
      ctx.fill()
      ctx.globalAlpha = 1
      break
    }
    case 'carrier': {
      // Broodmother: a swollen sac-laden body; the sacs swell as the next
      // brood nears hatching.
      const hatch = 1 - e.broodCooldown / (ENEMIES[e.type].brood?.everyTicks ?? 90)
      ctx.rotate(heading)
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * 1.15, r * 0.9)
      ctx.fill()
      ctx.fillStyle = enemyColor('swarmling')
      for (const [ox, oy] of [
        [-r * 0.45, -r * 0.3],
        [-r * 0.1, r * 0.35],
        [r * 0.4, -r * 0.15],
      ] as const) {
        circle(ctx, ox, oy, r * (0.18 + 0.14 * Math.max(0, Math.min(1, hatch))))
        ctx.fill()
      }
      ctx.fillStyle = '#0b0e14'
      circle(ctx, r * 0.8, 0, 1.8)
      ctx.fill()
      break
    }
    case 'sapper': {
      // A stooped miner, the next charge sparking on its back as it nears
      // the throw.
      const swing = Math.sin(phase * 2)
      const ready = 1 - (e.jamCooldown ?? 0) / (ENEMIES.sapper.jam?.everyTicks ?? 120)
      ctx.rotate(heading)
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.beginPath()
      for (const side of [-1, 1]) {
        ctx.moveTo(-r * 0.1, side * r * 0.4)
        ctx.lineTo(side * swing * r * 0.45, side * r * 1.0)
      }
      ctx.stroke()
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * 0.95, r * 0.75)
      ctx.fill()
      ctx.fillStyle = '#5b4526' // hard hat brim and lamp
      circle(ctx, r * 0.45, 0, r * 0.5)
      ctx.fill()
      ctx.fillStyle = '#fff6cf'
      circle(ctx, r * 0.85, 0, r * 0.18)
      ctx.fill()
      ctx.fillStyle = '#1b2030' // the charge
      circle(ctx, -r * 0.65, 0, r * 0.55)
      ctx.fill()
      ctx.strokeStyle = '#9fd8ff'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(-r * 0.65, 0, r * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, ready)))
      ctx.stroke()
      ctx.lineWidth = 1
      break
    }
    case 'goldback': {
      // A scarab with a hoard for a shell, scattering light as it bolts.
      glow(ctx, 0, 0, r * 2.4, color, 0.5 + 0.12 * Math.sin(t0 * 0.2))
      for (let i = 0; i < 3; i++) {
        const age = (t0 * 0.02 + i / 3) % 1
        const a = i * 2.4 + Math.floor(t0 * 0.02 + i / 3) * 1.9
        ctx.globalAlpha = 1 - age
        drawStar(ctx, Math.cos(a) * r * (0.8 + age), Math.sin(a) * r * (0.8 + age) - age * 3, 1.8)
      }
      ctx.globalAlpha = 1
      ctx.rotate(heading)
      ctx.strokeStyle = '#7a5a1c'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      for (const side of [-1, 1]) {
        for (const leg of [-0.5, 0, 0.5]) {
          const kick = Math.sin(phase * 3 + leg * 5) * r * 0.25
          ctx.moveTo(leg * r, side * r * 0.5)
          ctx.lineTo(leg * r + kick, side * r * 1.05)
        }
      }
      ctx.stroke()
      ctx.fillStyle = '#6b4c17' // head
      circle(ctx, r * 0.75, 0, r * 0.38)
      ctx.fill()
      ctx.fillStyle = '#a97a22'
      ellipse(ctx, -r * 0.1, 0, r * 0.95, r * 0.78)
      ctx.fill()
      ctx.fillStyle = color
      ellipse(ctx, -r * 0.1, 0, r * 0.82, r * 0.64)
      ctx.fill()
      ctx.fillStyle = '#fff6d0'
      ellipse(ctx, -r * 0.05, -r * 0.28, r * 0.42, r * 0.15)
      ctx.fill()
      ctx.strokeStyle = '#a97a22' // the seam between the wing cases
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(-r * 0.9, 0)
      ctx.lineTo(r * 0.6, 0)
      ctx.stroke()
      break
    }
    case 'herald': {
      // A drummer-general: war banner over the shoulder, curled horn ahead,
      // and the reach of its call breathing on the ground.
      ctx.strokeStyle = color
      for (const beat of [0, 0.5]) {
        const age = (t0 * 0.012 + beat) % 1
        ctx.globalAlpha = 0.35 * (1 - age)
        circle(ctx, 0, 0, r + age * r * 1.6)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      ctx.save()
      ctx.rotate(heading)
      const swing = Math.sin(phase * 1.6)
      ctx.lineWidth = 2.4
      ctx.beginPath()
      for (const side of [-1, 1]) {
        ctx.moveTo(-r * 0.2, side * r * 0.5)
        ctx.lineTo(side * swing * r * 0.4 - r * 0.1, side * r * 1.05)
      }
      ctx.stroke()
      ctx.fillStyle = color
      ellipse(ctx, 0, 0, r * 0.95, r * 0.8)
      ctx.fill()
      ctx.fillStyle = '#7a3014'
      ellipse(ctx, -r * 0.25, 0, r * 0.5, r * 0.62)
      ctx.fill()
      ctx.strokeStyle = '#ffe3b0' // the horn
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(r * 0.75, r * 0.35, r * 0.55, Math.PI * 1.1, Math.PI * 1.95)
      ctx.stroke()
      ctx.restore()
      // The banner stands upright whichever way it marches.
      ctx.strokeStyle = '#d9c6a5'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(-r * 0.3, 0)
      ctx.lineTo(-r * 0.3, -r * 1.7)
      ctx.stroke()
      const wave = Math.sin(t0 * 0.12) * 1.5
      ctx.fillStyle = '#d8452e'
      ctx.beginPath()
      ctx.moveTo(-r * 0.3, -r * 1.7)
      ctx.quadraticCurveTo(r * 0.3, -r * 1.75 + wave, r * 0.85, -r * 1.55)
      ctx.lineTo(r * 0.5, -r * 1.2 + wave * 0.5)
      ctx.lineTo(r * 0.85, -r * 0.85)
      ctx.quadraticCurveTo(r * 0.3, -r * 0.8 - wave, -r * 0.3, -r * 0.9)
      ctx.closePath()
      ctx.fill()
      ctx.lineWidth = 1
      break
    }
    case 'boss_final': {
      // The finale has a broken halo and orbiting armor, distinct from
      // the crowned act guardians. The core opens with the engine window.
      const exposed = e.mechActiveTicks === 0 && e.mechCooldown > 90
      ctx.strokeStyle = exposed ? '#fff6d0' : '#94784d'
      ctx.lineWidth = 3
      for (let shard=0; shard<6; shard++) {
        const angle = shard*Math.PI/3 + phase*0.08
        ctx.beginPath(); ctx.arc(0,0,r*1.15,angle,angle+0.55); ctx.stroke()
        ctx.save(); ctx.rotate(angle)
        ctx.fillStyle = e.mechActiveTicks > 0 ? '#ced5dd' : '#70624f'
        ctx.beginPath(); ctx.moveTo(r*0.65,-4); ctx.lineTo(r*1.0,-7); ctx.lineTo(r*1.2,0); ctx.lineTo(r*0.8,5); ctx.closePath(); ctx.fill()
        ctx.restore()
      }
      ctx.fillStyle = '#171622'; circle(ctx,0,0,r*0.72); ctx.fill()
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke()
      ctx.fillStyle = exposed ? '#fff9de' : '#c38154'
      ctx.beginPath(); ctx.moveTo(0,-r*0.58); ctx.lineTo(r*0.32,0); ctx.lineTo(0,r*0.58); ctx.lineTo(-r*0.32,0); ctx.closePath(); ctx.fill()
      if (exposed) glow(ctx,0,0,r*0.7,'#ffe8a3',0.6)
      break
    }
    default:
      if (e.type.startsWith('boss')) {
        ctx.globalAlpha = e.phased ? 0.3 : 1
        const brood = ENEMIES[e.type].brood
        const hatch = brood ? Math.max(0, Math.min(1, 1 - e.broodCooldown / brood.everyTicks)) : 0
        if (drawBossBody(ctx, e.type, { heading, r, phase, t: t0, color, hatch })) break
      }
      drawWalker(ctx, heading, r, phase, color)
      break
  }
}

/** A still portrait, fitted to a square of `size` and facing right. */
export function drawEnemyPortrait(ctx: CanvasRenderingContext2D, type: EnemyType, size: number): void {
  const r = ENEMY_RADIUS[type] ?? 8
  const reach = type.startsWith('boss') ? r * 1.75 : r * 1.5 + 2
  ctx.save()
  ctx.translate(size / 2, size / 2)
  ctx.scale(size / 2 / reach, size / 2 / reach)
  drawCreature(
    ctx,
    { id: 0, type, phased: false, broodCooldown: 0, mechActiveTicks: 0, mechCooldown: 0 },
    { heading: 0, r, phase: 0.6, t: 8, color: enemyColor(type) },
  )
  ctx.restore()
}


// The dense-scene profile identified walkers as the largest draw pass.
// Share one rotation/sine between legs and body under the caller's saved
// transform, and reuse leg geometry instead of allocating four tuples per foe.
const LEG_POSES = [[0.45,1,1],[0.45,-1,1],[-0.45,1,-1],[-0.45,-1,1]] as const
function drawWalker(ctx:CanvasRenderingContext2D, heading:number, r:number, phase:number, color:string): void {
  ctx.rotate(heading)
  const swing = Math.sin(phase * 2)
  ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath()
  for (const [ox,side,dir] of LEG_POSES) {
    ctx.moveTo(ox*r,side*r*0.4)
    ctx.lineTo(ox*r+dir*swing*r*0.5,side*r*0.95)
  }
  ctx.stroke(); ctx.lineWidth = 1
  ctx.fillStyle = color
  ellipse(ctx,0,0,r*1.2,r*0.75*(1+0.08*swing));ctx.fill()
  ctx.fillStyle = '#0b0e14';circle(ctx,r*0.65,0,1.6);ctx.fill()
}


// The carapace window on the boss body: a hard, bright shell ring. Reads at
// a glance as "hitting this is pointless right now" — and its disappearance
// as the shatter.
export function drawBossMechRing(ctx: CanvasRenderingContext2D, e: Enemy, x: number, y: number, r: number): void {
  if (e.mechActiveTicks <= 0 || ENEMIES[e.type].mech?.kind !== 'carapace') return
  glow(ctx, x, y, r * 2.2, '#ffd7f0', 0.5)
  ctx.strokeStyle = '#ffd7f0'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(x, y, r + 4, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255, 0, 124, 0.7)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(x, y, r + 7, 0, Math.PI * 2)
  ctx.stroke()
}

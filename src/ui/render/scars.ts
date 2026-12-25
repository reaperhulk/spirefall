import type { MapDef } from '../../data/maps'
import type { GameSession } from '../session'
import { settings } from '../settings'
import { DOOM_COLORS } from '../DoomSigil'
import { animTime } from './primitives'
import { CELL_PX } from './theme'

// What a cataclysm leaves behind: a glowing fissure from the edge of the field
// inward, one for each, in its own colour, and a darkness that closes in.

interface Fissure { trunk: [number, number][]; branches: [number, number][][] }

const GROW_MS = 1300
const seen = new WeakMap<GameSession, { count: number; since: number }>()
const cut = new Map<number, Fissure>()

/** Small, fixed and repeatable: the same scar is always the same shape. */
function noise(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453
  return x - Math.floor(x)
}

function fissure(i: number, w: number, h: number): Fissure {
  const known = cut.get(i)
  if (known) return known
  // Alternating top and bottom, spread along the width.
  const top = i % 2 === 0
  let x = w * (0.16 + 0.68 * ((i * 0.38 + 0.2) % 1))
  let y = top ? 0 : h
  const trunk: [number, number][] = [[x, y]]
  const branches: [number, number][][] = []
  const lean = noise(i + 3) - 0.5
  for (let k = 0; k < 8; k++) {
    x += (noise(i * 17 + k) - 0.5 + lean * 0.7) * CELL_PX * 1.3
    y += (top ? 1 : -1) * CELL_PX * (0.35 + 0.4 * noise(i * 31 + k))
    trunk.push([x, y])
    if (k === 2 || k === 5) {
      const side = noise(i * 7 + k) > 0.5 ? 1 : -1
      const down = (top ? 1 : -1) * CELL_PX
      branches.push([[x, y], [x + side * CELL_PX * 0.6, y + down * 0.25], [x + side * CELL_PX * 1.1, y + down * 0.75]])
    }
  }
  const made = { trunk, branches }
  cut.set(i, made)
  return made
}

function trace(ctx: CanvasRenderingContext2D, points: [number, number][], share: number): void {
  const steps = (points.length - 1) * share
  ctx.moveTo(points[0]![0], points[0]![1])
  for (let k = 1; k <= Math.ceil(steps); k++) {
    const part = Math.min(1, steps - (k - 1))
    const [ax, ay] = points[k - 1]!
    const [bx, by] = points[k]!
    ctx.lineTo(ax + (bx - ax) * part, ay + (by - ay) * part)
  }
}

export function drawScars(ctx: CanvasRenderingContext2D, session: GameSession, map: MapDef): void {
  const { cataclysms } = session.state
  let record = seen.get(session)
  const now = performance.now()
  if (!record || record.count !== cataclysms.length) {
    // One more than before is a strike to watch; anything else was restored.
    record = { count: cataclysms.length, since: record && cataclysms.length === record.count + 1 ? now : 0 }
    seen.set(session, record)
  }
  if (cataclysms.length === 0) return
  const w = map.width * CELL_PX
  const h = map.height * CELL_PX
  const t = settings.reducedMotion ? 0 : animTime(session)
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  cataclysms.forEach((id, i) => {
    const { trunk, branches } = fissure(i, w, h)
    const fresh = i === cataclysms.length - 1 && !settings.reducedMotion ? Math.min(1, (now - record.since) / GROW_MS) : 1
    const share = 1 - (1 - fresh) ** 3
    const paths = (): void => {
      ctx.beginPath()
      trace(ctx, trunk, share)
      if (share > 0.75) for (const b of branches) trace(ctx, b, (share - 0.75) * 4)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(6, 5, 10, 0.8)'
    ctx.lineWidth = 8
    paths()
    ctx.strokeStyle = DOOM_COLORS[id]
    ctx.globalAlpha = 0.22 + 0.1 * Math.sin(t * 0.05 + i * 2) + 0.5 * (1 - fresh)
    ctx.lineWidth = 7
    paths()
    ctx.globalAlpha = 0.9
    ctx.lineWidth = 2
    paths()
    ctx.globalAlpha = 1
  })
  ctx.restore()
}

/** The dark at the edges, a little closer with each. */
export function drawDoomEdge(ctx: CanvasRenderingContext2D, session: GameSession, w: number, h: number): void {
  const n = session.state.cataclysms.length
  if (n === 0) return
  const edge = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.62)
  edge.addColorStop(0, 'rgba(24, 6, 26, 0)')
  edge.addColorStop(1, `rgba(24, 6, 26, ${Math.min(0.6, 0.22 + n * 0.09)})`)
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, w, h)
}

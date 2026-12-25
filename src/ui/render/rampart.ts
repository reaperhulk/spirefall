import { ABILITIES } from '../../data/content'
import { cellCenter } from '../../engine/grid'
import type { CellPos } from '../../engine/types'
import type { GameSession } from '../session'
import { px, roundRect } from './primitives'
import { CELL_PX } from './theme'

// The Rampart: two courses of block and a row of teeth, thrown up out of the
// road and cracking as its time runs out.

const S = CELL_PX

function wall(ctx: CanvasRenderingContext2D, x: number, y: number, rise: number): void {
  const lift = S * 0.16 * rise
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)'
  roundRect(ctx, x - S * 0.48, y - S * 0.3, S * 1.02, S * 0.86, 6)
  ctx.fill()
  // The face, then the walk along the top.
  ctx.fillStyle = '#15171f'
  roundRect(ctx, x - S * 0.5, y - S * 0.42 - lift, S, S * 0.88 + lift, 4)
  ctx.fill()
  for (let row = 0; row < 3; row++) {
    const top = y + S * 0.4 - (row + 1) * S * 0.2
    for (let i = -1; i < 3; i++) {
      const left = x - S * 0.46 + (i + (row % 2 ? 0.5 : 0)) * S * 0.34
      const from = Math.max(x - S * 0.46, left)
      const to = Math.min(x + S * 0.46, left + S * 0.31)
      if (to <= from) continue
      ctx.fillStyle = (row + i) % 2 ? '#6d7484' : '#7c8496'
      ctx.fillRect(from, top, to - from, S * 0.17)
      ctx.fillStyle = '#a4adbf'
      ctx.fillRect(from, top, to - from, 1.2)
    }
  }
  ctx.fillStyle = '#8f98ab'
  roundRect(ctx, x - S * 0.46, y - S * 0.38 - lift, S * 0.92, S * 0.18 + lift, 2)
  ctx.fill()
  for (const [dx, dy] of [[-0.46, -0.44], [-0.13, -0.44], [0.2, -0.44]] as const) {
    ctx.fillStyle = '#15171f'
    ctx.fillRect(x + dx * S - 1, y + dy * S - lift - 4, S * 0.26 + 2, 9)
    ctx.fillStyle = '#b9c2d4'
    ctx.fillRect(x + dx * S, y + dy * S - lift - 3, S * 0.26, 7)
  }
}

export function drawRampart(ctx: CanvasRenderingContext2D, session: GameSession): void {
  const { rampart } = session.state
  if (!rampart) return
  const at = cellCenter(rampart.cell)
  const x = px(at.x)
  const y = px(at.y)
  const lasts = ABILITIES.rampart.durationTicks!
  const rise = Math.min(1, (lasts - rampart.ticks + 1) / 6, rampart.ticks / 8)
  ctx.save()
  ctx.globalAlpha = Math.min(1, rise * 2)
  wall(ctx, x, y, rise)
  // Cracks run up it over the last two seconds.
  const worn = 1 - Math.min(1, rampart.ticks / 60)
  if (worn > 0) {
    ctx.strokeStyle = '#15171f'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    for (const [from, lean] of [[-0.24, 0.1], [0.1, -0.12], [0.32, 0.05]] as const) {
      ctx.moveTo(x + from * S, y + S * 0.42)
      ctx.lineTo(x + (from + lean) * S, y + S * (0.42 - 0.3 * worn))
      ctx.lineTo(x + (from + lean * 0.2) * S, y + S * (0.42 - 0.72 * worn))
    }
    ctx.stroke()
  }
  // What is left of its time.
  ctx.fillStyle = 'rgba(10, 12, 18, 0.7)'
  ctx.fillRect(x - S * 0.4, y + S * 0.5, S * 0.8, 4)
  ctx.fillStyle = '#c9d3e8'
  ctx.fillRect(x - S * 0.4 + 0.5, y + S * 0.5 + 0.5, (S * 0.8 - 1) * (rampart.ticks / lasts), 3)
  ctx.restore()
}

/** Where it would go up, before the click. */
export function drawRampartGhost(ctx: CanvasRenderingContext2D, cell: CellPos, ok: boolean): void {
  const at = cellCenter(cell)
  ctx.save()
  ctx.globalAlpha = ok ? 0.6 : 0.25
  wall(ctx, px(at.x), px(at.y), 1)
  ctx.globalAlpha = 0.9
  ctx.strokeStyle = ok ? '#dfe7f5' : '#ff5f3c'
  ctx.lineWidth = 2
  ctx.strokeRect(cell.cx * S + 1, cell.cy * S + 1, S - 2, S - 2)
  ctx.restore()
}

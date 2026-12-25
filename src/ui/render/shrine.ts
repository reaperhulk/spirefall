// The shrine on the road: a standing stone with its gift burning over it. The
// ring shows only while it matters, the two pips say whether its guard is
// posted, and an accepted defence fills the ring as the guard's clock runs.

import { cellCenter } from '../../engine/grid'
import { SHRINE_GUARDS, SHRINE_RING, shrineGuards } from '../../engine/shrine'
import type { RunState, ShrineGift } from '../../engine/types'
import { MAP_HEIGHT } from '../../data/maps'
import { circle, ellipse, glow, px } from './primitives'
import { CELL_PX } from './theme'

export const SHRINE_COLORS: Record<ShrineGift, string> = { coffer: '#ffcf5c', hearth: '#ff8f6b', oath: '#b79cff' }

function flame(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, t: number): void {
  const lick = Math.sin(t / 130) * 1.6
  glow(ctx, x, y, 22, color, 0.5 + Math.sin(t / 210) * 0.08)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x + lick, y - 9)
  ctx.quadraticCurveTo(x + 7, y - 1, x + 3.6, y + 4)
  ctx.quadraticCurveTo(x, y + 7, x - 3.6, y + 4)
  ctx.quadraticCurveTo(x - 6, y - 1, x + lick, y - 9)
  ctx.fill()
  ctx.fillStyle = '#fffbe8'
  ellipse(ctx, x, y + 2, 1.9, 3.2)
  ctx.fill()
}

export function drawShrine(ctx: CanvasRenderingContext2D, state: RunState, t: number): void {
  const shrine = state.shrine
  if (!shrine) return
  const at = cellCenter(shrine.cell)
  const x = px(at.x)
  const y = px(at.y)
  const color = SHRINE_COLORS[shrine.gift ?? 'coffer']
  const lost = shrine.status === 'lost'
  const active = shrine.status === 'active'
  const open = active || shrine.status === 'offered'
  ctx.save()
  if (open) {
    const r = px(SHRINE_RING)
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.globalAlpha = active ? 0.1 : 0.05
    circle(ctx, x, y, r)
    ctx.fill()
    ctx.globalAlpha = active ? 0.5 : 0.4
    ctx.lineWidth = 1.6
    ctx.setLineDash([5, 6])
    ctx.lineDashOffset = -t / 90
    ctx.stroke()
    ctx.setLineDash([])
    if (active) {
      ctx.globalAlpha = 1
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, (shrine.guardTicks ?? 0) / 90))
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    const below = y + r + 11 < MAP_HEIGHT * CELL_PX
    const posted = Math.min(SHRINE_GUARDS, shrineGuards(state).length)
    for (let i = 0; i < SHRINE_GUARDS; i++) {
      circle(ctx, x - 5 + i * 10, below ? y + r + 7 : y - r - 7, 3)
      ctx.fillStyle = i < posted ? color : '#0c1218'
      ctx.fill()
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
  }
  // Plinth and stone; a lost shrine stands broken and cold.
  ctx.fillStyle = '#00000066'
  ellipse(ctx, x, y + 11, 14, 4.5)
  ctx.fill()
  ctx.fillStyle = '#3a4150'
  ellipse(ctx, x, y + 9, 12, 4)
  ctx.fill()
  ctx.fillStyle = lost ? '#4b4f58' : '#76809a'
  ctx.beginPath()
  ctx.moveTo(x - 7, y + 9)
  ctx.lineTo(x - 5.5, lost ? y + 1 : y - 7)
  ctx.lineTo(x, lost ? y + 4 : y - 10)
  ctx.lineTo(x + 5.5, lost ? y - 1 : y - 7)
  ctx.lineTo(x + 7, y + 9)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#0c121866'
  ctx.fillRect(x + 1.5, lost ? y + 4 : y - 7, 5, lost ? 5 : 16)
  if (!lost) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(x, y - 5)
    ctx.lineTo(x + 3, y)
    ctx.lineTo(x, y + 5)
    ctx.lineTo(x - 3, y)
    ctx.fill()
    flame(ctx, x, y - 19, color, t)
  }
  ctx.restore()
}

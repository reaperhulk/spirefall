// The peddler's cart, drawn up beside the road between waves: a barrel roof of
// patched cloth, a swinging lantern, and a mule that has seen worse.

import { sameCell } from '../../engine/grid'
import type { RunState } from '../../engine/types'
import { circle, ellipse, glow } from './primitives'
import { CELL_PX } from './theme'

const LANTERN = '#ffcf5c'

function wheel(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.strokeStyle = '#3b2a1c'
  ctx.lineWidth = 2.2
  circle(ctx, x, y, 5)
  ctx.stroke()
  ctx.strokeStyle = '#b98a54'
  ctx.lineWidth = 1
  circle(ctx, x, y, 5)
  ctx.stroke()
  ctx.beginPath()
  for (let a = 0; a < 3; a++) {
    const dx = Math.cos((a * Math.PI) / 3) * 5
    const dy = Math.sin((a * Math.PI) / 3) * 5
    ctx.moveTo(x - dx, y - dy)
    ctx.lineTo(x + dx, y + dy)
  }
  ctx.stroke()
}

export function drawPeddler(ctx: CanvasRenderingContext2D, state: RunState, t: number): void {
  const cart = state.peddler
  // Built over, the cart has simply moved along; its wares are still for sale.
  if (!cart || state.towers.some((tower) => sameCell(tower.cell, cart.cell))) return
  const x = cart.cell.cx * CELL_PX + CELL_PX / 2 + 3
  const y = cart.cell.cy * CELL_PX + CELL_PX / 2
  const sway = Math.sin(t / 520)
  const left = cart.wares.some((w) => !w.sold)
  ctx.save()
  ctx.fillStyle = '#00000070'
  ellipse(ctx, x - 3, y + 14, 23, 5)
  ctx.fill()
  // The mule: ears back, tail going.
  ctx.fillStyle = '#8b7d72'
  ellipse(ctx, x - 18, y + 6, 6.5, 4.4)
  ctx.fill()
  ctx.fillRect(x - 23, y + 8, 2, 7)
  ctx.fillRect(x - 15, y + 8, 2, 7)
  ellipse(ctx, x - 25, y + 1 + sway * 0.7, 4.2, 2.8, 0.5)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x - 24, y + 1)
  ctx.lineTo(x - 21, y - 5 + sway * 0.5)
  ctx.lineTo(x - 20.5, y + 2)
  ctx.fill()
  ctx.fillStyle = '#1d1613'
  circle(ctx, x - 26, y + 0.6 + sway * 0.7, 0.8)
  ctx.fill()
  // Bed, wheels, and the patched barrel roof.
  ctx.fillStyle = '#6d4a2c'
  ctx.fillRect(x - 12, y + 3, 26, 7)
  ctx.fillStyle = '#8f6540'
  ctx.fillRect(x - 12, y + 3, 26, 2)
  ctx.beginPath()
  ctx.moveTo(x - 12, y + 4)
  ctx.lineTo(x - 12, y - 8)
  ctx.quadraticCurveTo(x + 1, y - 23, x + 14, y - 8)
  ctx.lineTo(x + 14, y + 4)
  ctx.closePath()
  ctx.fillStyle = '#b8433f'
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = '#e8c989'
  for (let i = 0; i < 3; i++) ctx.fillRect(x - 8.5 + i * 9, y - 24, 4.2, 30)
  ctx.fillStyle = '#4f7d8a'
  ctx.fillRect(x + 5, y - 9, 6, 6)
  ctx.fillStyle = '#00000030'
  ctx.fillRect(x - 12, y + 0.5, 26, 4)
  ctx.restore()
  ctx.strokeStyle = '#2b1a14'
  ctx.lineWidth = 1.2
  ctx.stroke()
  // The hatch, open while there is anything to sell.
  ctx.fillStyle = left ? '#ffdf94' : '#3a2820'
  ctx.fillRect(x - 6, y - 5, 9, 7)
  ctx.strokeRect(x - 6, y - 5, 9, 7)
  if (left) {
    ctx.fillStyle = '#7a4fb5'
    ctx.fillRect(x - 4.6, y - 1.6, 2, 3.4)
    ctx.fillStyle = '#3f9d8b'
    ctx.fillRect(x - 1.6, y - 2.8, 1.8, 4.6)
  }
  wheel(ctx, x - 6, y + 11)
  wheel(ctx, x + 9, y + 11)
  const lx = x + 17 + sway * 1.6
  ctx.strokeStyle = '#3b2a1c'
  ctx.beginPath()
  ctx.moveTo(x + 14, y - 9)
  ctx.lineTo(x + 17, y - 10)
  ctx.lineTo(lx, y - 5)
  ctx.stroke()
  if (left) glow(ctx, lx, y - 2.5, 20, LANTERN, 0.55 + 0.08 * Math.sin(t / 170))
  ctx.fillStyle = left ? '#fff3c9' : '#6d6455'
  ctx.fillRect(lx - 1.8, y - 5, 3.6, 5)
  ctx.restore()
}

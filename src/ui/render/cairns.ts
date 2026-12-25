// The Barrows' cairns: three leaning stones over a hollow, with a light for
// each foe gathered. A full one flares and throws a ring of grave-fire.

import { CAIRN_REACH, CAIRN_SOULS } from '../../data/biomes'
import type { MapDef } from '../../data/maps'
import type { RunState } from '../../engine/types'
import { circle, ellipse, glow, px } from './primitives'
import { CELL_PX } from './theme'

export const GRAVE_LIGHT = '#9ff5cf'

function stone(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lean: number): void {
  for (const [face, inset] of [['#5f6771', 0], ['#a3adb5', 0.45]] as const) {
    ctx.fillStyle = face
    ctx.beginPath()
    ctx.moveTo(x - w, y)
    ctx.lineTo(x - w * 0.8 + lean, y - h * 0.8)
    ctx.lineTo(x + lean, y - h)
    ctx.lineTo(x + (w * 0.8 + lean) * (1 - inset), y - h * 0.8)
    ctx.lineTo(x + w * (1 - inset * 1.4), y)
    ctx.closePath()
    ctx.fill()
  }
}

export function drawCairns(ctx: CanvasRenderingContext2D, state: RunState, map: MapDef, t: number, showReach: boolean): void {
  if (!map.cairns) return
  ctx.save()
  map.cairns.forEach((cell, i) => {
    const x = (cell % map.width) * CELL_PX + CELL_PX / 2
    const y = Math.floor(cell / map.width) * CELL_PX + CELL_PX / 2
    const souls = state.cairns?.[i] ?? 0
    const fill = souls / CAIRN_SOULS
    ctx.strokeStyle = GRAVE_LIGHT
    ctx.lineWidth = 1.3
    ctx.globalAlpha = showReach ? 0.6 : 0.24
    ctx.setLineDash([3, 7])
    circle(ctx, x, y, px(CAIRN_REACH))
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    ctx.fillStyle = '#00000070'
    ellipse(ctx, x, y + 11, 16, 5)
    ctx.fill()
    glow(ctx, x, y + 4, 24 + fill * 12, GRAVE_LIGHT, 0.4 + fill * (0.5 + 0.1 * Math.sin(t / 160)))
    stone(ctx, x - 10, y + 13, 6.5, 24, -2)
    stone(ctx, x + 11, y + 12, 6, 20, 2.5)
    stone(ctx, x, y + 15, 8, 35, 0)
    // The spiral cut in the tallest one, bright by how much it has gathered.
    ctx.strokeStyle = GRAVE_LIGHT
    ctx.globalAlpha = 0.3 + fill * 0.7
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let a = 0; a < 9; a += 0.4) ctx.lineTo(x + Math.cos(a) * a * 0.42, y - 2 + Math.sin(a) * a * 0.42)
    ctx.stroke()
    for (let k = 0; k < CAIRN_SOULS; k++) {
      const a = (k / CAIRN_SOULS) * Math.PI * 2 + t / 2600
      const lit = k < souls
      ctx.globalAlpha = lit ? 1 : 0.4
      ctx.fillStyle = lit ? '#e2fff2' : GRAVE_LIGHT
      circle(ctx, x + Math.cos(a) * 22, y - 2 + Math.sin(a) * 17, lit ? 2.5 : 1.3)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  })
  ctx.restore()
}

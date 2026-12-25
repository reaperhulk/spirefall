// The horde's bodies, seen from above and facing right, in units of the
// creature's own radius. Each is drawn once per pose into a small sprite and
// stamped from then on: a wave of ninety costs ninety blits, whatever the
// drawing costs.

import type { EnemyType } from '../../engine/types'
import { ellipse } from './primitives'

type G = CanvasRenderingContext2D

const INK = '#12101a'

/** One hex colour pushed toward another. */
export function mix(a: string, b: string, amount: number): string {
  const at = (hex: string, i: number): number => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return `rgb(${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * amount)).join(', ')})`
}

function oval(g: G, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  g.fillStyle = fill
  ellipse(g, x, y, rx, ry, rot)
  g.fill()
}

/** An oval with a dark rim, the horde's common outline. */
function shell(g: G, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  oval(g, x, y, rx + 0.11, ry + 0.11, INK, rot)
  oval(g, x, y, rx, ry, fill, rot)
}

function shape(g: G, points: readonly number[], fill: string, rim = 0.2): void {
  g.beginPath()
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!)
  g.closePath()
  if (rim > 0) {
    g.strokeStyle = INK
    g.lineWidth = rim
    g.stroke()
  }
  g.fillStyle = fill
  g.fill()
}

function legs(g: G, cycle: number, color: string, feet: readonly (readonly [x: number, reach: number])[], width: number, stride = 0.3): void {
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  feet.forEach(([x, reach], i) => {
    for (const side of [-1, 1]) {
      const kick = Math.sin(cycle + i * 2.2 + (side > 0 ? Math.PI : 0)) * stride
      g.moveTo(x, side * 0.35)
      g.lineTo(x + kick * 0.5 + 0.06, side * (0.35 + reach) * 0.72)
      g.lineTo(x + kick, side * reach)
    }
  })
  g.stroke()
}

function eyes(g: G, x: number, y: number, r: number, color = '#fff6d8'): void {
  for (const side of [-1, 1]) oval(g, x, side * y, r, r, color)
}

interface Tones { base: string; dark: string; deep: string; light: string }
type Body = (g: G, cycle: number, c: Tones) => void

const BODIES: Partial<Record<EnemyType, Body>> = {
  // A bristling little boar, all shoulder and hurry.
  runner(g, cycle, c) {
    legs(g, cycle, c.deep, [[0.5, 0.98], [-0.5, 0.98]], 0.2, 0.36)
    shell(g, -0.12, 0, 1.0, 0.68, c.base)
    oval(g, -0.55, 0, 0.5, 0.52, c.dark)
    shape(g, [0.62, -0.34, 0.34, -0.74, 0.86, -0.5], c.dark, 0.1)
    shape(g, [0.62, 0.34, 0.34, 0.74, 0.86, 0.5], c.dark, 0.1)
    shell(g, 0.72, 0, 0.42, 0.42, c.base)
    oval(g, 1.06, 0, 0.17, 0.24, c.light)
    shape(g, [0.45, -0.1, -0.9, -0.14, -1.22, 0, -0.9, 0.14, 0.45, 0.1], c.deep, 0)
    oval(g, 0.05, -0.33, 0.42, 0.1, c.light)
    eyes(g, 0.84, 0.24, 0.1)
  },
  // A mite. Alone it is nothing.
  swarmling(g, cycle, c) {
    legs(g, cycle, c.deep, [[0.45, 1.05], [0, 1.15], [-0.45, 1.05]], 0.17, 0.34)
    shell(g, -0.28, 0, 0.78, 0.62, c.base)
    oval(g, -0.4, 0, 0.42, 0.3, c.light)
    shell(g, 0.62, 0, 0.4, 0.4, c.dark)
    eyes(g, 0.78, 0.2, 0.13)
  },
  // A chip of the Amalgam, still trying to walk.
  splitling(g, cycle, c) {
    legs(g, cycle, c.deep, [[0.3, 0.98], [-0.3, 0.98]], 0.18, 0.34)
    shape(g, [1.15, 0, 0.35, -0.72, -0.6, -0.6, -1.05, 0.1, -0.4, 0.7, 0.5, 0.6], c.base)
    shape(g, [1.15, 0, 0.35, -0.72, 0, 0], c.light, 0)
    shape(g, [-1.05, 0.1, -0.4, 0.7, 0, 0], c.dark, 0)
  },
  // Plate over plate, and two fists the size of its head.
  brute(g, cycle, c) {
    const swing = Math.sin(cycle) * 0.22
    for (const side of [-1, 1]) {
      shell(g, 0.62 + side * swing, side * 0.92, 0.34, 0.3, c.dark)
      oval(g, 0.72 + side * swing, side * 0.92, 0.16, 0.2, c.light)
    }
    shell(g, -0.2, 0, 0.82, 0.92, c.deep)
    for (const side of [-1, 1]) {
      shell(g, -0.05, side * 0.6, 0.56, 0.42, c.base)
      oval(g, 0.02, side * 0.72, 0.36, 0.14, c.light)
    }
    shape(g, [-0.95, -0.34, -0.3, -0.42, 0.15, 0, -0.3, 0.42, -0.95, 0.34], c.dark, 0.1)
    for (const y of [-0.2, 0.2]) oval(g, -0.62, y, 0.08, 0.08, c.light)
    shell(g, 0.42, 0, 0.42, 0.4, '#3a3f4c')
    oval(g, 0.3, 0, 0.24, 0.28, '#596172')
    g.fillStyle = '#ffb45c'
    g.fillRect(0.66, -0.22, 0.1, 0.44)
  },
  // All shield. What is behind it hardly matters.
  shieldbearer(g, cycle, c) {
    const sway = Math.sin(cycle) * 0.06
    legs(g, cycle, '#2a3046', [[0.05, 0.85], [-0.4, 0.82]], 0.2, 0.26)
    shell(g, -0.25, 0, 0.66, 0.7, '#4b5578')
    g.strokeStyle = '#c9b18a'
    g.lineWidth = 0.12
    g.beginPath()
    g.moveTo(-0.9, 0.78)
    g.lineTo(1.35, 0.78 + sway)
    g.stroke()
    shape(g, [1.3, 0.62 + sway, 1.68, 0.78 + sway, 1.3, 0.94 + sway], '#e8edf5', 0.1)
    shell(g, -0.12, 0, 0.42, 0.42, c.dark)
    oval(g, -0.2, -0.1, 0.18, 0.14, c.light)
    g.save()
    g.translate(sway, 0)
    g.beginPath()
    g.moveTo(0.5, -1.12)
    g.quadraticCurveTo(1.32, 0, 0.5, 1.12)
    g.quadraticCurveTo(0.86, 0, 0.5, -1.12)
    g.closePath()
    g.strokeStyle = INK
    g.lineWidth = 0.3
    g.stroke()
    g.fillStyle = c.base
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 0.09
    g.stroke()
    oval(g, 0.84, 0, 0.13, 0.2, '#ffe0a0')
    g.restore()
  },
  // Leather wings and spite.
  flier(g, cycle, c) {
    const beat = 0.8 + 0.34 * Math.sin(cycle)
    for (const side of [-1, 1]) {
      shape(g, [0.42, side * 0.14, 0.5, side * 0.95 * beat, 0.05, side * 1.6 * beat, -0.12, side * 1.12 * beat, -0.5, side * 1.28 * beat, -0.5, side * 0.72 * beat, -0.9, side * 0.62 * beat, -0.5, side * 0.12], c.dark, 0.14)
      g.strokeStyle = c.light
      g.lineWidth = 0.07
      g.beginPath()
      g.moveTo(0.36, side * 0.2)
      g.lineTo(0.05, side * 1.5 * beat)
      g.moveTo(0.2, side * 0.2)
      g.lineTo(-0.48, side * 1.18 * beat)
      g.stroke()
    }
    shape(g, [-0.5, -0.1, -1.35, 0, -0.5, 0.1], c.dark, 0.1)
    shell(g, -0.05, 0, 0.66, 0.32, c.base)
    shape(g, [0.6, -0.2, 0.36, -0.52, 0.86, -0.28], c.dark, 0.08)
    shape(g, [0.6, 0.2, 0.36, 0.52, 0.86, 0.28], c.dark, 0.08)
    shell(g, 0.68, 0, 0.32, 0.3, c.base)
    eyes(g, 0.8, 0.15, 0.09, '#ffe27a')
  },
  // A hooded mender, staff alight.
  healer(g, cycle, c) {
    const hem = Math.sin(cycle) * 0.1
    shape(g, [0.5, -0.5, -0.4, -0.86, -1.12, -0.66 + hem, -0.92, -0.24, -1.24, hem, -0.92, 0.3, -1.12, 0.66 + hem, -0.4, 0.86, 0.5, 0.5], c.dark)
    shape(g, [0.3, -0.34, -0.7, -0.4, -0.98, 0, -0.7, 0.4, 0.3, 0.34], c.base, 0)
    g.fillStyle = '#f7ffe9'
    g.fillRect(-0.72, -0.09, 0.56, 0.18)
    g.fillRect(-0.53, -0.28, 0.18, 0.56)
    g.strokeStyle = '#7b5a36'
    g.lineWidth = 0.13
    g.beginPath()
    g.moveTo(-0.3, 0.78)
    g.lineTo(1.1, 0.66)
    g.stroke()
    oval(g, 1.18, 0.65, 0.27, 0.27, c.base)
    oval(g, 1.18, 0.65, 0.14, 0.14, '#ffffff')
    shell(g, 0.36, 0, 0.44, 0.44, c.dark)
    oval(g, 0.5, 0, 0.27, 0.3, INK)
    eyes(g, 0.58, 0.13, 0.07, '#eaffc4')
  },
  // Too many things in one skin.
  splitter(g, cycle, c) {
    const give = Math.sin(cycle) * 0.08
    const jiggle = Math.sin(cycle * 2) * 0.12
    shell(g, -0.45, 0.42 - give, 0.55, 0.5, c.dark)
    shell(g, -0.5, -0.4 + give, 0.52, 0.48, c.dark)
    shell(g, 0.12, 0, 0.92 + give, 0.8 - give, c.base)
    oval(g, -0.5, 0.36, 0.42, 0.36, c.base)
    oval(g, -0.5, -0.34, 0.4, 0.34, c.base)
    for (const [x, y, turn] of [[-0.32, jiggle, 0.4], [0.42, -jiggle, 2]] as const) {
      g.save()
      g.translate(x, y)
      g.rotate(turn + jiggle)
      shape(g, [0.42, 0, 0.1, -0.3, -0.34, -0.18, -0.28, 0.22, 0.12, 0.28], c.deep, 0)
      shape(g, [0.42, 0, 0.1, -0.3, 0, 0], '#ffe9cf', 0)
      g.restore()
    }
    oval(g, 0.32, -0.48, 0.34, 0.1, c.light, 0.3)
    oval(g, 0.72, -0.18, 0.09, 0.09, INK)
    oval(g, 0.84, 0.14, 0.12, 0.12, INK)
    oval(g, 0.6, 0.34, 0.07, 0.07, INK)
  },
  // An empty cloak that remembers walking.
  wraith(g, cycle, c) {
    const w = Math.sin(cycle) * 0.16
    shape(g, [0.75, 0, 0.35, -0.68, -0.5, -0.78, -1.5, -0.62 + w, -1.0, -0.3, -1.95, w, -1.0, 0.32, -1.5, 0.62 + w, -0.5, 0.78, 0.35, 0.68], c.dark, 0.14)
    shape(g, [0.7, 0, 0.25, -0.5, -0.6, -0.5, -1.25, w, -0.6, 0.5, 0.25, 0.5], c.base, 0)
    shape(g, [0.2, -0.36, -0.7, -0.26, -0.3, -0.12], c.light, 0)
    oval(g, 0.34, 0, 0.42, 0.44, INK)
    eyes(g, 0.52, 0.18, 0.11, '#d8f4ff')
  },
  // The brood rides on her back until it does not.
  carrier(g, cycle, c) {
    legs(g, cycle, c.deep, [[0.62, 1.12], [0.22, 1.24], [-0.2, 1.24], [-0.6, 1.1]], 0.13, 0.16)
    shell(g, -0.32, 0, 0.9, 0.82, c.dark)
    oval(g, -0.36, 0, 0.76, 0.68, c.base)
    shape(g, [0.3, -0.1, -1.06, -0.12, -1.18, 0, -1.06, 0.12, 0.3, 0.1], c.deep, 0)
    shell(g, 0.66, 0, 0.4, 0.42, c.base)
    shape(g, [0.92, -0.26, 1.34, -0.2, 1.0, -0.04], c.light, 0.08)
    shape(g, [0.92, 0.26, 1.34, 0.2, 1.0, 0.04], c.light, 0.08)
    eyes(g, 0.78, 0.13, 0.08)
    eyes(g, 0.66, 0.28, 0.06)
  },
  // A stooped miner under a hard hat, with somebody else's bad day on its back.
  sapper(g, cycle, c) {
    legs(g, cycle, '#4d3a20', [[0.1, 0.92], [-0.3, 0.88]], 0.22, 0.34)
    shell(g, -0.05, 0, 0.74, 0.66, c.base)
    shape(g, [0.2, -0.62, -0.42, -0.56, -0.42, 0.56, 0.2, 0.62], '#6b4f2b', 0)
    g.strokeStyle = '#a7793f'
    g.lineWidth = 0.13
    g.beginPath()
    g.moveTo(-0.2, 0.86)
    g.lineTo(0.95, 0.72)
    g.stroke()
    shape(g, [0.86, 0.34, 1.1, 0.7, 0.98, 1.1, 0.88, 0.72], '#cfd6e2', 0.08)
    shell(g, 0.44, 0, 0.46, 0.48, '#e2a62f')
    oval(g, 0.34, 0, 0.24, 0.28, '#ffd56e')
    oval(g, 0.82, 0, 0.16, 0.16, '#fffbe2')
    shell(g, -0.6, 0, 0.44, 0.44, '#232a3e')
    oval(g, -0.66, -0.12, 0.16, 0.1, '#55607f')
  },
  // The call goes ahead of it. Its banner is drawn upright, on the field.
  herald(g, cycle, c) {
    legs(g, cycle, '#5a2412', [[0.2, 0.96], [-0.25, 0.94]], 0.22, 0.32)
    const cape = Math.sin(cycle) * 0.08
    shape(g, [0.2, -0.7, -0.7, -0.74, -1.22, -0.4 + cape, -1.05, 0, -1.22, 0.4 + cape, -0.7, 0.74, 0.2, 0.7], '#8d2c1c')
    shape(g, [0.05, -0.42, -0.72, -0.4, -0.9, 0, -0.72, 0.4, 0.05, 0.42], '#b8412a', 0)
    for (const side of [-1, 1]) shell(g, 0.08, side * 0.58, 0.32, 0.26, '#d9b36a')
    shell(g, 0.28, 0, 0.44, 0.42, c.base)
    shape(g, [0.3, -0.12, -0.24, -0.1, -0.24, 0.1, 0.3, 0.12], '#ffe0a0', 0)
    eyes(g, 0.52, 0.17, 0.08)
    g.strokeStyle = INK
    g.lineWidth = 0.38
    g.beginPath()
    g.arc(0.86, 0.42, 0.42, Math.PI * 1.05, Math.PI * 1.9)
    g.stroke()
    g.strokeStyle = '#ffe3b0'
    g.lineWidth = 0.24
    g.stroke()
    oval(g, 1.27, 0.3, 0.16, 0.24, '#ffd27a')
  },
  // Verdant: a bank of briar with a snout. (Rolled up it is drawn elsewhere.)
  thornhog(g, cycle, c) {
    legs(g, cycle, '#4b3a22', [[0.45, 0.96], [-0.4, 0.98]], 0.24, 0.3)
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.32 + (i * 1.36) / 10)
      const jog = Math.sin(cycle + i) * 0.03
      shape(g, [Math.cos(a - 0.16) * 0.72 - 0.1, Math.sin(a - 0.16) * 0.64, Math.cos(a) * (1.2 + jog) - 0.1, Math.sin(a) * (1.08 + jog), Math.cos(a + 0.16) * 0.72 - 0.1, Math.sin(a + 0.16) * 0.64], c.light, 0.1)
    }
    shell(g, -0.12, 0, 0.84, 0.74, c.base)
    for (const [x, y] of [[-0.6, -0.2], [-0.6, 0.24], [-0.25, -0.44], [-0.22, 0.02], [-0.25, 0.46], [0.16, -0.24], [0.16, 0.28]] as const) {
      shape(g, [x + 0.16, y - 0.12, x - 0.26, y, x + 0.16, y + 0.12], c.dark, 0)
      shape(g, [x + 0.12, y - 0.08, x - 0.24, y, x + 0.12, y], c.light, 0)
    }
    shell(g, 0.72, 0, 0.4, 0.36, '#c9a071')
    oval(g, 1.08, 0, 0.13, 0.15, '#3a2620')
    eyes(g, 0.78, 0.2, 0.08, '#1b1216')
  },
  // Frostfen: long legs for deep water, and a back that never thawed.
  rimestrider(g, cycle, c) {
    legs(g, cycle, '#8fb7d6', [[0.6, 1.4], [0.05, 1.5], [-0.55, 1.4]], 0.15, 0.4)
    shell(g, -0.2, 0, 0.92, 0.44, c.dark)
    shape(g, [0.2, 0, -0.1, -0.5, -0.5, 0], c.light, 0.1)
    shape(g, [0.2, 0, -0.1, 0.5, -0.5, 0], c.base, 0.1)
    shape(g, [-0.35, 0, -0.62, -0.42, -1.2, 0], '#ffffff', 0.1)
    shape(g, [-0.35, 0, -0.62, 0.42, -1.2, 0], c.light, 0.1)
    shell(g, 0.68, 0, 0.34, 0.3, c.base)
    shape(g, [0.86, -0.1, 1.4, 0, 0.86, 0.1], '#e9f6ff', 0.1)
    eyes(g, 0.78, 0.19, 0.08, '#12304a')
  },
  // Ember Waste: cooled crust, with the fire still working underneath.
  slagback(g, cycle, c) {
    const heat = 0.5 + 0.5 * Math.sin(cycle)
    legs(g, cycle, '#2b1c1c', [[0.5, 0.98], [-0.1, 1.02], [-0.6, 0.94]], 0.28, 0.24)
    shell(g, -0.12, 0, 1.0, 0.8, mix('#ff6a1f', '#ffd36b', heat))
    shape(g, [0.75, -0.1, 0.3, -0.62, -0.1, -0.58, 0.08, -0.08], '#3b2a2a', 0.05)
    shape(g, [0.75, 0.1, 0.3, 0.62, -0.1, 0.58, 0.08, 0.08], '#4a3432', 0.05)
    shape(g, [-0.05, -0.1, -0.24, -0.6, -0.72, -0.5, -0.5, -0.08], '#4a3432', 0.05)
    shape(g, [-0.05, 0.1, -0.24, 0.6, -0.72, 0.5, -0.5, 0.08], '#3b2a2a', 0.05)
    shape(g, [-0.66, 0, -0.84, -0.38, -1.04, 0, -0.84, 0.38], '#2f2224', 0.05)
    shell(g, 0.84, 0, 0.34, 0.36, c.dark)
    eyes(g, 0.94, 0.18, 0.1, '#ffe28a')
  },
  // The Highlands: all of it is behind the horns.
  cliff_ram(g, cycle, c) {
    legs(g, cycle, '#3d2f26', [[0.4, 0.86], [-0.62, 0.86]], 0.22, 0.44)
    shell(g, -0.3, 0, 0.92, 0.66, '#d9ccb4')
    for (const [x, y] of [[-0.85, 0], [-0.6, -0.34], [-0.6, 0.34], [-0.3, 0], [-0.1, -0.36], [-0.1, 0.36]] as const) oval(g, x, y, 0.26, 0.22, '#efe6d2')
    shell(g, 0.62, 0, 0.42, 0.32, c.dark)
    for (const side of [-1, 1]) {
      for (const [w, col] of [[0.42, INK], [0.27, c.light]] as const) {
        g.strokeStyle = col
        g.lineWidth = w
        g.beginPath()
        g.arc(0.52, side * 0.56, 0.36, side > 0 ? -1.5 : 1.5, side > 0 ? 2.5 : -2.5, side < 0)
        g.stroke()
      }
    }
    oval(g, 0.98, 0, 0.1, 0.18, '#2c211c')
    eyes(g, 0.78, 0.2, 0.07)
  },
  // The Riftlands: a hole in the light with something walking in it.
  riftshade(g, cycle, c) {
    const sway = Math.sin(cycle) * 0.12
    shape(g, [0.6, -0.6, -0.4, -0.74, -1.3, -0.5 + sway, -0.86, -0.18, -1.55, sway * 1.4, -0.86, 0.2, -1.3, 0.5 + sway, -0.4, 0.74, 0.6, 0.6], c.deep, 0.14)
    shape(g, [0.5, -0.4, -0.4, -0.46, -0.9, sway, -0.4, 0.46, 0.5, 0.4], c.dark, 0)
    shell(g, 0.42, 0, 0.56, 0.54, c.base)
    oval(g, 0.58, 0, 0.36, 0.36, '#0d0a18')
    eyes(g, 0.7, 0.15, 0.1, '#e6d4ff')
  },
  // The Barrows: what is left of somebody, in what is left of their mail.
  wight(g, cycle, c) {
    const drag = Math.sin(cycle) * 0.14
    shape(g, [0.3, -0.7, -0.7, -0.62, -1.35, -0.34 + drag, -0.95, -0.06, -1.5, 0.12 - drag, -0.9, 0.26, -1.2, 0.56 + drag, -0.6, 0.66, 0.3, 0.7], '#575069', 0.12)
    for (const side of [-1, 1]) shape(g, [0.3, side * 0.52, 0.98, side * (0.52 + drag * side), 1.16, side * (0.36 + drag * side), 0.42, side * 0.3], c.dark, 0.08)
    shell(g, 0, 0, 0.62, 0.62, '#8d94a3')
    oval(g, -0.08, 0, 0.4, 0.44, '#666c7b')
    shell(g, 0.58, 0, 0.44, 0.4, c.base)
    shape(g, [0.2, -0.42, 0.5, -0.5, 0.56, -0.16, 0.56, 0.16, 0.5, 0.5, 0.2, 0.42], '#b3954f', 0.08)
    oval(g, 0.82, 0, 0.16, 0.3, '#1a1720')
    eyes(g, 0.8, 0.16, 0.1, '#9ff5cf')
  },
  // The Drowned Shore: a crab under a house it did not build.
  shellback(g, cycle, c) {
    legs(g, cycle, '#b4553c', [[0.35, 1.18], [-0.05, 1.28], [-0.45, 1.16]], 0.2, 0.22)
    const snap = Math.sin(cycle) * 0.1
    for (const side of [-1, 1]) {
      shell(g, 0.82, side * 0.62, 0.34, 0.24, '#d8694a', side * (0.4 + snap))
      shape(g, [1.02, side * 0.56, 1.42, side * (0.42 + snap), 1.12, side * 0.74], '#f0896a', 0.1)
    }
    shell(g, 0.5, 0, 0.36, 0.42, '#d8694a')
    eyes(g, 0.78, 0.15, 0.1)
    shell(g, -0.2, 0, 0.86, 0.82, c.base)
    g.strokeStyle = c.dark
    g.lineWidth = 0.13
    g.beginPath()
    for (let a = 0; a < 11; a += 0.3) {
      const d = 0.76 - a * 0.065
      g.lineTo(-0.24 + Math.cos(a) * d, Math.sin(a) * d * 0.95)
    }
    g.stroke()
    oval(g, -0.05, -0.42, 0.34, 0.12, c.light, -0.3)
  },
}

const POSES = 10
const REACH = 2.1 // sprite half-width in body radii: tails and wings included
const SHARP = 3 // sprite pixels per board pixel: enough for a dense screen
const sprites = new Map<string, HTMLCanvasElement>()

function sprite(type: EnemyType, body: Body, r: number, color: string, pose: number): HTMLCanvasElement {
  const key = `${type}:${color}:${pose}`
  let canvas = sprites.get(key)
  if (canvas) return canvas
  canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.ceil(r * REACH * 2 * SHARP)
  const g = canvas.getContext('2d')!
  g.translate(canvas.width / 2, canvas.height / 2)
  g.scale(r * SHARP, r * SHARP)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  body(g, (pose / POSES) * Math.PI * 2, {
    base: color,
    dark: mix(color, '#1a1020', 0.36),
    deep: mix(color, '#120c18', 0.66),
    light: mix(color, '#ffffff', 0.45),
  })
  sprites.set(key, canvas)
  return canvas
}

/** Stamps a creature at the origin, already turned to its heading. Returns
 *  false for anything whose body lives elsewhere (guardians, the Goldback). */
export function drawCreatureBody(ctx: G, type: EnemyType, r: number, color: string, cycle: number): boolean {
  const body = BODIES[type]
  if (!body) return false
  const turn = cycle / (Math.PI * 2)
  const pose = Math.floor((turn - Math.floor(turn)) * POSES) % POSES
  const half = r * REACH
  ctx.drawImage(sprite(type, body, r, color, pose), -half, -half, half * 2, half * 2)
  return true
}

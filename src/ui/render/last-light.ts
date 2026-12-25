import type { GameSession } from '../session'
import { graphicsState } from '../graphics'
import { onLastWave } from '../lastWave'
import { settings } from '../settings'
import { animTime } from './primitives'

// The wave that decides the run is fought under a burning sky: red closes in
// from the edges and embers climb off the field.

const EMBERS = 26

export function drawLastLight(ctx: CanvasRenderingContext2D, session: GameSession, w: number, h: number): void {
  if (!onLastWave(session.state)) return
  const t = settings.reducedMotion ? 0 : animTime(session)
  const edge = ctx.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, w * 0.62)
  edge.addColorStop(0, 'rgba(168, 26, 12, 0)')
  edge.addColorStop(1, `rgba(168, 26, 12, ${0.5 + 0.05 * Math.sin(t * 0.03)})`)
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, w, h)
}

export function drawLastEmbers(ctx: CanvasRenderingContext2D, session: GameSession, w: number, h: number): void {
  if (!onLastWave(session.state) || settings.reducedMotion || settings.quietEffects || graphicsState.reduced) return
  const t = animTime(session)
  ctx.fillStyle = '#ff9a4d'
  for (let i = 0; i < EMBERS; i++) {
    const climb = (t * (0.0016 + (i % 5) * 0.0004) + i * 0.618) % 1
    const x = w * ((i * 0.381) % 1) + Math.sin(t * 0.02 + i) * 14
    ctx.globalAlpha = 0.75 * Math.sin(Math.PI * climb)
    ctx.fillRect(x, h * (1 - climb), 1.5 + (i % 3) * 0.6, 1.5 + (i % 3) * 0.6)
  }
  ctx.globalAlpha = 1
}

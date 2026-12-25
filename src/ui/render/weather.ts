import { settings } from '../settings'
import type { GameSession } from '../session'
import { SKY, weatherNow, type Weather } from '../weather'
import { animTime, glow } from './primitives'

// Rain, snow and the rest, over the creatures and under the flash of battle.
// Every drop is a function of the clock and its own number; one path per
// weather, so a downpour costs about what a single tower does.

const TAU = Math.PI * 2
const frac = (n: number): number => n - Math.floor(n)
/** A spread that never clumps: multiples of the golden ratio and its kin. */
const seedX = (i: number): number => frac(i * 0.618034)
const seedY = (i: number): number => frac(i * 0.754878)

const PAINT: Record<Weather, (g: CanvasRenderingContext2D, w: number, h: number, t: number, amount: number) => void> = {
  rain(g, w, h, t, amount) {
    g.fillStyle = `rgba(10, 18, 34, ${0.12 * amount})`
    g.fillRect(0, 0, w, h)
    g.strokeStyle = `rgba(178, 208, 232, ${0.2 + 0.16 * amount})`
    g.lineWidth = 1
    g.beginPath()
    for (let i = 0; i < 220 * amount; i++) {
      const fall = 9 + (i % 5)
      const y = frac(seedY(i) + (t * fall) / h) * (h + 40) - 20
      const x = frac(seedX(i) - (t * fall * 0.18) / w) * w
      g.moveTo(x, y)
      g.lineTo(x - 2.2, y + 12)
    }
    g.stroke()
    // Where it lands: a ring that opens and is gone.
    g.strokeStyle = `rgba(200, 224, 240, ${0.2 * amount})`
    for (let i = 0; i < 26 * amount; i++) {
      const age = frac(t / 22 + i * 0.37)
      const turn = Math.floor(t / 22 + i * 0.37)
      g.beginPath()
      g.ellipse(seedX(i * 7 + turn * 3) * w, seedY(i * 5 + turn) * h, 1 + age * 5, 0.5 + age * 2, 0, 0, TAU)
      if (age < 0.7) g.stroke()
    }
  },
  snow(g, w, h, t, amount) {
    g.fillStyle = `rgba(232, 244, 255, ${0.4 + 0.2 * amount})`
    g.beginPath()
    for (let i = 0; i < 190 * amount; i++) {
      const size = 0.8 + (i % 4) * 0.4
      const y = frac(seedY(i) + (t * (0.5 + size * 0.35)) / h) * h
      const x = frac(seedX(i) + (Math.sin(t * 0.02 + i) * 9 + t * 0.35) / w) * w
      g.moveTo(x + size, y)
      g.arc(x, y, size, 0, TAU)
    }
    g.fill()
  },
  ash(g, w, h, t, amount) {
    g.fillStyle = `rgba(30, 14, 12, ${0.14 * amount})`
    g.fillRect(0, 0, w, h)
    g.fillStyle = 'rgba(168, 150, 146, 0.42)'
    g.beginPath()
    for (let i = 0; i < 140 * amount; i++) {
      const y = frac(seedY(i) + (t * (0.35 + (i % 3) * 0.16)) / h) * h
      const x = frac(seedX(i) + (Math.sin(t * 0.013 + i * 2) * 16 - t * 0.3) / w) * w
      const turn = Math.sin(t * 0.05 + i)
      g.rect(x, y, 1.2 + Math.abs(turn) * 1.8, 1.4)
    }
    g.fill()
  },
  dust(g, w, h, t, amount) {
    g.strokeStyle = `rgba(224, 192, 140, ${0.14 + 0.12 * amount})`
    g.lineWidth = 1.2
    g.beginPath()
    for (let i = 0; i < 90 * amount; i++) {
      const long = 18 + (i % 5) * 9
      const x = frac(seedX(i) + (t * (4 + (i % 4))) / (w + 120)) * (w + 120) - 60
      const y = seedY(i) * h + Math.sin(t * 0.03 + i) * 5
      g.moveTo(x, y)
      g.quadraticCurveTo(x + long / 2, y - 2.5, x + long, y)
    }
    g.stroke()
    for (let i = 0; i < 3; i++) glow(g, frac(seedX(i + 3) + (t * 1.4) / w) * w, h * (0.25 + i * 0.27), 170, '#c9a46a', 0.07 * amount)
  },
  // Splinters of the gorge, falling the wrong way.
  drift(g, w, h, t, amount) {
    g.fillStyle = `rgba(190, 176, 240, ${0.3 + 0.15 * amount})`
    g.beginPath()
    for (let i = 0; i < 110 * amount; i++) {
      const y = h - frac(seedY(i) + (t * (0.4 + (i % 4) * 0.2)) / h) * h
      const x = seedX(i) * w + Math.sin(t * 0.012 + i) * 10
      const lean = Math.sin(t * 0.03 + i * 3) * 2.2
      g.moveTo(x, y - 3.4)
      g.lineTo(x + 1.3 + lean * 0.3, y)
      g.lineTo(x + lean * 0.4, y + 3.4)
      g.lineTo(x - 1.3 + lean * 0.3, y)
    }
    g.fill()
  },
  mist(g, w, h, t, amount) {
    for (let i = 0; i < 7; i++) {
      const x = frac(seedX(i) + (t * (0.3 + (i % 3) * 0.12)) / (w + 400)) * (w + 400) - 200
      glow(g, x, seedY(i) * h, 150 + (i % 3) * 50, '#c4cfd8', 0.1 * amount)
    }
  },
}

// A blessing can be weather too: rust comes down in short red flecks, and
// Hoarfrost blows across in long pale ones.
function drawBlessing(g: CanvasRenderingContext2D, session: GameSession, w: number, h: number, t: number): void {
  const { activeBoon, phase } = session.state
  if (phase !== 'wave' || (activeBoon !== 'rust' && activeBoon !== 'frosted')) return
  const rust = activeBoon === 'rust'
  g.strokeStyle = rust ? 'rgba(222, 128, 62, 0.5)' : 'rgba(206, 236, 255, 0.34)'
  g.lineWidth = rust ? 1.4 : 1
  g.beginPath()
  for (let i = 0; i < (rust ? 90 : 70); i++) {
    if (rust) {
      const x = frac(seedX(i) - (t * 0.8) / w) * w
      const y = frac(seedY(i) + (t * (4 + (i % 4))) / h) * (h + 20) - 10
      g.moveTo(x, y)
      g.lineTo(x - 1, y + 5)
    } else {
      const long = 14 + (i % 4) * 10
      const x = frac(seedX(i) + (t * (5 + (i % 5))) / (w + 100)) * (w + 100) - 50
      const y = seedY(i) * h + Math.sin(t * 0.04 + i) * 4
      g.moveTo(x, y)
      g.quadraticCurveTo(x + long / 2, y - 2, x + long, y + 1)
    }
  }
  g.stroke()
  g.lineWidth = 1
}

// The sky changes over a couple of seconds, not at a wave's edge.
const shown = new WeakMap<GameSession, { amount: number; at: number }>()

export function drawWeather(g: CanvasRenderingContext2D, session: GameSession, w: number, h: number): void {
  if (settings.reducedMotion) return
  // Clear Air is what it says.
  const want = session.state.activeBoon === 'clear_air' ? 0 : weatherNow(session.state)
  const now = performance.now()
  const was = shown.get(session) ?? { amount: want, at: now }
  const step = Math.min(100, now - was.at) / 2500
  const amount = was.amount < want ? Math.min(want, was.amount + step) : Math.max(want, was.amount - step)
  shown.set(session, { amount, at: now })
  if (amount > 0.02) PAINT[SKY[session.state.biome]](g, w, h, animTime(session), amount)
  drawBlessing(g, session, w, h, animTime(session))
}

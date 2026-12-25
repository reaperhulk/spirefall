import { VOWS } from '../engine/vows'
import { BIOMES } from '../data/biomes'
import { RELICS, TOWERS, TRIALS } from '../data/content'
import { COLORS } from './render/theme'
import type { RunSummary, TowerType } from '../engine/types'

// The shareable run card: a canvas-rendered summary of a finished run —
// biome, outcome, the finished defence, the numbers, the build's damage
// profile, and the seed as a challenge. Copy it as an image, or copy a ?seed= link that drops any
// player onto the exact same battlefield.

const W = 720
const H = 440
const FONT = '"Segoe UI", system-ui, sans-serif'
const LABEL = '#8a93ad'

/** `board` is the finished defence, drawn to any size at the field's 24:14. */
export function drawRunCard(summary: RunSummary, board: HTMLCanvasElement | null): HTMLCanvasElement {
  const victory = summary.outcome === 'victory'
  const accent = victory ? '#9ece6a' : '#f7768e'
  const canvas = document.createElement('canvas')
  const dpr = 2 // crisp on every share target
  canvas.width = W * dpr
  canvas.height = H * dpr
  const g = canvas.getContext('2d')!
  g.scale(dpr, dpr)
  const text = (value: string, x: number, y: number, size: number, color: string, weight = 400, room = Infinity): void => {
    g.font = `${weight} ${size}px ${FONT}`
    g.fillStyle = color
    let shown = value
    while (shown.length > 3 && g.measureText(shown).width > room) shown = `${shown.slice(0, -2)}…`
    g.fillText(shown, x, y)
  }

  g.fillStyle = '#0b0e14'
  g.fillRect(0, 0, W, H)
  const wash = g.createRadialGradient(W / 2, -60, 40, W / 2, -60, 460)
  wash.addColorStop(0, victory ? 'rgba(158, 206, 106, 0.22)' : 'rgba(247, 118, 142, 0.18)')
  wash.addColorStop(1, 'rgba(0, 0, 0, 0)')
  g.fillStyle = wash
  g.fillRect(0, 0, W, H)

  // The battlefield AND the ruleset: a No Mercy wave 20 is not a plain
  // wave 20, and the card is the claim other players see.
  g.letterSpacing = '2px'
  text('SPIREFALL', 24, 40, 22, '#e5c07b', 800)
  g.letterSpacing = '0px'
  const trials = summary.trials.length > 0 ? ` · ⚔ ${summary.trials.map((t) => TRIALS[t].name).join(', ')}` : ''
  text(BIOMES[summary.biome].name + (summary.vow ? ` · ${VOWS[summary.vow].name}` : '') + trials, 24, 60, 13, LABEL, 400, 430)
  g.textAlign = 'right'
  text(victory ? 'The Spire stands' : 'The Spire falls', W - 24, 42, 20, accent, 700)
  g.textAlign = 'left'

  // The defence itself, as it stood at the end.
  const [bx, by, bw, bh] = [24, 76, 456, 266]
  g.save()
  g.beginPath()
  g.roundRect(bx, by, bw, bh, 8)
  g.clip()
  g.fillStyle = '#121722'
  g.fillRect(bx, by, bw, bh)
  if (board) {
    g.imageSmoothingQuality = 'high'
    g.drawImage(board, bx, by, bw, bh)
  }
  g.restore()
  g.strokeStyle = `${accent}66`
  g.lineWidth = 1.5
  g.beginPath()
  g.roundRect(bx, by, bw, bh, 8)
  g.stroke()

  const rx = 504
  const stats: [string, string][] = [
    ['Waves', String(summary.wavesCleared)],
    ['Kills', summary.kills.toLocaleString()],
    ['Sparks', `✦${summary.sparks.toLocaleString()}`],
    summary.crucible > 0 ? ['Crucible', String(summary.crucible)] : ['Best streak', summary.bestCombo.toLocaleString()],
  ]
  stats.forEach(([label, value], i) => {
    const x = rx + (i % 2) * 100
    const y = 90 + Math.floor(i / 2) * 50
    text(label, x, y, 11, LABEL, 600)
    text(value, x, y + 24, 22, '#eef1f8', 700, 94)
  })

  // Relic loadout: the build's other half.
  if (summary.relics.length > 0) {
    text(`Relics (${summary.relics.length})`, rx, 200, 11, LABEL, 600)
    const RARITY_COLORS = { common: '#aab2c8', rare: '#7dcfff', legendary: '#e5c07b' } as const
    const shown = summary.relics.slice(0, summary.relics.length > 8 ? 7 : 8)
    shown.forEach((r, i) => text(RELICS[r].name, rx, 218 + i * 16.5, 12, RARITY_COLORS[RELICS[r].rarity], 500, W - rx - 24))
    if (summary.relics.length > shown.length) text(`and ${summary.relics.length - shown.length} more`, rx, 218 + shown.length * 16.5, 12, LABEL)
  }

  // Damage profile: one bar, shared out.
  const entries = (Object.entries(summary.damageByTower) as [TowerType, number][]).filter(([, v]) => v > 0).sort(([, a], [, b]) => b - a)
  const total = entries.reduce((sum, [, v]) => sum + v, 0)
  if (total > 0) {
    const width = W - 48
    let x = 24
    g.save()
    g.beginPath()
    g.roundRect(24, 358, width, 10, 5)
    g.clip()
    for (const [type, value] of entries) {
      g.fillStyle = COLORS.towers[type]
      g.fillRect(x, 358, (width * value) / total, 10)
      x += (width * value) / total
    }
    g.restore()
    entries.slice(0, 5).forEach(([type, value], i) => {
      const at = 24 + i * 134
      g.fillStyle = COLORS.towers[type]
      g.beginPath()
      g.arc(at + 4, 385, 4, 0, Math.PI * 2)
      g.fill()
      const pct = (value / total) * 100
      text(`${TOWERS[type].name} ${pct < 1 ? '<1' : Math.round(pct)}%`, at + 14, 389, 12, '#c0caf5')
    })
  } else text('Not a shot was fired.', 24, 372, 13, LABEL)

  // Footer: the challenge.
  text('Same seed, same battlefield. Think you can go deeper?', 24, H - 18, 12, LABEL)
  g.textAlign = 'right'
  text(`seed: ${summary.seed}`, W - 24, H - 18, 12, '#7aa2f7', 600, 330)
  g.textAlign = 'left'
  return canvas
}

export function challengeLink(summary: RunSummary): string {
  const base = `${window.location.origin}${window.location.pathname}`
  // The biome MUST ride along: the recipient's seed roll draws from their own
  // unlocked pool, so a bare ?seed= can land on a different battlefield —
  // "same seed, same battlefield" was a lie without this. Trials ride too:
  // a hardship claim means nothing if the link drops the hardship.
  const trials = summary.trials.length > 0 ? `&trials=${summary.trials.join(',')}` : ''
  return `Wave ${summary.wavesCleared} in ${BIOMES[summary.biome].name} — beat it: ${base}?seed=${encodeURIComponent(summary.seed)}&biome=${summary.biome}${trials}`
}

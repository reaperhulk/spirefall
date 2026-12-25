import { BOSS_ROSTER, ENEMIES } from '../../data/content'
import type { EnemyType, RunState } from '../../engine/types'
import { enemyColor } from './theme'

// Every kind of guardian felled this run leaves its shield on the Spire's
// buttresses, in the order they come; the Sovereign's crown goes over the gate.

export const trophiesOf = (state: Pick<RunState, 'killsByEnemy'>): EnemyType[] => {
  const felled = (type: EnemyType): boolean => (state.killsByEnemy[type] ?? 0) > 0
  return [...BOSS_ROSTER, 'boss_final' as const].filter(felled)
}

/** The guardians whose shields hang there, for anybody who asks about the Spire. */
export const trophyNames = (state: Pick<RunState, 'killsByEnemy'>): string[] => trophiesOf(state).map((type) => ENEMIES[type].name)

export function drawTrophies(g: CanvasRenderingContext2D, state: Pick<RunState, 'killsByEnemy'>, cx: number, cy: number): void {
  g.save()
  g.lineWidth = 1
  for (const type of trophiesOf(state)) {
    if (type === 'boss_final') {
      crown(g, cx, cy - 45)
      continue
    }
    const slot = BOSS_ROSTER.indexOf(type)
    const x = cx + (slot % 2 ? 15 : -15)
    const y = cy - 26 + Math.floor(slot / 2) * 14
    g.beginPath()
    g.moveTo(x - 5, y - 5)
    g.lineTo(x + 5, y - 5)
    g.lineTo(x + 5, y + 1)
    g.quadraticCurveTo(x + 4, y + 5, x, y + 7)
    g.quadraticCurveTo(x - 4, y + 5, x - 5, y + 1)
    g.closePath()
    g.fillStyle = enemyColor(type)
    g.fill()
    g.strokeStyle = '#ffe9b8'
    g.stroke()
    // The blow that ended it.
    g.strokeStyle = '#141a24'
    g.beginPath()
    g.moveTo(x - 3, y - 4)
    g.lineTo(x + 1, y)
    g.lineTo(x - 1, y + 2)
    g.lineTo(x + 2, y + 5)
    g.stroke()
  }
  g.restore()
}

function crown(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.beginPath()
  g.moveTo(x - 9, y + 4)
  g.lineTo(x - 10, y - 5)
  g.lineTo(x - 5, y - 1)
  g.lineTo(x, y - 8)
  g.lineTo(x + 5, y - 1)
  g.lineTo(x + 10, y - 5)
  g.lineTo(x + 9, y + 4)
  g.closePath()
  g.fillStyle = '#ffd76e'
  g.fill()
  g.strokeStyle = '#5a3c12'
  g.stroke()
}

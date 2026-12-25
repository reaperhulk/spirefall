import { useEffect } from 'react'
import { ENEMIES } from '../data/content'
import type { EnemyType } from '../engine/types'
import { EnemyPortrait } from './EnemyPortrait'
import { FIRST_SIGHT } from './firstSight'
import { enemyColor } from './render'

const SHOWN_MS = 6500

/** A creature's first appearance: its face, its name and its trick. */
export function NewFoe({ type, low, onDone }: { type: EnemyType; low: boolean; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [type, onDone])
  return (
    <aside key={type} className={`new-foe${low ? ' low' : ''}`} role="status" data-testid="new-foe" style={{ borderColor: enemyColor(type) }}>
      <EnemyPortrait type={type} />
      <p>
        <small>New foe</small>
        <b style={{ color: enemyColor(type) }}>{ENEMIES[type].name}</b>
        <span>{FIRST_SIGHT[type]}</span>
      </p>
      <button type="button" aria-label="Dismiss" onClick={onDone}>×</button>
    </aside>
  )
}

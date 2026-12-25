import { useEffect, useRef } from 'react'
import type { EnemyType } from '../engine/types'
import { drawEnemyPortrait } from './render/enemies'

const PX = 72

// The creature itself, not a colour swatch: what you see here is what walks in.
export function EnemyPortrait({ type }: { type: EnemyType }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, PX, PX)
    drawEnemyPortrait(ctx, type, PX)
  }, [type])
  return <canvas ref={ref} width={PX} height={PX} className="enemy-portrait" aria-hidden="true" />
}

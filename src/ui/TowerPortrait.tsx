import { useEffect, useRef } from 'react'
import type { Tower, TowerType } from '../engine/types'
import { drawTowerBody } from './render/tower-bodies'
export function TowerPortrait({ type, tier = 1, spec = null }: { type: TowerType; tier?: Tower['tier']; spec?: Tower['spec'] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 64, 64)
    const scale = type === 'lance' ? 1.5 : type === 'beacon' || type === 'sniper' || type === 'spikes' ? 1.9 : 2.2
    ctx.save(); ctx.translate(32, 34); ctx.scale(scale, scale)
    drawTowerBody(ctx, { type, tier, id: 0, spec }, -Math.PI / 2, 0)
    ctx.restore()
  }, [type, tier, spec])
  return <canvas ref={ref} width={64} height={64} className="tower-portrait" aria-hidden="true" />
}

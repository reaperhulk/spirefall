import { describe, expect, it } from 'vitest'
import { getRunMap } from '../../engine/mapgen'
import { createMeta, createRun } from '../../engine/meta'
import { navigation } from '../../engine/navigation'
import type { CellPos, RunState, Tower, TowerType } from '../../engine/types'
import { placementPreview, placementSummary } from '../placementPreview'
import { outOfReach } from '../roadReach'

const tower = (type: TowerType, id: number, cell: CellPos): Tower => ({
  id, type, tier: 1, spec: null, enhance: 0, cell, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0,
})

describe('towers too far from the road', () => {
  const run: RunState = { ...createRun(createMeta(), 'reach', 'verdant'), gold: 1000 }
  const road = navigation(getRunMap(run), []).path
  const far = (() => {
    for (let cy = 0; cy < 14; cy++) for (let cx = 0; cx < 24; cx++) {
      if (road.every((c) => Math.hypot(c.cx - cx, c.cy - cy) > 6)) return { cx, cy }
    }
    throw new Error('no far corner on this map')
  })()
  const near = { cx: road[5]!.cx, cy: road[5]!.cy + 1 }

  it('are named, and only the ones that fight', () => {
    const towers = [tower('cannon', 1, far), tower('mint', 2, far), tower('cannon', 3, near)]
    expect(outOfReach({ ...run, towers }).map((t) => t.id)).toEqual([1])
    expect(outOfReach({ ...run, towers: [] })).toEqual([])
  })

  it('are told apart from overlapping cover before the gold is spent', () => {
    expect(placementSummary(placementPreview(run, 'cannon', far), 'cannon')).toMatch(/cannot reach the road/)
    expect(placementSummary(placementPreview(run, 'cannon', near), 'cannon')).toMatch(/covers \d+ route cells/)
  })
})

import { describe, expect, it } from 'vitest'
import { TOWERS } from '../../data/content'
import { blockedGrid, canPlaceTower, cellCenter, distSq } from '../../engine/grid'
import { getRunMap } from '../../engine/mapgen'
import { createMeta, createRun } from '../../engine/meta'
import { navigation } from '../../engine/navigation'
import type { EnemyType } from '../../engine/types'
import { ENEMIES } from '../../data/content'
import { adviceFor } from '../runAdvice'
import { firstSpots } from '../firstSpots'

describe('a newcomer is shown the way', () => {
  it('points at three buildable cells beside the road', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const s = createRun(createMeta(), seed)
      const map = getRunMap(s)
      const { path } = navigation(map, [])
      const spots = firstSpots(s)
      expect(spots).toHaveLength(3)
      for (const cell of spots) {
        expect(canPlaceTower(s, map, cell, 'arrow').ok).toBe(true)
        expect(blockedGrid(map, [])[cell.cy * map.width + cell.cx]).toBe(0)
        expect(path.filter((c) => distSq(cellCenter(c), cellCenter(cell)) <= 2800 ** 2).length).toBeGreaterThan(4)
      }
    }
  })

  it('never advises a tower the account cannot build without saying where it comes from', () => {
    for (const type of Object.keys(ENEMIES) as EnemyType[]) {
      const text = adviceFor(type, () => false)
      for (const locked of ['tesla', 'lance'] as const) {
        if (text.includes(TOWERS[locked].name)) expect(text).toContain('Spire Tree')
      }
    }
    expect(adviceFor('swarmling', () => true)).not.toContain('Spire Tree')
  })
})

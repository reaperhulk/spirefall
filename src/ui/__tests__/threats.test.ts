import { describe, expect, it } from 'vitest'
import { createMeta, createRun } from '../../engine/meta'
import type { RunState, Tower, TowerType } from '../../engine/types'
import { threatsOf } from '../threats'

const tower = (type: TowerType, id: number): Tower => ({
  id, type, tier: 1, spec: null, enhance: 0, cell: { cx: id, cy: 0 }, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0,
})
const withTowers = (...types: TowerType[]): RunState => ({ ...createRun(createMeta(), 'threats'), towers: types.map(tower) })

describe('threat readiness', () => {
  it('flags fliers until something can reach them', () => {
    expect(threatsOf(withTowers('cannon', 'frost'), 'flier')).toMatchObject([{ met: false }])
    expect(threatsOf(withTowers('cannon', 'arrow'), 'flier')).toMatchObject([{ met: true, answer: '1 tower can hit air' }])
  })

  it('does not count ground cannons against a flying shield', () => {
    const shield = threatsOf(withTowers('cannon', 'arrow'), 'boss6').find((t) => t.trait.startsWith('Shield'))
    expect(shield).toMatchObject({ met: false, answer: 'needs Sniper or Longbow' })
  })

  it('judges the carapace by the damage a hit really deals', () => {
    expect(threatsOf(withTowers('cannon'), 'boss')).toMatchObject([{ met: false }]) // 22 at tier 1
    expect(threatsOf(withTowers('sniper'), 'boss')).toMatchObject([{ met: true }]) // 60
  })

  it('has nothing to say about plain runners', () => {
    expect(threatsOf(withTowers(), 'runner')).toEqual([])
  })
})

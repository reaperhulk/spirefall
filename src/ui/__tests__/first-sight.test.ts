import { expect, it } from 'vitest'
import { ENEMIES } from '../../data/content'
import type { EnemyType } from '../../engine/types'
import { FIRST_SIGHT, isNew } from '../firstSight'
import { NATIVE_TELLS } from '../nativeTricks'

it('every creature is introduced once: by a card, its own banner, or as a guardian', () => {
  for (const type of Object.keys(ENEMIES) as EnemyType[]) {
    const ways = [FIRST_SIGHT[type], NATIVE_TELLS[type], type.startsWith('boss') || type === 'splitling'].filter(Boolean)
    expect(ways, type).toHaveLength(1)
  }
  expect(isNew(new Set(), 'runner')).toBe(true)
  expect(isNew(new Set(['runner']), 'runner')).toBe(false)
  expect(isNew(new Set(), 'boss')).toBe(false)
})

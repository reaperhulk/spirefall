import { expect, it } from 'vitest'
import { trophiesOf, trophyNames } from '../render/trophies'

it('hangs one shield for each kind of guardian felled this run, the crown last', () => {
  expect(trophiesOf({ killsByEnemy: { runner: 90 } })).toEqual([])
  expect(trophiesOf({ killsByEnemy: { boss_final: 1, boss2: 3, boss: 1, brute: 4 } })).toEqual(['boss', 'boss2', 'boss_final'])
  expect(trophyNames({ killsByEnemy: { boss3: 1, boss: 0 } })).toEqual(['Stormcaller'])
})

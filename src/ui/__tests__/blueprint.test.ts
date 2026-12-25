import { beforeEach, expect, it, vi } from 'vitest'
import { createMeta, createRun } from '../../engine/meta'
import type { RunState, Tower, TowerType } from '../../engine/types'
import { affordablePlan, blueprintFor, forgetBlueprint, keepBlueprint, stillPlanned } from '../blueprint'

const shelf = new Map<string, string>()
beforeEach(() => {
  shelf.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => shelf.set(k, v) })
})
const tower = (id: number, type: TowerType, cx: number): Tower => ({
  id, type, tier: 3, spec: null, enhance: 2, cell: { cx, cy: 3 }, cooldown: 0, targeting: 'first', kills: 9, damageDealt: 9, shots: 9,
})
const held = (seed: string): RunState => ({ ...createRun(createMeta(), seed, 'verdant'), towers: [tower(9, 'cannon', 5), tower(2, 'arrow', 4), tower(12, 'tesla', 6)] })

it('keeps a layout in the order it was built, for that battlefield alone', () => {
  keepBlueprint(held('one'))
  const again = createRun(createMeta(), 'one', 'verdant')
  expect(blueprintFor(again).map((p) => p.type)).toEqual(['arrow', 'cannon', 'tesla'])
  expect(blueprintFor(createRun(createMeta(), 'two', 'verdant'))).toEqual([])
  expect(blueprintFor(createRun(createMeta(), 'one', 'frostfen'))).toEqual([])
  // A fresh account has no Tesla to rebuild with, and what stands is done.
  expect(stillPlanned(blueprintFor(again), again).map((p) => p.type)).toEqual(['arrow', 'cannon'])
  expect(stillPlanned(blueprintFor(again), { ...again, towers: [tower(1, 'arrow', 4)] }).map((p) => p.type)).toEqual(['cannon'])
})

it('builds in order as far as the gold goes, and never skips ahead', () => {
  keepBlueprint(held('gold'))
  const left = blueprintFor(createRun(createMeta(), 'gold', 'verdant')) // 50, 80, 90
  expect(affordablePlan(left, 49)).toHaveLength(0)
  expect(affordablePlan(left, 129)).toHaveLength(1)
  expect(affordablePlan(left, 130)).toHaveLength(2)
})

it('keeps the last eight, forgets on request, and shrugs at a broken store', () => {
  for (let i = 0; i < 12; i++) keepBlueprint(held(`s${i}`))
  const run = (i: number) => createRun(createMeta(), `s${i}`, 'verdant')
  expect(blueprintFor(run(3))).toEqual([])
  expect(blueprintFor(run(4))).toHaveLength(3)
  forgetBlueprint(run(11))
  expect(blueprintFor(run(11))).toEqual([])
  shelf.set('spirefall-blueprints', '[{"seed":"s5","biome":"verdant","towers":[{"type":"moat"}]}, 7]')
  expect(blueprintFor(run(5))).toEqual([])
  shelf.set('spirefall-blueprints', '{')
  expect(blueprintFor(run(5))).toEqual([])
})

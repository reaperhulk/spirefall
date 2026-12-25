import { describe, expect, it } from 'vitest'
import { createMeta, createRun } from '../../engine/meta'
import { getRunMap } from '../../engine/mapgen'
import { step } from '../../engine/step'
import type { Command, RunState } from '../../engine/types'
import { explainRejection } from '../rejections'

const refuse = (state: RunState, command: Command): string | null => {
  const event = step(state, [command]).events.find((e) => e.type === 'command_rejected')
  if (!event || event.type !== 'command_rejected') throw new Error('expected a rejection')
  return explainRejection(state, event.command, event.reason)
}

describe('refused commands', () => {
  const run = createRun(createMeta(), 'refusals')

  it('says how much gold is missing', () => {
    const poor = { ...run, gold: 30 }
    expect(refuse(poor, { type: 'place_tower', tower: 'arrow', cell: { cx: 3, cy: 3 } })).toBe('Not enough gold — ⛀20 short')
  })

  it('explains the cell, not the engine', () => {
    const map = getRunMap(run)
    expect(refuse(run, { type: 'place_tower', tower: 'arrow', cell: map.spire })).toMatch(/must stay clear/)
    const rock = map.rocks.findIndex(Boolean)
    expect(refuse(run, { type: 'place_tower', tower: 'arrow', cell: { cx: rock % map.width, cy: Math.floor(rock / map.width) } })).toMatch(/Rock/)
  })

  it('stays quiet about stale targets', () => {
    expect(refuse(run, { type: 'sell_tower', id: 999 })).toBeNull()
  })
})

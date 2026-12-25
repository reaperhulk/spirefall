import { describe, expect, it } from 'vitest'
import { BIOME_IDS } from '../../data/biomes'
import { ABILITIES, BOONS, CATACLYSMS, RELICS, TOWER_SPECS, TOWERS } from '../../data/content'
import { DOCTRINES } from '../../data/doctrines'
import { BOTS } from '../../harness/bots'
import { richMeta } from '../../harness/scenarios'
import { validCommand, validRun } from '../../ui/validation'
import { ASSAULTS } from '../campaign'
import { assertInvariants } from '../invariants'
import { getRunMap } from '../mapgen'
import { createRun } from '../meta'
import { deriveStream, nextInt } from '../rng'
import { step } from '../step'
import type { Command, MetaState, RunState } from '../types'
import { VOWS } from '../vows'

// A capable bot keeps the run alive while a vandal shares its keyboard and
// throws in any command there is, at live towers, foes and rocks. Whatever
// comes of it must be sound, storable and exactly repeatable.

type RngState = ReturnType<typeof deriveStream>
const pick = <T,>(of: readonly T[], roll: number): T => of[roll % of.length]!
const keys = <T extends string>(o: Record<T, unknown>): T[] => Object.keys(o) as T[]

function vandal(s: RunState, rng: RngState): { command: Command; rng: RngState } {
  const roll = (): number => {
    const next = nextInt(rng, 0, 1_000_000)
    rng = next.rng
    return next.value
  }
  const id = pick(s.towers, roll())?.id ?? 3
  const tower = s.towers.find((t) => t.id === id)
  const foe = pick(s.enemies, roll())
  const cell = { cx: roll() % 24, cy: roll() % 14 }
  const map = getRunMap(s)
  const rocks = map.rocks.flatMap((rock, i) => (rock ? [i] : []))
  const rock = pick(rocks, roll()) ?? 0
  const onRock = { cx: rock % map.width, cy: Math.floor(rock / map.width) }
  const at = foe && roll() % 2 ? { ...foe.pos } : { x: cell.cx * 1000, y: cell.cy * 1000 }
  const all: Command[] = [
    { type: 'clear_rock', cell }, { type: 'clear_rock', cell: onRock }, { type: 'clear_rock', cell: onRock }, { type: 'call_wave' }, { type: 'start_wave' }, { type: 'defend_shrine' },
    { type: 'repair_spire' }, { type: 'buy_ware', index: roll() % 3 }, { type: 'take_vow', vow: pick(keys(VOWS), roll()) },
    { type: 'choose_assault', assault: pick(keys(ASSAULTS), roll()) }, { type: 'choose_doctrine', doctrine: pick(keys(DOCTRINES), roll()) },
    { type: 'requisition', id }, { type: 'upgrade_tower', id }, { type: 'sell_tower', id }, { type: 'move_tower', id, cell }, { type: 'move_tower', id, cell }, { type: 'overcharge_tower', id },
    { type: 'place_tower', tower: pick(keys(TOWERS), roll()), cell }, { type: 'place_tower', tower: pick(keys(TOWERS), roll()), cell },
    { type: 'specialize_tower', id, spec: pick(TOWER_SPECS[tower?.type ?? 'arrow'] ?? TOWER_SPECS.arrow!, roll()).id },
    { type: 'choose_boon', boon: pick(keys(BOONS), roll()) }, { type: 'execute_enemy', id: foe?.id ?? 1 },
    { type: 'set_beam', target: at }, { type: 'set_beam', target: null }, { type: 'set_collect', at },
    { type: 'set_targeting', id, targeting: pick(['first', 'last', 'strongest', 'weakest', 'nearest', 'elites'] as const, roll()) },
    { type: 'cast_ability', ability: pick(keys(ABILITIES), roll()), cell: foe ? { cx: Math.floor(foe.pos.x / 1000), cy: Math.floor(foe.pos.y / 1000) } : cell },
    { type: 'choose_relic', relic: pick(keys(RELICS), roll()) }, { type: 'choose_relic', relic: s.relicOffer?.[0] ?? null },
    { type: 'reroll_relic' }, { type: 'reroll_relic', focus: pick(keys(DOCTRINES), roll()) }, { type: 'choose_cataclysm', cataclysm: pick(keys(CATACLYSMS), roll()) },
  ]
  return { command: pick(all, roll()), rng }
}

function vandalised(seed: string, biome: RunState['biome'], ticks: number): void {
  const meta: MetaState = { ...richMeta(20_000), nemesis: { enemy: 'brute', trait: 'warded', name: 'Vessk', wave: 12, wins: 1 }, contractsKept: 60, towerWaves: { arrow: 60, frost: 60 } }
  let s = createRun(meta, seed, biome)
  s = { ...s, gold: 1_500, spireHp: 900, spireMaxHp: 900 } // long enough to see everything a run can offer
  const start = JSON.parse(JSON.stringify(s)) as RunState
  const log: Command[][] = []
  let rng = deriveStream(seed, 'vandal')
  for (let i = 0; i < ticks && s.phase !== 'defeat'; i++) {
    // The bot would send the next wave at once; the vandal gets a moment first.
    const idle = s.phase === 'build' && i % 40 !== 0
    const commands = idle ? [] : BOTS.balanced(s)
    if (idle || i % 9 === 0) {
      const extra = vandal(s, rng)
      rng = extra.rng
      expect(validCommand(extra.command), JSON.stringify(extra.command)).toBe(true)
      commands.push(extra.command)
    }
    log.push(commands)
    s = step(s, commands).state
    if (i % 25 === 0) assertInvariants(s)
    if (i % 900 === 0) {
      const saved = JSON.parse(JSON.stringify(s)) as RunState
      expect(validRun(saved), `${seed} at tick ${i}`).toBe(true)
      expect(saved).toEqual(s)
      s = saved // carry on from the save: it must make no difference
    }
  }
  if (process.env.VANDAL_SEE) console.log(seed, 'wave', s.wave, s.phase, 'cleared', s.cleared?.length, 'called', s.wavesCalled, 'wares', s.waresBought, 'vow', s.vow, 'nem', s.nemesis?.slain, 'relics', s.relics.length, 'towers', s.towers.length, 'assaults', s.assaultsOutlasted?.length)
  const again = log.reduce((state, commands) => step(state, commands).state, start)
  expect(again).toEqual(s)
}

describe('a run with a vandal at the keyboard', () => {
  for (const biome of BIOME_IDS) it(`stays sound in ${biome}`, () => vandalised(`vandal-${process.env.VANDAL_SEED ?? ''}${biome}`, biome, Number(process.env.VANDAL_TICKS ?? 12_000)), 120_000)
})

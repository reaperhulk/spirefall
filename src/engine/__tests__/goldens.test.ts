import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { autoplay } from '../../harness/autoplay'
import { hashState } from '../../harness/hash'
import { BOT_FOR, SCENARIOS } from '../../harness/scenarios'
import { createRun } from '../meta'

// Golden playthroughs: named deterministic scenarios whose outcomes are
// pinned. Any engine or content change that alters gameplay trips these —
// intentionally. To accept a balance change run `npm run goldens:update`
// and commit the diff; the review shows exactly how outcomes moved.

interface Golden {
  ticks: number
  wavesCleared: number
  kills: number
  outcome: string
  sparks: number
  stateHash: string
}

const FIXTURE = join(import.meta.dirname, '..', '..', '..', 'fixtures', 'goldens.json')
const UPDATE = process.env['UPDATE_GOLDENS'] === '1'

// Fields rules 6 added to a fresh run. A rules-5 replay's initial snapshot
// never carried them, so the rules-5 pass strips them to replay it exactly.
const RULES_6_FIELDS = ['frontierWave', 'sealedRelics'] as const
const RULES_6_MODS = ['veteranDamagePct', 'relicChoices', 'bonusCharges'] as const

function playAll(legacy = false, rules5 = false, rules6 = false): Record<string, Golden> {
  const results: Record<string, Golden> = {}
  for (const scenario of SCENARIOS) {
    const run = createRun(scenario.meta(), scenario.seed)
    // Rules 7 added no fields: a rules-6 replay only differs in its marker.
    // Spikes came later: a run that began before them never had them to build.
    if (legacy || rules5 || rules6) run.availableTowers = run.availableTowers.filter((t) => t !== 'spikes')
    if (rules6) run.rulesVersion = 6
    if (rules5 || legacy) {
      run.rulesVersion = 5
      for (const key of RULES_6_FIELDS) delete run[key]
      for (const key of RULES_6_MODS) delete run.mods[key]
    }
    if (legacy) {
      run.layoutVersion = 2
      for (const key of ['rulesVersion','commissionUsed','bountyRemainder','supply','assault','assaultOffer'] as const) delete run[key]
    }
    const { state } = autoplay(run, BOT_FOR[scenario.bot], scenario.maxTicks)
    results[scenario.name] = {
      ticks: state.tick,
      wavesCleared: state.wavesCleared,
      kills: state.kills,
      outcome: state.phase,
      sparks: state.sparksEarned,
      stateHash: hashState(state),
    }
  }
  return results
}

describe('golden playthroughs', () => {
  it('preserves all seven rules-4 outcomes and complete state hashes', () => {
    const expected = JSON.parse(readFileSync(join(dirname(FIXTURE), 'rules-4-goldens.json'), 'utf8'))
    expect(playAll(true)).toEqual(expected)
  }, 120_000)
  it('preserves all rules-5 outcomes and complete state hashes', () => {
    const expected = JSON.parse(readFileSync(join(dirname(FIXTURE), 'rules-5-goldens.json'), 'utf8'))
    expect(playAll(false, true)).toEqual(expected)
  }, 120_000)
  it('preserves all rules-6 outcomes and complete state hashes', () => {
    const expected = JSON.parse(readFileSync(join(dirname(FIXTURE), 'rules-6-goldens.json'), 'utf8'))
    expect(playAll(false, false, true)).toEqual(expected)
  }, 120_000)
  it(
    'match the pinned outcomes (run `npm run goldens:update` to accept changes)',
    () => {
      const actual = playAll()
      if (UPDATE) {
        mkdirSync(dirname(FIXTURE), { recursive: true })
        writeFileSync(FIXTURE, JSON.stringify(actual, null, 2) + '\n')
        return
      }
      const expected = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, Golden>
      expect(actual).toEqual(expected)
    },
    // Four full bot playthroughs — well past vitest's 5s default on CI runners.
    120_000,
  )
})

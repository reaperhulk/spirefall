import { describe, expect, it } from 'vitest'
import { VICTORY_WAVE } from '../../data/content'
import { playProgression } from '../autoplay'
import { BOTS } from '../bots'
import { DEFAULT_BUY_PRIORITY } from '../scenarios'
import { yieldBetweenTests } from './balanceShared'

// The 22-run reference career and the active pilot. See balanceShared.ts.
describe('balance envelope: reference career', () => {
  yieldBetweenTests()

  it('a longer reference career wins while active mastery can win much earlier', () => {
    // 22 runs, not 18: the transformative tier diluted the relic pool (30
    // relics, several comp-dependent), which stretched the reference bot's
    // first win from run ~15 to run ~20. Humans adapt comps around drawn
    // relics harder than the bot's lean does — this is the reference floor.
    const { history } = playProgression(22, 'career', BOTS.balanced, DEFAULT_BUY_PRIORITY)
    expect(history.some((h) => h.outcome === 'victory')).toBe(true)
    // Income grows with progress (rules 6 depth pay + frontier bonus). One
    // career's ratio is mostly luck: 12 careers ranged from 1.8x to 4.7x,
    // pooling to 2.9x under both rules 8 and rules 9. So four careers are
    // pooled here. The flat 15/wave pay this replaced managed 1.75x.
    const careers = [history, ...['c1', 'c2', 'c3'].map((seed) => playProgression(22, seed, BOTS.balanced, DEFAULT_BUY_PRIORITY).history)]
    // The first win takes real investment. One career can be dealt its win
    // early (relics decide runs), so this too reads all four: eight careers
    // measured 13–20 with a median of 18 before the rules-11 relics, 6–19 with
    // a median of 18 after.
    const firstWins = careers.map((c) => c.findIndex((h) => h.outcome === 'victory') + 1).sort((a, b) => a - b)
    expect(firstWins[0], 'every career gets there').toBeGreaterThan(0)
    expect(firstWins.filter((run) => run < 8).length).toBeLessThanOrEqual(1)
    expect(firstWins[1]! + firstWins[2]!).toBeGreaterThanOrEqual(2 * 12)
    const income = (from: number, to: number) => careers.flatMap((c) => c.slice(from, to)).reduce((sum, h) => sum + h.sparks, 0)
    expect(income(17, 22)).toBeGreaterThanOrEqual(2.4 * income(1, 6))
    // Winning never makes you lose: the Crucible is chosen, not forced, so the
    // runs after a first win stay near the victory line. Each career's mean is
    // read, 21.7–23.3 here; under the forced Crucible the old career slid 23,
    // 21, 20, 18, a mean of 20.5.
    for (const c of careers) {
      const after = c.slice(c.findIndex((h) => h.outcome === 'victory') + 1)
      expect(after.reduce((sum, h) => sum + h.wavesCleared, 0)).toBeGreaterThanOrEqual((VICTORY_WAVE - 3) * after.length)
    }
    // Guardian milestones accelerate earned progress. The active reference
    // now wins on run 6; welcome this skill ceiling instead of nerfing it.
    const active = playProgression(8, 'career', BOTS.active, DEFAULT_BUY_PRIORITY)
    expect(active.history.some(h => h.outcome === 'victory')).toBe(true)
  }, 600_000)
})

import { describe, expect, it } from 'vitest'
import { VICTORY_WAVE } from '../../data/content'
import { createRun } from '../../engine/meta'
import { autoplay, playProgression } from '../autoplay'
import { BOTS } from '../bots'
import { DEFAULT_BUY_PRIORITY, richMeta } from '../scenarios'
import { play, SEEDS, yieldBetweenTests } from './balanceShared'

// Single runs and short careers: see balanceShared.ts for the contract.
describe('balance envelope', () => {
  yieldBetweenTests()

  it('an afk player is overrun almost immediately — and zero effort pays zero sparks', () => {
    for (const seed of SEEDS) {
      const state = play(seed, 'afk')
      expect(state.phase).toBe('defeat')
      expect(state.wavesCleared, seed).toBeLessThanOrEqual(1) // the horde forgives nothing
      // Sparks pay for progress only; doing literally nothing earns nothing.
      expect(state.sparksEarned, seed).toBe(0)
      // Dying while afk is near-instant in real time: under 45 sim-seconds.
      expect(state.tick, seed).toBeLessThan(45 * 30)
    }
  }, 60_000)

  it('the verbs are worth playing: active hands beat the same build left alone', () => {
    // The gap this pins is the blind spot the envelope had until 2026-07.
    // `balanced` — the reference every other assertion here is written
    // against — uses NO active-play verb: no overcharge, no execute, no beam,
    // no boon. The active layer shipped after this curve was calibrated, so
    // the yardstick could not see the power it added, and the contract's
    // "a win costs ~20k" quietly described a player who ignores half the
    // verbs the game teaches.
    //
    // Measured: active runs 3-5 waves deeper at every budget, and WINS at
    // 14k where the passive reference does not. That is a real skill ceiling
    // and it is fine that it exists — what is not fine is measuring the game
    // without it. Pinned so it cannot drift unnoticed in either direction:
    // if the verbs stop mattering, or start deciding runs outright, this
    // test is where it shows up.
    for (const seed of SEEDS) {
      const passive = play(seed, 'balanced', richMeta(14_000))
      const active = play(seed, 'active', richMeta(14_000))
      expect(active.wavesCleared, `${seed}: active play must reach further`).toBeGreaterThan(passive.wavesCleared)
      // ...but the verbs are a ceiling, not a replacement for investment: a
      // 14k active run must not run away to endless depths.
      expect(active.wavesCleared, `${seed}: active play must not trivialize the curve`).toBeLessThan(VICTORY_WAVE + 4)
    }
  }, 240_000)

  it('a permanent purchase never makes runs worse: Ashen Road at max is not a trap', () => {
    // Ashen Road was a TRAP node. Measured at 20k sparks across 4 biomes x 4
    // seeds: level 0 won 10/16, level 5 won 1/16. Ten thousand sparks of
    // permanent, unrefundable purchase to cut your win rate by 90%.
    //
    // The cause was not gold — tripling the catch-up bankroll moved the win
    // rate not at all. It was the relic offers the skipped waves swallowed:
    // handing those back took level 5 from 1/16 to 4/16 passive and 2/16 to
    // 11/16 active. Some residual cost remains at the deepest levels and is
    // legitimate — you traded ten waves of tier-ups and enhancements for the
    // time saved — but it must be a cost, not a cliff.
    //
    // Asserted on AVERAGE depth rather than win count: wins are a threshold
    // and swing several runs on noise, while the mean is stable. If a future
    // node (or a change to this one) starts making accounts weaker, the whole
    // point of an incremental has broken and this is where it surfaces.
    for (const bot of ['balanced', 'active'] as const) {
      const depth = (skip: number): number => {
        let total = 0
        for (const seed of SEEDS) {
          const meta = richMeta(20_000)
          meta.upgrades['wave_skip'] = skip
          total += play(seed, bot, meta).wavesCleared
        }
        return total / SEEDS.length
      }
      const none = depth(0)
      const max = depth(5)
      expect(max, `${bot}: buying Ashen Road to max must not collapse depth (${none} -> ${max})`).toBeGreaterThan(
        none - 2,
      )
    }
  }, 300_000)

  it('playing well beats not playing: greedy > afk on every seed', () => {
    for (const seed of SEEDS) {
      const afk = play(seed, 'afk')
      const greedy = play(seed, 'greedy')
      expect(greedy.wavesCleared, seed).toBeGreaterThan(afk.wavesCleared)
    }
  }, 120_000)

  it('a fresh run dies fast to heavy leaks — the spire is paper until you invest', () => {
    for (const seed of SEEDS) {
      const state = play(seed, 'balanced')
      expect(state.phase, seed).toBe('defeat')
      expect(state.wavesCleared, seed).toBeGreaterThanOrEqual(2)
      expect(state.wavesCleared, seed).toBeLessThanOrEqual(12) // nearly all the game still ahead
      expect(state.wavesCleared, seed).toBeLessThan(VICTORY_WAVE)
      // The first-run loop is very tight: under 4 minutes of sim time at 1x.
      expect(state.tick, seed).toBeLessThan(4 * 60 * 30)
    }
  }, 240_000)

  it('sparks buy real power: a banked-up account outlasts a fresh one', () => {
    let strictlyBetter = 0
    for (const seed of SEEDS) {
      const fresh = play(seed, 'balanced')
      const rich = play(seed, 'balanced', richMeta(5000))
      expect(rich.wavesCleared, seed).toBeGreaterThanOrEqual(fresh.wavesCleared)
      if (rich.wavesCleared > fresh.wavesCleared) strictlyBetter += 1
    }
    expect(strictlyBetter).toBeGreaterThanOrEqual(2)
  }, 240_000)

  it('meta power is monotonic: each spark tier reaches further', () => {
    const fresh = play('alpha', 'balanced')
    const mid = play('alpha', 'balanced', richMeta(3000))
    const deep = play('alpha', 'balanced', richMeta(20_000))
    // Margins re-derived for the consolidation rebalance: tankier-but-fewer
    // enemies are kindest at ZERO meta (fresh alpha reached 11), so the
    // fresh→mid gap on this seed compressed to a tie — 'sparks buy real
    // power' still proves rich > fresh across seeds — while the end-to-end
    // ladder stays wide (11 → 11 → victory at 24 at re-derivation).
    expect(mid.wavesCleared).toBeGreaterThanOrEqual(fresh.wavesCleared)
    expect(deep.wavesCleared).toBeGreaterThanOrEqual(mid.wavesCleared)
    expect(deep.wavesCleared).toBeGreaterThan(fresh.wavesCleared + 8)
  }, 240_000)

  it('the grind pays off: a deep Spire Tree can actually win', () => {
    const meta = richMeta(60_000)
    let victories = 0
    for (const seed of ['alpha', 'beta', 'gamma', 'delta']) {
      const state = play(seed, 'balanced', meta)
      if (state.phase === 'victory') victories += 1
    }
    expect(victories).toBeGreaterThanOrEqual(2)
  }, 240_000)

  it('mono-tower cheese loses: arrow spam with a deep tree cannot win', () => {
    // A playtester once won with nothing but arrows plus Honed Arsenal.
    // Scaling shieldbearer shields exist to kill that: late shields shrug
    // off rapid-fire chip damage, so a composition without piercing or
    // heavy hits stalls out short of the victory wave.
    const meta = richMeta(20_000)
    for (const seed of ['alpha', 'beta', 'gamma', 'delta']) {
      const arrows = play(seed, 'arrowOnly', meta)
      expect(arrows.phase, seed).toBe('defeat')
      expect(arrows.wavesCleared, seed).toBeLessThan(VICTORY_WAVE)
      // And a mixed composition is at least as good at identical investment.
      const mixed = play(seed, 'balanced', meta)
      expect(mixed.wavesCleared, seed).toBeGreaterThanOrEqual(arrows.wavesCleared)
    }
  }, 300_000)

  it('a six-run career climbs steadily but has NOT won yet — the grind is real', () => {
    const { history, meta } = playProgression(6, 'career', BOTS.balanced, DEFAULT_BUY_PRIORITY)
    const first = history[0]!.wavesCleared
    const bestLate = Math.max(...history.slice(3).map((h) => h.wavesCleared))
    expect(bestLate).toBeGreaterThanOrEqual(first + 5) // visible progression...
    // ...but no early victory. One lucky draw in four careers is luck, two is
    // a curve that has moved.
    const careers = [history, ...['c1', 'c2', 'c3'].map((seed) => playProgression(6, seed, BOTS.balanced, DEFAULT_BUY_PRIORITY).history)]
    expect(careers.filter((c) => c.some((h) => h.outcome === 'victory')).length).toBeLessThanOrEqual(1)
    expect(meta.totalSparks).toBeGreaterThan(800)
    expect(meta.runs).toBe(6)
    // Every single run ended — the loop always closes.
    for (const h of history) expect(h.sparks).toBeGreaterThan(0)
  }, 300_000)

  it('biome envelope: every biome plays inside the verdant band', () => {
    // Measured at introduction (mid meta 3000: all biomes 11–14 waves;
    // deep meta 20k: verdant/frostfen 3-of-4 wins, emberwaste/highlands
    // 2-of-4 — late biomes correctly a touch harder). This pins the SHAPE:
    // no biome drifts far from the verdant reference at mid meta, and the
    // deep tree still wins on every biome somewhere.
    const meta = richMeta(3000)
    const verdant = ['alpha', 'beta'].map((seed) => autoplay(createRun(meta, seed, 'verdant'), BOTS.balanced, 800_000).state.wavesCleared)
    for (const biome of ['frostfen', 'emberwaste', 'highlands', 'riftlands', 'shore', 'barrows'] as const) {
      ;['alpha', 'beta'].forEach((seed, i) => {
        const waves = autoplay(createRun(meta, seed, biome), BOTS.balanced, 800_000).state.wavesCleared
        expect(Math.abs(waves - verdant[i]!), `${biome}/${seed} drifted from verdant`).toBeLessThanOrEqual(4)
      })
    }
    const deep = richMeta(20_000)
    let wins = 0
    for (const biome of ['frostfen', 'emberwaste', 'highlands', 'riftlands', 'shore', 'barrows'] as const) {
      const won = ['alpha', 'beta', 'gamma', 'b0', 'b1', 'b2'].filter(
        (seed) => autoplay(createRun(deep, seed, biome), BOTS.balanced, 800_000).state.phase === 'victory',
      ).length
      expect(won, `a deep tree must still win on ${biome}`).toBeGreaterThan(0)
      wins += won
    }
    // Two seeds a biome was a coin tossed twice: sixteen seeds measured 6 to 11
    // wins a biome, 54 of 96 under rules 14 and 50 of 96 with formations. The
    // pool is what says whether a deep tree is worth its price.
    expect(wins, 'a deep tree wins about half its runs').toBeGreaterThanOrEqual(9)
  }, 600_000)
})

import { describe, expect, it } from 'vitest'
import { createMeta, createRun } from '../../engine/meta'
import { seasonedMeta } from '../scenarios'
import { deriveStream } from '../../engine/rng'
import { autoplay, spendSparks } from '../autoplay'
import { VICTORY_WAVE } from '../../data/content'
import {
  BREAKING_VICTORY_BUDGET,
  DESCEND_ELITES,
  DESCEND_SCORE_SLACK,
  calibrateFindings,
  classify,
  type FuzzFinding,
  fuzzBuilds,
  fuzzBuildsSteps,
  overperformanceThreshold,
  selectDescent,
} from '../fuzz'
import { makePolicyBot, mutateGenome, type PolicyGenome, randomGenome } from '../policy'

// The build fuzzer hunts for strategies that break the difficulty curve.
// The CI sweep here is deliberately small (deterministic, ~30 runs); crank
// it with `npm run fuzz:builds` for a deep search. A red sweep means a
// genome printed above it wins far cheaper than the curve allows — fix the
// balance, then consider pinning that genome as a named bot.

// Drive a sweep to completion, yielding the event loop between simulations.
// The deep hunt is minutes of straight-line work, and a Vitest worker that
// never yields cannot answer its reporter: birpc times out at a hardcoded
// 60s and the run dies with `Timeout calling "onTaskUpdate"` — exit 1 with
// every test green, which is exactly how the deep-fuzz job failed. One
// macrotask per run is enough for the worker to drain its message port, and
// costs ~1ms against a run that takes ~200ms.
async function drainBreathing<T>(steps: Generator<unknown, T, void>): Promise<T> {
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

describe('build fuzzer', () => {
  it('genome generation and mutation are deterministic from the seed', () => {
    const a = randomGenome(deriveStream('fuzz-det', 'build-fuzz'))
    const b = randomGenome(deriveStream('fuzz-det', 'build-fuzz'))
    expect(a.genome).toEqual(b.genome)
    const ma = mutateGenome(a.rng, a.genome)
    const mb = mutateGenome(b.rng, b.genome)
    expect(ma.genome).toEqual(mb.genome)
  })

  it('breathing between runs cannot change the hunt: stepped == blocking', async () => {
    const opts = { fuzzSeed: 'step-equiv', budgets: [0], seeds: ['alpha'], population: 2, generations: 1 }

    // Every simulation gets its own yield, so the longest the caller's thread
    // is held is ONE bot run — this is the property the deep-fuzz job needs, so
    // pin the granularity, not just the total.
    const gen = fuzzBuildsSteps(opts)
    let yields = 0
    let stepped
    for (;;) {
      const step = gen.next()
      if (step.done) {
        stepped = step.value
        break
      }
      yields++
    }
    expect(yields).toBe(3) // 1 balanced reference + 2 population members × 1 seed

    expect(stepped).toEqual(fuzzBuilds(opts))
  }, 60_000)

  it('the descent picks near-winners only, strongest first', () => {
    // The hunt used to search each budget from a fresh population, so a
    // build found at 14k was never tried at 8k and the sweep could report a
    // comfortable "best 23 waves at 8000" while a known build won there.
    // The descent closes that, and this pins WHICH builds it bothers with:
    // a run that died at wave 12 says nothing by dying at wave 9 for less,
    // but a winner's true price is exactly what we do not know yet.
    const g = (marker: string): PolicyGenome => ({ marker }) as unknown as PolicyGenome
    const picked = selectDescent([
      { genome: g('died-early'), score: 12 },
      { genome: g('won'), score: VICTORY_WAVE },
      { genome: g('near-miss'), score: VICTORY_WAVE - DESCEND_SCORE_SLACK },
      { genome: g('just-outside'), score: VICTORY_WAVE - DESCEND_SCORE_SLACK - 1 },
      { genome: g('deep-endless'), score: VICTORY_WAVE + 4 },
      { genome: g('also-won'), score: VICTORY_WAVE + 1 },
    ])
    expect(picked.map((p) => (p as unknown as { marker: string }).marker)).toEqual([
      'deep-endless',
      'also-won',
      'won',
    ])
    expect(picked).toHaveLength(DESCEND_ELITES)
    expect(selectDescent([{ genome: g('nobody-close'), score: 10 }])).toEqual([])
  })

  it('policy bots are pure functions of state', () => {
    const { genome } = randomGenome(deriveStream('fuzz-pure', 'build-fuzz'))
    const bot = makePolicyBot(genome)
    const run = createRun(createMeta(), 'policy-pure')
    expect(bot(run)).toEqual(bot(run))
  })

  it('mutation actually reaches every breadth axis', () => {
    // Chain mutations and require each new gene axis to move at least once
    // — a slot that can never fire silently narrows the search space.
    let { genome, rng } = randomGenome(deriveStream('fuzz-axes', 'build-fuzz'))
    const seen = { placement: false, spec: false, targeting: false, focus: false, doctrine:false, relicFocus:false }
    for (let i = 0; i < 300; i++) {
      const m = mutateGenome(rng, genome)
      if (m.genome.doctrine !== genome.doctrine) seen.doctrine = true
      if (m.genome.focusRelics !== genome.focusRelics) seen.relicFocus = true
      if (m.genome.placement !== genome.placement) seen.placement = true
      if (JSON.stringify(m.genome.specByType) !== JSON.stringify(genome.specByType)) seen.spec = true
      if (JSON.stringify(m.genome.targetingByType) !== JSON.stringify(genome.targetingByType)) seen.targeting = true
      if (m.genome.enhanceFocus !== genome.enhanceFocus) seen.focus = true
      genome = m.genome
      rng = m.rng
    }
    expect(seen).toEqual({ placement: true, spec: true, targeting: true, focus: true, doctrine:true, relicFocus:true })
  })

  it('the policy searches doctrine selection and paid family drafts while old genomes stay unchanged', () => {
    const {genome} = randomGenome(deriveStream('doctrine-policy','build-fuzz'))
    const state = createRun(createMeta(),'policy-doctrine')
    state.wave = 5; state.gold = 1000
    state.relicOffer = ['keen_sights','field_medicine','deep_pockets']
    const bot = makePolicyBot({...genome,doctrine:'storm',focusRelics:true})
    expect(bot(state)).toEqual([{type:'choose_doctrine',doctrine:'storm'}])
    state.doctrine = 'storm'
    expect(bot(state)).toEqual([{type:'reroll_relic',focus:'storm'}])
    const legacy = {...genome}; delete legacy.doctrine; delete legacy.focusRelics
    expect(makePolicyBot(legacy)(state)).not.toContainEqual({type:'reroll_relic',focus:'storm'})
  })

  it('the oracle classifies runs against the curve contract', () => {
    const win = { wavesCleared: 24, outcome: 'victory' as const, seed: 'x' }
    // The boundary sits BELOW intended active play's measured floor (5000 —
    // see BREAKING_VICTORY_BUDGET); 6500-14000 wins are the expert ceiling
    // and belong on the warning channel, not the failure one.
    expect(classify(win, 5_000, 20)?.severity).toBe('breaking') // cheap win = broken build
    expect(classify(win, 8_000, 20)?.severity).toBe('warning') // intended play wins at 6500
    expect(classify(win, 14_000, 20)?.severity).toBe('warning') // suspiciously cheap
    expect(classify(win, 20_000, 20)).toBeNull() // a 20k win is the intended curve
    expect(classify({ wavesCleared: 36, outcome: 'defeat', seed: 'x' }, 20_000, 27)?.reason).toMatch(/endless/)
    expect(classify({ wavesCleared: 26, outcome: 'defeat', seed: 'x' }, 5_000, 17)?.reason).toMatch(/reference/)
    expect(classify({ wavesCleared: 18, outcome: 'defeat', seed: 'x' }, 5_000, 17)).toBeNull() // near the reference is fine
  })

  it('overperformance asks the same question at both ends of the curve', () => {
    // Shallow reference: the absolute floor binds, so a fresh-account build
    // has to genuinely run away with it (not just clear a couple more).
    expect(overperformanceThreshold(9)).toBe(15)
    // Deep reference: the ratio binds. The old flat +7 would have warned at
    // 27 over a 20-wave reference — a third better than intended play, which
    // is ordinary build variance, not a curve break.
    expect(overperformanceThreshold(20)).toBe(30)
    expect(classify({ wavesCleared: 27, outcome: 'defeat', seed: 'x' }, 20_000, 20)).toBeNull()

    // Doubling intended play still warns, and says by how much so findings
    // can be ranked instead of skimmed.
    const doubled = classify({ wavesCleared: 18, outcome: 'defeat', seed: 'x' }, 0, 9)
    expect(doubled?.severity).toBe('warning')
    expect(doubled?.reason).toMatch(/2\.0x intended play/)
  })

  it('calibration: occasional specialist wins are welcome; four-seed dominance still fails', () => {
    const g1 = { marker: 'lucky' } as unknown as PolicyGenome
    const g2 = { marker: 'robust' } as unknown as PolicyGenome
    const finding = (genome: PolicyGenome, seed: string): FuzzFinding => ({
      severity: 'breaking',
      reason: 'victory at 5000 sparks — the curve says a win costs ~20k',
      budget: 5000,
      seed,
      wavesCleared: 24,
      outcome: 'victory',
      referenceWaves: 17,
      genome,
    })
    const findings = [finding(g1, 'gamma'), ...['alpha','beta','delta','epsilon'].map(seed => finding(g2, seed))]
    calibrateFindings(findings)
    expect(findings[0]!.severity).toBe('warning') // one lucky seed — dice, not strategy
    expect(findings[0]!.reason).toMatch(/limited-seed/)
    expect(findings[1]!.severity).toBe('breaking') // converts on four seeds — a dominant strategy
    expect(findings[2]!.severity).toBe('breaking')
  })

  it('calibration: independent single-seed wins at one budget mean the BUDGET is soft', () => {
    // The blind spot the 2026-07 hunt fell into: two unrelated builds each
    // won at 5k on a seed of their own, and the per-genome rule waved both
    // through as dice. Two dice landing the same way is a loaded table.
    const finding = (genome: Partial<PolicyGenome>, seed: string): FuzzFinding => ({
      severity: 'breaking',
      reason: 'victory at 5000 sparks — the curve says a win costs ~20k',
      budget: 5000,
      seed,
      wavesCleared: 24,
      outcome: 'victory',
      referenceWaves: 15,
      genome: genome as PolicyGenome,
    })
    // Two genuinely unrelated builds: a beam-carried frost maze and a cannon
    // wall, far apart on every axis that matters.
    const beamCarry = {
      earlyType: 'frost',
      placement: 'mesaFirst',
      beamPolicy: 'lead',
      enhanceStrategy: 'mint',
    } as Partial<PolicyGenome>
    const cannonWall = {
      earlyType: 'cannon',
      placement: 'spireChoke',
      beamPolicy: 'never',
      enhanceStrategy: 'frost',
    } as Partial<PolicyGenome>

    const independent = [finding(beamCarry, 'alpha'), finding(cannonWall, 'delta'), finding(beamCarry, 'beta'), finding(cannonWall, 'epsilon')]
    calibrateFindings(independent)
    expect(independent.map((f) => f.severity)).toEqual(['breaking', 'breaking', 'breaking', 'breaking'])
    expect(independent[0]!.reason).toMatch(/BUDGET is soft/)

    // Still dice when it is one genome, or when the wins pile onto a single
    // soft seed — neither says the budget is reachable.
    const oneGenome = [finding(beamCarry, 'alpha')]
    calibrateFindings(oneGenome)
    expect(oneGenome[0]!.severity).toBe('warning')

    const oneSeed = [finding(beamCarry, 'alpha'), finding(cannonWall, 'alpha')]
    calibrateFindings(oneSeed)
    expect(oneSeed.map((f) => f.severity)).toEqual(['warning', 'warning'])

    // And — the trap this rule fell into — SIBLINGS are not independent.
    // The search breeds by mutating an elite one gene at a time, so a winner
    // and its child are different genomes by construction. Counting those as
    // two discoveries would let a single lineage escalate itself.
    const child = { ...beamCarry, placement: 'pathAdjacent' as const } as Partial<PolicyGenome> // one gene from its parent
    const lineage = [finding(beamCarry, 'alpha'), finding(child, 'delta')]
    calibrateFindings(lineage)
    expect(lineage.map((f) => f.severity)).toEqual(['warning', 'warning'])
  })

  // Pinned find from the 2026-07 deep hunt: an all-offense account (Honed
  // Arsenal first, zero spire HP) that tanked waves 20–24 on a 10-HP spire
  // by spamming mid-wave repairs — victory at 5k sparks against a ~20k
  // curve. The per-wave repair-cast cap is what kills it; this pin keeps it
  // dead. If this test goes red, the repair economy has reopened.
  const HONED_ALLIN: PolicyGenome = {
    ratio: { arrow: 4, cannon: 6, frost: 0, tesla: 2, sniper: 2, mint: 1, beacon: 1, lance: 0 },
    earlyType: 'arrow',
    upgradeAtTowers: 8,
    targetBase: 6,
    targetPerWave: 1,
    targetMax: 16,
    enhanceStrategy: 'tesla',
    repairDeficit: 2,
    repairMinGold: 180,
    waveRepairPct: 30,
    specChoice: 0,
    relicPriority: [
      'longsight', 'piercing_arrows', 'stoneskin', 'overclock', 'keen_sights', 'fortune_idol',
      'executioners_seal', 'glass_cannon', 'overcharge', 'colossus', 'quickdraw', 'deep_pockets',
      'mint_condition', 'heavy_powder', 'bounty_banner', 'field_medicine', 'winters_grip',
      'spark_siphon', 'echo_chamber', 'golden_touch',
    ],
    metaPriority: [
      'tower_damage', 'unlock_tesla', 'unlock_mint', 'unlock_bulwark', 'crit_chance', 'wave_skip',
      'unlock_beacon', 'gold_income', 'spire_hp', 'spark_gain', 'unlock_gold_rush', 'starting_gold',
    ],
  }

  it('pinned find: the Honed-Arsenal all-in cannot win cheap anymore', () => {
    const bot = makePolicyBot(HONED_ALLIN)
    for (const budget of [5000, 8000]) {
      for (const seed of ['alpha', 'gamma']) {
        const meta = spendSparks(seasonedMeta(budget), HONED_ALLIN.metaPriority)
        const { state } = autoplay(createRun(meta, seed), bot, 120_000)
        expect(state.phase, `${seed} @ ${budget} sparks`).toBe('defeat')
      }
    }
  }, 300_000)

  // Closing-matrix find (2026-07, iteration 82): a cannon-heavy spireChoke
  // comp surviving to wave 22 vs the 15-wave reference at 5k on emberwaste
  // gamma. Ablation proved the lance (and Duelist's Oath) irrelevant — 22
  // waves with or without — so this is comp + seed geometry, a WARNING-class
  // spark-efficiency corner, not a break. The pin holds the line that
  // matters: if this genome ever converts its depth into a WIN at these
  // budgets, the curve has genuinely opened.
  const EMBER_CHOKE: PolicyGenome = {"ratio":{"arrow":7,"cannon":8,"frost":2,"tesla":1,"sniper":2,"mint":2,"beacon":0,"lance":4},"earlyType":"arrow","upgradeAtTowers":5,"targetBase":6,"targetPerWave":1,"targetMax":17,"enhanceStrategy":"cheapest","repairDeficit":4,"repairMinGold":240,"waveRepairPct":10,"specChoice":1,"relicPriority":["spark_siphon","cinder_shells","colossus","golden_ledger","piercing_arrows","overcharge","ricochet_strings","shatter","deep_pockets","quickdraw","bounty_banner","longsight","winters_grip","echo_chamber","prism_lens","stoneskin","golden_touch","shatterheart","executioners_seal","deadeye_sigil","keen_sights","fortune_idol","storm_coils","glass_cannon","heavy_powder","field_medicine","last_stand","overclock","mint_condition","soul_harvest","duelists_oath"],"metaPriority":["starting_gold","tower_damage","spark_gain","unlock_beacon","unlock_lance","crit_chance","gold_income","unlock_gold_rush","wave_skip","spire_hp","unlock_mint","unlock_bulwark","unlock_tesla"],"placement":"spireChoke","specByType":{"arrow":1,"cannon":0,"frost":1,"tesla":0,"sniper":0,"mint":1,"beacon":0,"lance":1},"enhanceFocus":"focus","targetingByType":{"arrow":"strongest","cannon":"strongest","frost":"weakest","tesla":"weakest","sniper":"strongest","mint":"first","lance":"first"}} as PolicyGenome

  it('closing-matrix find: the Ember-Choke depth corner never converts to a cheap win', () => {
    const bot = makePolicyBot(EMBER_CHOKE)
    for (const budget of [5000, 8000]) {
      const meta = spendSparks(seasonedMeta(budget), EMBER_CHOKE.metaPriority)
      const { state } = autoplay(createRun(meta, 'gamma', 'emberwaste'), bot, 150_000)
      expect(state.phase, `emberwaste gamma @ ${budget} sparks`).toBe('defeat')
    }
  }, 300_000)

  // First scheduled CI deep-hunt find (2026-07, iteration 98): a broad
  // tier-3 cannon/sniper line (volley arrows early, breakers + executors
  // behind a lengthened maze) converting 21–23-wave depth into WINS at 5k
  // sparks on one lucky seed per biome. Every ablation survived — no lance,
  // no oath, no single relic, any placement — and every HP wall steep
  // enough to seal the lucky-seed wins also broke the intended deep-tree
  // path (frostfen at 20k). Verdict: play quality + seed luck, not a curve
  // hole — the oracle now demotes single-seed cheap wins to warnings
  // (calibrateFindings). This pin holds the line that matters: the comp
  // must never convert at 8k on the very combos where it stole 5k wins —
  // if it does, the curve has genuinely opened, luck excuse void.
  const CANNON_WALL: PolicyGenome = {"ratio":{"arrow":0,"cannon":8,"frost":2,"tesla":0,"sniper":7,"mint":2,"beacon":3,"lance":5},"earlyType":"arrow","upgradeAtTowers":6,"targetBase":6,"targetPerWave":1,"targetMax":23,"enhanceStrategy":"cannon","repairDeficit":3,"repairMinGold":270,"waveRepairPct":0,"specChoice":0,"relicPriority":["last_stand","longsight","quickdraw","spark_siphon","cinder_shells","golden_ledger","duelists_oath","deadeye_sigil","stoneskin","overcharge","bounty_banner","mint_condition","piercing_arrows","keen_sights","storm_coils","overclock","golden_touch","ricochet_strings","shatterheart","field_medicine","shatter","fortune_idol","echo_chamber","heavy_powder","prism_lens","deep_pockets","winters_grip","soul_harvest","colossus","executioners_seal","glass_cannon"],"metaPriority":["unlock_tesla","unlock_beacon","tower_damage","unlock_gold_rush","gold_income","spire_hp","wave_skip","unlock_mint","spark_gain","crit_chance","starting_gold","unlock_lance","unlock_bulwark"],"placement":"mazeLengthen","specByType":{"arrow":0,"cannon":1,"frost":1,"tesla":0,"sniper":0,"mint":1,"beacon":0,"lance":1},"enhanceFocus":"focus","targetingByType":{"cannon":"last","frost":"last","sniper":"elites","mint":"last","beacon":"elites","lance":"last"}} as PolicyGenome

  it('CI-hunt find: the cannon/sniper wall comp cannot win cheap anymore', () => {
    const bot = makePolicyBot(CANNON_WALL)
    const combos: [number, 'verdant' | 'frostfen', string][] = [
      [8000, 'verdant', 'gamma'],
      [8000, 'frostfen', 'delta'],
    ]
    for (const [budget, biome, seed] of combos) {
      const meta = spendSparks(seasonedMeta(budget), CANNON_WALL.metaPriority)
      const { state } = autoplay(createRun(meta, seed, biome), bot, 150_000)
      expect(state.phase, `${biome} ${seed} @ ${budget} sparks`).toBe('defeat')
    }
  }, 600_000)

  // Emberbound Crews (2026-07) raises the mid-wave repair cap to 3 — the
  // very cap that killed this exploit. Prove the node priced out the tank:
  // the same all-in genome with MAX crews must still lose every cheap run.
  it('Emberbound Crews at max does not resurrect the repair-tank win', () => {
    const bot = makePolicyBot(HONED_ALLIN)
    for (const budget of [5000, 8000]) {
      for (const seed of ['alpha', 'gamma']) {
        const meta = spendSparks(
          { ...seasonedMeta(budget), emberUpgrades: { ember_crews: 2 } },
          HONED_ALLIN.metaPriority,
        )
        const { state } = autoplay(createRun(meta, seed), bot, 120_000)
        expect(state.phase, `${seed} @ ${budget} sparks + max crews`).toBe('defeat')
      }
    }
  }, 300_000)

  // Second pinned find (2026-07, iteration-50 deep hunt): a mint-heavy
  // economy comp riding Bounty Banner (+1 gold per kill — linear in the
  // horde's body count) plus Glass Cannon into 5k/8k victories on beta and
  // gamma. Bounty Banner now pays on every SECOND kill and Glass Cannon
  // costs 40% max HP; those kill every 5k win. One razor-thin 8k win on
  // beta survives all reasonable relic tuning — it is build-order
  // optimality, not a relic exploit — so this pin holds the line exactly
  // there: any 5k win, or any 8k win beyond beta, is a regression.
  const BOUNTY_ECONOMY: PolicyGenome = {
    ratio: { arrow: 7, cannon: 6, frost: 5, tesla: 1, sniper: 7, mint: 8, beacon: 0, lance: 0 },
    earlyType: 'arrow',
    upgradeAtTowers: 6,
    targetBase: 2,
    targetPerWave: 1,
    targetMax: 21,
    enhanceStrategy: 'frost',
    repairDeficit: 2,
    repairMinGold: 170,
    waveRepairPct: 70,
    specChoice: 1,
    relicPriority: [
      'bounty_banner', 'glass_cannon', 'echo_chamber', 'last_stand', 'deep_pockets', 'stoneskin',
      'spark_siphon', 'soul_harvest', 'colossus', 'fortune_idol', 'shatter', 'keen_sights',
      'mint_condition', 'piercing_arrows', 'executioners_seal', 'quickdraw', 'overclock', 'longsight',
      'field_medicine', 'winters_grip', 'overcharge', 'golden_touch', 'heavy_powder',
    ],
    metaPriority: [
      'tower_damage', 'unlock_tesla', 'unlock_bulwark', 'gold_income', 'spire_hp', 'wave_skip',
      'unlock_gold_rush', 'unlock_beacon', 'unlock_mint', 'spark_gain', 'starting_gold', 'crit_chance',
    ],
  }

  it('pinned find: the Bounty-Banner economy comp stays contained', () => {
    const bot = makePolicyBot(BOUNTY_ECONOMY)
    const play = (budget: number, seed: string) => {
      const meta = spendSparks(seasonedMeta(budget), BOUNTY_ECONOMY.metaPriority)
      return autoplay(createRun(meta, seed), bot, 120_000).state
    }
    for (const seed of ['alpha', 'beta', 'gamma', 'delta']) {
      expect(play(5000, seed).phase, `${seed} @ 5000`).toBe('defeat')
    }
    for (const seed of ['alpha', 'gamma', 'delta']) {
      expect(play(8000, seed).phase, `${seed} @ 8000`).toBe('defeat')
    }
  }, 600_000)

  // Third pinned find (2026-07, the specialization hunt): a cannon-8/frost-7
  // comp riding Mortar + Blizzard — massed blizzard frosts perma-slowed the
  // whole field while widened mortar shells cleared it, winning at 8k on
  // gamma. Killed by the blizzard splash-duration haircut (50%) and the
  // mortar damage trim (140 -> 125). This pin holds that line.
  const MORTAR_BLIZZARD: PolicyGenome = {
    ratio: { arrow: 1, cannon: 8, frost: 7, tesla: 3, sniper: 4, mint: 3, beacon: 1, lance: 0 },
    earlyType: 'arrow',
    upgradeAtTowers: 7,
    targetBase: 7,
    targetPerWave: 2,
    targetMax: 12,
    enhanceStrategy: 'tesla',
    repairDeficit: 4,
    repairMinGold: 360,
    waveRepairPct: 40,
    specChoice: 0,
    relicPriority: [
      'glass_cannon', 'prism_lens', 'echo_chamber', 'quickdraw', 'shatter', 'heavy_powder',
      'soul_harvest', 'ricochet_strings', 'deadeye_sigil', 'deep_pockets', 'keen_sights', 'colossus',
      'fortune_idol', 'golden_ledger', 'last_stand', 'cinder_shells', 'bounty_banner', 'storm_coils',
      'winters_grip', 'mint_condition', 'overcharge', 'shatterheart', 'overclock', 'spark_siphon',
      'executioners_seal', 'golden_touch', 'field_medicine', 'longsight', 'piercing_arrows', 'stoneskin',
    ],
    metaPriority: [
      'tower_damage', 'unlock_gold_rush', 'gold_income', 'crit_chance', 'unlock_tesla', 'spire_hp',
      'starting_gold', 'wave_skip', 'unlock_mint', 'unlock_beacon', 'spark_gain', 'unlock_bulwark',
    ],
  }

  it('pinned find: the Mortar-Blizzard lockdown comp stays contained', () => {
    const bot = makePolicyBot(MORTAR_BLIZZARD)
    for (const seed of ['alpha', 'gamma']) {
      const meta = spendSparks(seasonedMeta(8000), MORTAR_BLIZZARD.metaPriority)
      const { state } = autoplay(createRun(meta, seed), bot, 120_000)
      expect(state.phase, `${seed} @ 8000 sparks`).toBe('defeat')
    }
  }, 300_000)

  // Fourth pinned find (2026-07, the first BIOME hunt): a mazeLengthen
  // sniper/arrow comp on Ember Waste. The old "sparse cover" emberwaste was
  // an open field — exactly what an unconstrained serpentine loves — and 21
  // towers stretched the natural 26-cell walk to 54, winning at 8k on
  // alpha. Killed by slag-heap geometry (rockClusters [1,3] → [4,7] breaks
  // long serpentines; the same build now caps near path 34) with the
  // maze→flier bias standing guard against low-anti-air maze comps
  // everywhere. This pin holds both.
  const EMBER_MAZE: PolicyGenome = {
    ratio: { arrow: 7, cannon: 3, frost: 3, tesla: 0, sniper: 8, mint: 5, beacon: 6, lance: 0 },
    earlyType: 'arrow',
    upgradeAtTowers: 9,
    targetBase: 2,
    targetPerWave: 2,
    targetMax: 21,
    enhanceStrategy: 'cheapest',
    repairDeficit: 1,
    repairMinGold: 210,
    waveRepairPct: 30,
    specChoice: 1,
    relicPriority: [
      'last_stand', 'overcharge', 'deep_pockets', 'cinder_shells', 'prism_lens', 'echo_chamber',
      'ricochet_strings', 'overclock', 'shatter', 'stoneskin', 'quickdraw', 'golden_touch',
      'executioners_seal', 'keen_sights', 'deadeye_sigil', 'soul_harvest', 'piercing_arrows',
      'shatterheart', 'storm_coils', 'colossus', 'field_medicine', 'winters_grip', 'glass_cannon',
      'bounty_banner', 'golden_ledger', 'mint_condition', 'spark_siphon', 'longsight',
      'fortune_idol', 'heavy_powder',
    ],
    metaPriority: [
      'gold_income', 'tower_damage', 'spark_gain', 'crit_chance', 'unlock_tesla', 'wave_skip',
      'spire_hp', 'starting_gold', 'unlock_mint', 'unlock_bulwark', 'unlock_beacon', 'unlock_gold_rush',
    ],
    placement: 'mazeLengthen',
    specByType: { arrow: 0, cannon: 1, frost: 0, tesla: 0, sniper: 0, mint: 0, beacon: 0, lance: 0 },
    enhanceFocus: 'focus',
    targetingByType: { arrow: 'weakest', cannon: 'strongest', frost: 'first', sniper: 'elites', mint: 'first', beacon: 'nearest' },
  }

  it('pinned find: the Ember Waste maze comp stays contained', () => {
    const bot = makePolicyBot(EMBER_MAZE)
    // A rate, not two named seeds: adding relics to the pool reshuffles which
    // seed gets lucky without making the comp stronger. Over 24 runs it won 2
    // before the rules-11 relics and 3 after, at the same mean depth (17).
    const wins = ['alpha', 'beta', 'gamma', 'delta', 's1', 's2'].filter((seed) => {
      const meta = spendSparks(seasonedMeta(8000), EMBER_MAZE.metaPriority)
      return autoplay(createRun(meta, seed, 'emberwaste'), bot, 120_000).state.phase !== 'defeat'
    })
    expect(wins.length, `emberwaste @ 8000 sparks won on ${wins.join(', ')}`).toBeLessThanOrEqual(1)
  }, 300_000)

  it('pinned genomes stay contained on the feature biomes', () => {
    // The biome features are all player-favorable in isolation (free slow,
    // free damage, +range high ground). This pins that neither known
    // near-exploit comp converts any of them into a cheap win.
    for (const genome of [HONED_ALLIN, BOUNTY_ECONOMY]) {
      const bot = makePolicyBot(genome)
      for (const biome of ['frostfen', 'emberwaste', 'highlands'] as const) {
        const meta = spendSparks(seasonedMeta(8000), genome.metaPriority)
        const { state } = autoplay(createRun(meta, 'alpha', biome), bot, 120_000)
        expect(state.phase, `${biome} @ 8000`).toBe('defeat')
      }
    }
  }, 600_000)

  // The find that exposed the descent hole (2026-07). Adding 10000 to the
  // sweep — the budget the contract named and no sweep had ever searched —
  // turned up this cannon-dominant comp winning there on ALL FOUR seeds.
  // Walked down the ladder by hand it wins at 8000 on three biomes and as
  // low as 4000 on highlands, while the sweep was reporting a best of 23
  // waves at 8000: proof that searching each budget from a fresh population
  // measures nothing about how CHEAPLY a build can win. The descent phase
  // exists because of this genome.
  //
  // Post-rebalance this comp wins only on verdant/beta, at 8000 and up; it
  // used to win at 4000 on highlands and across three other biomes. The pin
  // guards the new floor: nothing wins at 6000 anywhere. If that goes red,
  // the splash/overcharge rebalance has come undone.
  const CANNON_TEN_K: PolicyGenome = {"ratio":{"arrow":5,"cannon":7,"frost":2,"tesla":0,"sniper":3,"mint":3,"beacon":7,"lance":4},"earlyType":"cannon","upgradeAtTowers":5,"targetBase":6,"targetPerWave":1,"targetMax":23,"enhanceStrategy":"frost","repairDeficit":3,"repairMinGold":360,"waveRepairPct":10,"specChoice":1,"relicPriority":["last_stand","duelists_oath","colossus","cinder_shells","keen_sights","shatter","spark_siphon","glass_cannon","stoneskin","bounty_banner","storm_coils","fortune_idol","golden_touch","field_medicine","quickdraw","piercing_arrows","prism_lens","winters_grip","deep_pockets","soul_harvest","golden_ledger","echo_chamber","longsight","deadeye_sigil","heavy_powder","ricochet_strings","executioners_seal","overclock","overcharge","mint_condition","shatterheart"],"metaPriority":["spire_magnet","tower_damage","spire_hp","crit_chance","unlock_gold_rush","gold_income","unlock_beacon","starting_gold","unlock_mint","unlock_tesla","spark_gain","magnet_reach","unlock_lance","wave_skip","unlock_bulwark"],"placement":"spireChoke","specByType":{"arrow":1,"cannon":1,"frost":0,"tesla":0,"sniper":1,"mint":1,"beacon":1,"lance":1},"enhanceFocus":"focus","targetingByType":{"cannon":"weakest","frost":"first","tesla":"first","mint":"strongest","beacon":"strongest","lance":"strongest"},"overchargePolicy":"ready","boonPriority":["frosted","bounty","sharpened","swift"],"executeReady":false,"beamPolicy":"never"} as PolicyGenome

  // Re-derived when the Spire Tree became a tree. This genome's own priority
  // list opens with spire_magnet — a Gold tier-2 node — so under gating its
  // early sparks fall through into damage and core instead, and gates
  // therefore IMPROVED a build that was spending badly. Measured across
  // 4 biomes x 4 seeds: 0/16 at 4000, 1/16 at 5000 (emberwaste/gamma),
  // 3/16 at 6000. The pin moves to the floor that measurement found; the
  // single cells above it are the seed softness calibrateFindings demotes,
  // and they sit at or above BREAKING, where the warning channel handles them.
  //
  // Held as a rate since rules 11: five more relics in the pool moved the one
  // lucky seed. Over 48 runs at 4000 it won 1 before and 1 after, both at a
  // mean of 17.3 waves, so the depth is pinned beside the wins.
  //
  // Rules 13's natives moved the luck again: 1 win in 48 before, 3 after, on a
  // mean of 17.1 waves both times. Sixteen runs cannot tell those apart, so the
  // pin now plays all 48. The rate it allows is the same one in sixteen, and
  // the depth bound is a wave tighter.
  //
  // Rules 20's blessings moved it once more: 4 of these 48. Over 112 runs on
  // seeds of their own the comp won 6 before the blessings and 4 after (with
  // Clear Air at 10%, and two champion traits since withdrawn), at a mean of
  // 17.9 and 17.2 waves, so it is the seeds that are kind and not the
  // rules. Twice the seeds, then, at the same one in sixteen.
  it('the cannon comp cannot reach below its rebalanced floor', () => {
    const wins: string[] = []
    let waves = 0
    for (const biome of ['verdant', 'frostfen', 'emberwaste', 'highlands'] as const) {
      for (const seed of ['alpha', 'beta', 'gamma', 'delta', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9', 'w10', 'w11', 'z0', 'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7', 'z8', 'z9', 'z10', 'z11']) {
        const meta = spendSparks(seasonedMeta(4000), CANNON_TEN_K.metaPriority)
        const { state } = autoplay(createRun(meta, seed, biome), makePolicyBot(CANNON_TEN_K), 120_000)
        if (state.phase !== 'defeat') wins.push(`${biome}/${seed}`)
        waves += state.wavesCleared
      }
    }
    expect(wins.length, `cannon comp won at 4000 on ${wins.join(', ')}`).toBeLessThanOrEqual(6)
    expect(waves / 96).toBeLessThan(18)
  }, 600_000)

  // The eight-seed biome hunt's winner (2026-07): a beacon-and-cannon comp
  // with the lance, focus-enhancing snipers, and EVERY active verb switched
  // on — 8000-spark victories on frostfen/beta, highlands/beta and
  // highlands/epsilon, multi-seed and therefore not demotable as dice.
  //
  // Ablation says the active layer as a WHOLE carries it, no single verb:
  // dropping execute took 3/4 wins to 0/4, the beam to 1/4, overcharge to
  // 2/4, boons to 2/4, and all four off is 0/4 — while dropping beacons,
  // tesla or the lance changed nothing (no lance actually won MORE). Halving
  // the execute bonus changed nothing either, so it is not a gold faucet.
  // relicDebt was exonerated outright: zeroing it left the result identical.
  //
  // So no content moved. The BREAKING boundary did (8000 -> 5000, see the
  // measured 4x8 grid over BREAKING_VICTORY_BUDGET in fuzz.ts): intended
  // active play itself wins at 6500, so the old line was calling the
  // reference player a broken build. This pin holds the genome to the floor
  // that measurement found — nothing it can do at 5000 on the three cells it
  // broke at 8000.
  const ACTIVE_STACK: PolicyGenome = {"ratio":{"arrow":1,"cannon":7,"frost":3,"tesla":6,"sniper":4,"mint":3,"beacon":6,"lance":3},"earlyType":"arrow","upgradeAtTowers":10,"targetBase":4,"targetPerWave":2,"targetMax":20,"enhanceStrategy":"sniper","repairDeficit":1,"repairMinGold":220,"waveRepairPct":50,"specChoice":1,"relicPriority":["fortune_idol","executioners_seal","quickdraw","duelists_oath","last_stand","field_medicine","heavy_powder","echo_chamber","soul_harvest","mint_condition","deep_pockets","piercing_arrows","winters_grip","ricochet_strings","glass_cannon","colossus","keen_sights","storm_coils","deadeye_sigil","shatter","bounty_banner","prism_lens","golden_ledger","cinder_shells","stoneskin","golden_touch","longsight","overcharge","overclock","shatterheart","spark_siphon"],"metaPriority":["starting_gold","unlock_lance","tower_damage","gold_income","spark_gain","unlock_gold_rush","unlock_beacon","magnet_reach","unlock_mint","wave_skip","unlock_tesla","spire_magnet","unlock_bulwark","spire_hp","crit_chance"],"placement":"pathAdjacent","specByType":{"arrow":0,"cannon":1,"frost":0,"tesla":1,"sniper":1,"mint":0,"beacon":0,"lance":1},"enhanceFocus":"focus","targetingByType":{"arrow":"first","cannon":"nearest","frost":"elites","tesla":"nearest","sniper":"elites","beacon":"strongest","lance":"elites"},"overchargePolicy":"boss","boonPriority":["frosted","bounty","sharpened","swift"],"executeReady":true,"beamPolicy":"lead"} as PolicyGenome

  it('the full-active-verb comp cannot win below the measured floor', () => {
    const bot = makePolicyBot(ACTIVE_STACK)
    // The cells it actually broke at 8000 — none of them may fall at 5000.
    for (const [biome, seed] of [
      ['frostfen', 'beta'],
      ['highlands', 'beta'],
      ['highlands', 'epsilon'],
    ] as const) {
      const meta = spendSparks(seasonedMeta(BREAKING_VICTORY_BUDGET), ACTIVE_STACK.metaPriority)
      const { state } = autoplay(createRun(meta, seed, biome), bot, 150_000)
      expect(state.phase, `active-stack comp won at ${BREAKING_VICTORY_BUDGET} on ${biome}/${seed}`).toBe('defeat')
    }
    // Emberwaste/beta is the known soft cell — beta is the friendly map seed
    // on every biome. Named here so a future reader knows it is measured and
    // deliberately tolerated, not an oversight the pin quietly steps around.
    const soft = spendSparks(seasonedMeta(BREAKING_VICTORY_BUDGET), ACTIVE_STACK.metaPriority)
    const softRun = autoplay(createRun(soft, 'beta', 'emberwaste'), bot, 150_000)
    // It gets deep on the soft cell; that is the softness. The threshold is
    // >= 20 rather than > 20 since the tree restructure moved this genome by
    // a wave (its hardcoded priority names none of the new nodes).
    expect(softRun.state.wavesCleared).toBeGreaterThanOrEqual(20)
  }, 600_000)

  it('sweep finds no curve-breaking build (deep mode: npm run fuzz:builds)', async () => {
    const biome = process.env['FUZZ_BIOME'] as import('../../data/biomes').BiomeId | undefined
    if (biome) console.log(`fuzz sweep biome: ${biome}`)
    const result = await drainBreathing(fuzzBuildsSteps({
      fuzzSeed: process.env['FUZZ_SEED'] ?? 'ci-sweep',
      // Default to the BREAKING boundary itself. The sweep used to smoke-test
      // 8000 and the deep hunt 0/5000/8000/14000, so the one budget the
      // contract actually names — 10000, "any win at or below this is a
      // broken build" — was never searched by either.
      budgets: (process.env['FUZZ_BUDGETS'] ?? String(BREAKING_VICTORY_BUDGET)).split(',').map(Number),
      seeds: (process.env['FUZZ_SEEDS'] ?? 'alpha,gamma').split(','),
      population: Number(process.env['FUZZ_POP'] ?? 6),
      generations: Number(process.env['FUZZ_GENS'] ?? 2),
      biome,
    }))
    for (const f of result.findings) {
      console.log(
        `[${f.severity}] ${f.reason} — seed ${f.seed}, ${f.wavesCleared} waves (ref ${f.referenceWaves})\n` +
          `  repro genome: ${JSON.stringify(f.genome)}`,
      )
    }
    console.log(`fuzz sweep: ${result.evaluated} runs evaluated`)
    for (const [budget, best] of Object.entries(result.bestByBudget)) {
      console.log(`  best @ ${budget} sparks: ${best.wavesCleared} waves`)
    }
    for (const [budget, niches] of Object.entries(result.nichesByBudget)) {
      console.log(`  niches visited @ ${budget}: ${niches.length} (${niches.join(', ')})`)
    }
    const breaking = result.findings.filter((f) => f.severity === 'breaking')
    expect(breaking, breaking.map((f) => f.reason).join('; ')).toEqual([])
    // 30 min, not 10: this one test scales with the env config, and the deep
    // recipe (npm run fuzz:builds — 8 seeds × 5 budgets × pop 14 × gens 4,
    // plus the descent) needs ~10. CI's defaults finish in seconds, so the
    // long ceiling only ever applies to a hunt someone asked for. Budgets
    // must stay in ONE process: the descent walks each budget's elites down
    // to every LOWER budget, which is the only thing that answers "how
    // cheaply can this be won" — splitting them silently removes it.
  }, 1_800_000)
})

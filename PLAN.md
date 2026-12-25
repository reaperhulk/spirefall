# Spirefall — Design & Engineering Plan

A rogue-lite incremental tower defense game. You defend the Spire on a real playfield —
placing towers, casting abilities, making build choices under pressure — and you will
lose. When the Spire falls, it sheds **Sparks**, the meta-currency that buys permanent
power. Each run reaches further than the last. Failure *is* the progression loop.

This document is the blueprint: game design, engine architecture, the deterministic
test harness that everything hangs off of, the UI layer, tooling/CI, and milestones.

The follow-up review is tracked in
[second-review-implementation.md](docs/second-review-implementation.md). Rules 5
adds automatic bounty, mechanical doctrines, early specialization, guardian
milestones and act assault choices; archived rules-4 runs retain their semantics.

The incremental-loop review is tracked in
[incremental-review.md](docs/incremental-review.md). Rules 6 pays Sparks by
depth, seals the transformative relics behind milestones and adds Crucible
spoils; ascension, the chosen Crucible ladder and the reshaped tier 3 are meta
changes. Archived rules-4 and rules-5 runs retain their semantics.

The September release and its measured limits are tracked in
[roadmap-implementation.md](docs/roadmap-implementation.md). Historical balance
tables below describe their original tuning revision; use current test envelopes
and the release profile for current measurements.

> **Shipped-systems index (kept current).** The contract below described the v1
> plan; everything in it shipped, and these systems shipped on top of it, each
> honoring the same determinism rules:
> - **Biomes + generated battlefields** (`src/engine/mapgen.ts`, `src/data/biomes.ts`):
>   the biome owns the rules (marsh, vents, mesas), the run seed owns the structure.
>   Biomes unlock across the meta ladder; dailies share one roll for all players.
> - **Tier-3 specializations** (`TOWER_SPECS` in content.ts): each combat tower
>   commits to one of two paths at tier 3 (Volley/Longbow, Mortar/Breaker,
>   Blizzard/Permafrost, Arc Lattice/Capacitor, Executor/Overpenetration,
>   Momentum/Skewer).
> - **The Lance** (8th tower, `unlock_lance`): consecutive hits on a held
>   target join the additive damage stack (+15%/stack, cap 10; the panel's
>   number is the shot's number); switching resets. Launch-pinned: a
>   lance-rush loses at every budget — it's a specialist, not a core.
> - **Transformative relics**: a rare/legendary tier that changes how a tower
>   plays (ricochet, burn, detonate-on-slowed-death, ramping tesla, executes,
>   interest, crit auras).
> - **Boss encounters**: carapace break-windows, mid-life broods, gale surges,
>   endless-tier phasing (Veilwarden) and horde-mending (Blightmother) — each
>   with explicit counterplay; guardians at 6/12/18, Hollow Sovereign at 24,
>   then the endless roster every ten waves.
> - **The Crucible**: opt-in heat, chosen before each run up to one rank above
>   your best winning rank (max 10; lifetime, survives ascension). Each rank
>   hardens the run (+10% HP) and sweetens it (+15% sparks; a win banks
>   1 + rank Embers); rank milestones add NAMED tiers (Seething/Ironbound/
>   Unrelenting texture). At rank 1+, guardians slain on their wave leave
>   spoils: exchange one carried relic for one of two (never an addition).
> - **The incremental loop (rules 6)**: waves pay 5 + 1.5×wave Sparks plus a
>   frontier bonus past your best; ascension keeps 35% of what it burns and
>   pays Embers for wins and Sparks earned; Honed Edge III stops at four
>   levels and Battle-Hardened / Relic Cartography / Deep Reserves carry the
>   tier-3 budget; the eight transformative relics start sealed behind
>   guardian, victory and Crucible milestones. `src/harness/pacing.ts` and
>   `scripts/profile-careers.ts` measure careers end to end, and the envelope
>   pins income growth and prestige speed-up.
> - **The Riftlands** (fifth biome): one gorge from edge to edge, three bridges.
>   Gorge cells are rocks with a `chasm` flag; `bridge` cells take no towers and
>   mark ground enemies `exposed` (+20% damage, applied in `applyHit`). The
>   gorge is the structure, so it skips the shared tactical layouts. Opens
>   with a Highlands win or two ascensions, and rolls apart from the first
>   four (one run in five) so existing seeds keep their battlefield.
> - **The Barrows** (seventh biome): three cairns beside the road gather every
>   foe that falls within 3.6 cells. Eight wake one, and its grave-fire takes a
>   third of full health from every foe within six cells (5% from guardians),
>   past armor and shields. The first cairn's reach stops just short of the
>   gate, so fighting a step further in is what feeds it. Its native, the
>   Barrow Wight, gets up once unless it falls beside a cairn.
> - **The Drowned Shore** (sixth biome): a strip of sand that is marsh for two
>   waves and sea for two. A generated shore is two linked `MapDef`s sharing one
>   layout; `getRunMap` picks by wave, and a placement must leave a way through at
>   both states of the tide.
> - **Spikes** (ninth tower) are `laid`: walked over, never blocking, and allowed
>   on the road and on bridges.
> - **Sapper and Hornbearer** (rules 8): two enemies that act on the board.
>   Sappers jam the nearest fighting tower; overcharging it clears the jam.
>   Hornbearers hurry ground allies that are not slowed, and rout them when
>   they fall. `recastBrutes` in `waves.ts` swaps them in for Brutes, so the
>   wave draw and its weight are the same as under rules 7.
> - **Goldback** (rules 9): a harmless treasure beetle in about one wave in
>   four from wave 4, never beside a guardian. `goldbackDue` settles it from
>   the seed and `fieldWave` adds it after the draw, so it costs no wave
>   budget. Escaping breaks no streak; felling it pays 2 gold per wave reached.
> - **Champions** (rules 10, `src/engine/champions.ts`): from wave 10, about
>   one wave in five crowns one of its own ground elites: triple health, one
>   trait (Swift, Ironhide, Warded, Undying), a seeded name. Read beside the
>   wave draw like the Goldback, never on the same wave. Felling one readies
>   every ability, the execute and all command charges.
> - **Shrines** (`src/engine/shrine.ts`): an optional stand on the road, 65%
>   of the way along the current route. Older rules offer one, after wave 4,
>   for gold. Rules 11 wakes another every seven waves (4, 11, 18, ...), its
>   gift read beside the seed: gold, Spire HP, or a lasting +20% damage for
>   the towers that stood guard. Losing or ignoring one costs nothing.
> - **Natives** (rules 13, `src/engine/natives.ts`): each biome owns one creature,
>   marching only there from wave 7. `recastNatives` swaps it for every other
>   remaining Brute after the draw, so wave weight is unchanged. Tricks answer
>   to different tools: slows (Thornhog, Cliff Ram), raw guns (Rimestrider),
>   placement (Slagback, Riftshade), rate of fire (Shellback).
> - **Vows** (rules 12, `src/engine/vows.ts`): before the first wave a run may
>   take one of three seeded trades, a gain and a price that last to its end.
>   Offered from the second run; `RunState.vow` is absent when none is taken.
> - **Calling early** (`src/engine/early.ts`, command `call_wave`): with the gate
>   empty and nothing due at the clear, the next wave can start over the
>   stragglers. The clear is paid at the call; `wavesCleared` waits for the road.
> - **The hour** (`src/ui/daylight.ts`): a run is one day, dawn to night, and
>   endless begins another. A wash on the ground layer only; the engine never sees it.
> - **Blueprints** (`src/ui/blueprint.ts`): the layout a battlefield was last held
>   with is offered on the next try at the same seed. Browser-side only.
> - **Clearing ground** (`src/engine/clearing.ts`, command `clear_rock`): between
>   waves a loose rock can be paid away. `getRunMap` returns the opened field, so
>   everything downstream follows. Not in stands.
> - **Controllers** (`src/ui/gamepad.ts`, `useGamepad.ts`): a pad speaks
>   through the keyboard's own handler, so both always reach the same things.
> - **Nemesis** (`src/engine/nemesis.ts`): a defeat from wave 8 on names a
>   champion in `MetaState.nemesis`; `createRun` seats it on a quiet wave near
>   its last win, and it stays until felled. Never in dailies or stands.
> - **Last stands** (`src/engine/stands.ts`): twelve authored battles on the seeds
>   `stand-<id>`. `RunState.stand` fixes ground, purse, towers and waves; they
>   settle through `settleStand` (stars in `MetaState.stands`) and touch no other
>   record. A run in progress is parked in storage (`parkRun`) and resumed.
> - **Daily decrees** (rules 19, `src/engine/decrees.ts`): each `daily-` seed is
>   fought under one of eleven rules, picked by the date in a fixed order so no
>   two days running are alike. Only dailies carry `RunState.decree`.
> - **Third paths** (rules 18, `src/engine/mastery.ts`): each fighting tower has
>   a third specialization, opened for good once an account has cleared 60 waves
>   with that tower standing. A run carries the list it began with. In matched
>   runs the new paths win about as often as the two beside them.
> - **The peddler** (rules 17, `src/engine/peddler.ts`): after waves 8, 13, 23
>   and every fifth wave beyond, a cart sells three wares that last the run.
>   Priced against what passing on a relic pays, so buying everything is about
>   even with spending the same gold on towers.
> - **Relic bonds** (rules 16, `src/engine/bonds.ts`): thirteen named pairs of
>   relics. Holding both halves adds an effect neither has alone, and +8% damage
>   to every tower per bond. One offer in three that could not complete a bond
>   has its last card swapped for a held relic's partner, on a side stream.
> - **Formations** (rules 15, `src/engine/formations.ts`): from wave 7, about
>   half the waves without an affix or a guardian march in one of five orders.
>   `formUp` reorders the drawn spawns and never adds or removes one, so the
>   weight stands; the orders that gather heavies keep 150% intervals, which is
>   what holds the balance level. Clearing one pays 25% more.
> - **Eased endless** (rules 14): past wave 24 budget and health grow more
>   slowly, so a finished build has an endless to fight in.
> - **Formation and hand relics** (rules 11): Lone Sentinel, Phalanx, Burning
>   Glass, Headsman's Due and Caravan reward layout or the player's own aim.
>   Older runs never draw them (`relicPool`).
> - **Contracts** (`src/data/contracts.ts`, `src/engine/contracts.ts`): three
>   standing per-run goals held in `MetaState`, drawn from the account's own
>   record so a reload cannot reroll them, with target and pay fixed at the
>   draw. They read the finished `RunState` at settle and never touch the
>   simulation, so replays and goldens are unaffected. Dailies pay none.
> - **Assaults** (`ASSAULTS` in `src/engine/campaign.ts`): opt-in three-wave
>   stakes after waves 6, 12 and 18, now six, each a row of modifiers the
>   engine reads through `assaultOn`. Second Front (`breach.ts`) also opens a
>   second gate, whose cell is stored on the assault. The planner offers three per milestone,
>   drawn from the seed; the engine accepts any while an offer stands, so
>   older replays still play.
> - **Battle Standard** (fifth ability): earned by keeping eight contracts
>   (`MetaState.contractsKept`, lifetime), never bought. For six seconds towers
>   within 2.5 cells reload 50% faster; planting it clears their jams. It lives
>   in `RunState.standard` and is absent whenever none is planted.
> - **Replays** (`session.replaySession()`): determinism as a feature — watch
>   your last run, import compatible v3/rules-versioned replay JSON, or open a ?replay= link;
>   spectator sessions never touch meta or saves. Original starts survive reloads;
>   wave checkpoints and seeking support review.
> - **The Codex** (`src/ui/Codex.tsx`): in-game reference rendered from the same
>   data objects the engine reads; quotes EFFECTIVE numbers via engine helpers.
> - **Generative score** (`src/ui/music.ts`): biome-keyed two-progression
>   32-bar form, intensity- and event-driven (boss vamps, defeat collapse,
>   victory bloom), a recurring authored Spire motif, UI-layer only; tonal SFX quantize to the
>   score's live key (`src/ui/tonality.ts`).
> - **Run cards + endless milestones**: shareable canvas cards (damage profile
>   + relic loadout) with ?seed= challenge links (biome + trials ride along);
>   cataclysm-depth and biome-mastery achievements. Run summaries carry the
>   full loadout (relics, cataclysms) and history remembers where each run
>   happened.
> - **Cataclysm choice** (`choose_cataclysm`): endless strikes OFFER two
>   distinct dooms and gate start_wave until one is chosen — endless is a
>   gauntlet you steer. Bots rank dooms least-bad-first; the 20k fuzz sweep
>   confirms choice is agency, not a discount.
> - **Victory identity**: the win is scored (bloom + crucible motif), dressed
>   (gold modal, rising embers, first-win callout), and proven — the e2e suite
>   pilots a real maxed account through all 24 waves with real commands.
> - **Rematch**: the run-over screen relaunches the ended run's exact ruleset
>   (seed + biome + trials from the RunSummary) in one click, while meta still
>   applies — same wall, stronger you. Begin-next-run keeps rolling fresh.
> - **The active-play package** (user-directed, post-marathon): seven systems
>   that make 1× worth playing instead of a 10× chore — veterancy stars,
>   physical coin payouts, the kill-streak combo (reward is TEMPO — ability
>   haste at 25+ — never gold, by hard-won lesson), the overcharge tap
>   (next shot ×2.5, three shared command charges; one recharges every 6s), wave boons (two single-wave
>   blessings every build phase, never gating, own RNG stream), execute
>   windows (click the gold-ringed wounded for bonus gold, one 2s blade),
>   and the steerable Spire beam (toggle B by default, optional hold/remapping; heat rhythm, armor/shield
>   counterplay). Every verb is a serializable command with a fuzzer gene
>   probing its attention-free ceiling.
> - **Physical gold**: kill bounties drop as coin ENTITIES that live 20s
>   (flashing near expiry) — sweep the cursor/finger to collect within a
>   radius; Collector's Reach widens it, Spire Magnet reels coins home
>   visibly. Leftovers persist through the build
>   phase with expiry frozen until combat resumes; nearby payouts merge.
>   Wave-clear income and mints stay direct.
> - **The consolidation**: the mid/heavy roster is fewer/tankier/slower/
>   richer bodies (per-cost bounty held, per-cost HP slightly below the old
>   chaff) so enemies survive the entrance woodchipper and die along the
>   enfilade, scattering coins down the path; true hordes stay hordes. HP
>   growth is three-phase (115 to w8, 122 to w18, 117 after) — the tail
>   discount compensates the unit-cap slot inflation of richer bodies so
>   the fielded-HP curve the envelope was calibrated on stays put. The
>   mid-band stays steep so optimized 8k builds can't coast a soft pocket.
> - **Derived UI truth**: strings that enumerate game content derive from the
>   data tables instead of restating them — `AA_TOWER_NAMES` (hitsAir &&
>   !support) feeds every "who can hit fliers" sentence, and the `support`
>   flag replaces combat's hardcoded never-fires type list. The upgrade
>   button previews the next tier's actual stat deltas from the tower table.
> Balance discipline throughout: the envelope re-derives when the curve moves
> intentionally, and every fuzzer-found exploit or corner is investigated
> (ablation before blame) then pinned as a permanent regression genome — six
> to date: Honed-Arsenal, Bounty-Banner, Mortar-Blizzard, Ember-Maze,
> Lance-Rush (launch guard), Ember-Choke (depth corner, must never convert
> to a cheap win).

---

## 1. Design pillars

1. **Interactive, not idle-first.** There is a real playfield. Placement, targeting
   priorities, ability timing, and mid-run choices matter. An AFK player should lose
   noticeably earlier than an engaged one (and we assert this with bots — see §5.6).
2. **Failure is currency.** Wave difficulty grows geometrically; per-run power is
   capped. Every run ends, and progress made before the end — waves cleared, kills —
   pays Sparks (a zero-progress abandon pays nothing, so conceding can't be farmed).
   Meta upgrades raise the cap so
   the next run goes further. The incremental fantasy comes from the compounding
   meta-layer, not from idle accumulation.
3. **Runs are different.** Seeded map layouts, wave compositions, and relic offers
   make each run a fresh puzzle rather than a replay of the last one.
4. **The sim is sacred.** All game logic is a pure, deterministic, serializable
   function of `(state, commands)`. The UI is a disposable skin. If a behavior can't
   be asserted in a headless test, it doesn't go in the engine.

## 2. Game design

### 2.1 The run loop

```
choose loadout → BUILD phase (place towers, no timer)
      ↓
  start wave → WAVE phase (enemies stream in; towers fire; player casts abilities)
      ↓
 wave cleared → income + relic choice every N waves → BUILD phase, next wave
      ↓
 Spire HP hits 0 (or final boss dies) → RUN OVER → Sparks awarded → meta screen
```

- **Playfield:** a grid (v1: 24×14 cells). Each map has a spawn gate, a path to the
  Spire, and buildable ground. Maps are generated from the run seed (v1 ships a few
  hand-authored layouts behind the same interface; procedural generation follows).
- **Towers:** bought with **Gold** (run-scoped). v1 roster: Arrow (single-target DPS),
  Cannon (AoE, slow rate), Frost (slows), Tesla (chain lightning). Each has 3 upgrade
  tiers and a selectable targeting priority (first / last / strongest / nearest).
- **Enemies:** Runner (fast/fragile), Brute (slow/tanky), Swarmling (dies fast, comes
  in packs), Shieldbearer (damage gate: ignores hits below a threshold), and a boss
  every 10 waves. Later: fliers, healers, splitters.
- **Waves:** generated by a *budget system* — wave N gets `B(N) = B₀ · gᴺ` points
  (g ≈ 1.18) spent on enemy types drawn from the seeded RNG under composition rules
  (e.g. no Shieldbearers before wave 6). This one function is the difficulty knob and
  is trivially unit-testable.
- **Abilities:** 2 equipped active spells with cooldowns (Meteor: burst AoE; Frost
  Nova: freeze; Gold Rush: bounty multiplier window). This is the moment-to-moment
  interactive layer beyond placement.
- **Relics:** every 5 waves, pick 1 of 3 seeded relic offers (e.g. "Arrow towers
  pierce", "+2 gold per kill, −10% Spire HP"). Run-scoped, gone on death. This is the
  rogue-lite "build variety" axis. Declining the offer pays wave-scaled gold, so
  "take nothing" is a real economic choice rather than a dodge for downside relics.
- **Probability layer:** crit chance (meta tree + relics, crits deal double damage,
  relics push the multiplier and chance further) and lucky gold drops. Every roll
  comes from the run's seeded combat RNG stream — never `Math.random` — so runs
  stay perfectly replayable.

### 2.2 The meta loop

- **Sparks** are awarded at run end: `sparks = f(furthest wave, kills, first-time
  bonuses) × meta multipliers`. Defeat pays; victory pays more.
- **The Spire Tree** (permanent upgrades, bought with Sparks): starting gold, Spire
  max HP, unlock tower types / ability slots / relic rarities, gold income %, tower
  damage %, crit chance %, Spark gain % (the compounding incremental node),
  starting-wave skip.
- **Ascension (shipped):** after any victory, stat upgrades and banked Sparks
  can be burned (tower and ability unlocks remain) for **Embers** — 1, plus
  1 + Crucible rank per victory that cycle, plus 1 per 5,000 Sparks the cycle
  earned — and 35% of the burned Sparks return as a head start. The
  Ember Tree (damage, Spire HP, Spark gain, a larger head start, gold,
  ability cooldowns) survives every ascension and compounds with the rebuilt
  Spire Tree. Measured: pooled over four careers, cycles reach a first win in
  22 → 18 → 13 runs (the old ascension made later cycles no faster).
- **Trials (shipped):** opt-in run handicaps chosen at run start — Glass Spire
  (half HP, +40% sparks), Swift Horde (+15% speed, +25%), Iron Horde (+25% HP,
  +35%), Famine (−25% gold, +30%). Hardship is a strong account's spark
  accelerator; daily runs ignore trials so the shared seed stays a shared
  ruleset.
- **Achievements (shipped):** a dozen one-shot goals paying spark bounties at
  settle, including deep-endless and trial-victory targets.

### 2.3 The difficulty curve (the contract we test)

Measured envelope, enforced by bot playtests in CI rather than by hope
(`src/harness/__tests__/balance.test.ts`; numbers re-derived when the curve
intentionally moves):

| Player | Measured outcome |
|---|---|
| Fresh account, does nothing during waves | overrun mid-wave-1 in ~8 sim-seconds, 0 sparks (no progress = no pay) |
| Fresh account, greedy arrow spam | dies waves 4–5 |
| Fresh account, competent bot | dies waves 3–9 in **under 2.5 minutes** — the spire is paper until you invest |
| +3000–5000 sparks | reaches ~12–14 — Reinforced Core turns leaks survivable |
| +20k sparks | reaches ~23–25, wins on a good map |
| +60k sparks (deep tree) | wins (wave 24) while mowing down hundreds per wave |
| Arrow-only spam, +20k sparks | dies at the shield wall (~wave 22) on every map — composition is mandatory |
| Career (bot) | first victory around run ~13, repeating wins after, then endless |

**Active play is worth 3–5 waves, and the curve never knew.** The table above
is the `balanced` bot, which uses **no** active-play verb — no overcharge, no
execute, no beam, no boon. That layer shipped after this curve was calibrated,
so the yardstick was structurally blind to the power it added, and "a win costs
~20k" quietly described a player who ignores half the verbs the game teaches.
Measured 2026-07 with an `active` bot (same build logic, plus the verbs):

| Sparks | balanced | active | gap |
|---|---|---|---|
| 0 | 8–10 | 12–15 | **+4.5** |
| 5,000 | 12–15 | 18–20 | **+4.5** |
| 8,000 | 15–18 | 18–21 | +3.5 |
| 14,000 | 15–20, no win | 22–24, **wins** | **+4.75** |
| 20,000 | wins | wins | +0.5 |

So the honest statement is that a *passive* player needs ~20k and an active one
wins far earlier — the same 3–5 wave gap on every biome. That ceiling is
healthy; measuring the game without it was not. The envelope now pins the
relationship in both directions (verbs must matter, verbs must not decide runs
outright), and the fuzzer measures overperformance against `active`, so a
warning means a build beat a good player rather than a bystander.

**Where the active floor actually is (re-measured over the full grid).** The
table above samples two seeds, which put the active win at ~14k. Measured
across 4 biomes × 8 seeds — 32 cells per budget, victories out of 32:

| Sparks | Intended active play | Optimized hunt winner |
|---|---|---|
| 5,000 | 0/32 | 1/32 (emberwaste/beta) |
| 6,500 | 3/32 | 1/32 (emberwaste/beta) |
| 8,000 | 1/32 | 5/32 |
| 10,000 | **10/32** | — |
| 14,000 | 7/32 | — |

Active play wins its first cells at 6,500 and wins robustly from 10,000. The
map seed dominates the tail: `beta` is the friendly seed on every biome (at
10k intended play wins beta on all four), which is why single-cell cheap wins
are demoted as dice. `relicDebt` (Ashen Road paying back its owed relic
offers) raised this whole column after the two-seed table was measured, and
nothing re-derived the boundary until the eight-seed hunt forced it.

**The skill ceiling, measured (2026-07).** The build fuzzer plays the same
budgets as well as an evolutionary search can, and the gap between it and
intended play is the room the game gives strategy:

| Sparks | Intended play (balanced bot) | Optimized play (2000-run hunt, with descent) |
|---|---|---|
| 0 | 9–11 | 14 |
| 5,000 | 12–17 | 21 |
| 8,000 | 16–19 | 23 |
| 10,000 | — | **25 (wins)** |
| 14,000 | 18–20 | 23 |
| 20,000 | **23–25 (wins)** | — |

That table is the *passive* reference. Against the active reference the floors
sit lower (see the grid above), so BREAKING is **5k** — the measured budget
below which intended active play never wins, on any biome, on any seed. It was
8k until the eight-seed hunt showed intended play itself winning at 6.5k: a
boundary that fires on the reference player measures nothing about builds.
Wins in the 6.5k–14k band are the expert ceiling doing their job, not curve
drift, and are warnings rather than a reason to rebalance.

These numbers only became knowable once the hunt could carry a build DOWN the
budget ladder (see the descent phase in `fuzz.ts`). Before that, each budget
was searched from a fresh random population, so the sweep reported a
comfortable "23 waves at 8000" while a known build won there — and, on
highlands, at 4000. The optimized column above is honest in a way the old one
was not.

Two defense stats keep composition honest, binding at different times:

- **Shields** (shieldbearers, carriers) are a threshold: hits at or below the
  shield bounce entirely. They scale at half the HP curve's rate and wall out
  rapid fire in the late game — piercing snipers or heavy shells required.
- **Armor** (brutes, healers, splitters, carriers, bosses) is attrition: flat
  damage reduction on every hit (min 1 lands), growing out of the HP curve's
  excess over baseline. Zero in the opening, ~1 point by wave 8, and by the
  late teens it eats a third of every arrow while cannon shells and sniper
  rounds barely notice. Armor is why chip-heavy comps bend from the MIDGAME
  on instead of cruising to a wave-22 cliff.

Together they are the anti-mono-tower check, pinned by the `arrowOnly` bot in
the envelope: arrows track the reference until the midgame, then fall behind
and never win, while the (phase-aware, cannon-leaning) mixed comp still takes
the ~20k victory.

The Spire has **10 HP** and enemies keep their damage identity: swarmlings chip
for 1, runners 2, fliers 3, shieldbearers 4, brutes 5, bosses 8 — a boss leak
nearly one-shots an unupgraded spire. Early on *everything* kills you easily;
Reinforced Core (+2 HP × 12 levels) is what turns leak-triage into a skill:
an invested spire can afford to ignore chip damage and focus heavies. The spire
knits +1 HP per cleared wave (chip is forgivable, floods are not) and paid
repairs cost 40+3×wave gold per point, 3 max per cast — and at most **one cast
while a wave is live**: the build fuzzer proved unlimited mid-wave repairs let
an all-offense account tank the endgame on a 10-HP spire and win at 5k sparks.
The ramp is two-phase:
enemy HP ×1.12/wave through wave 8, ×1.20/wave after, with waves 1–4 fielding
reduced budgets so opening RNG can't end you pre-build. The deep Spire Tree is
the only way through, priced to span 10+ runs.

Wave budget grows ~1.18ᴺ throughout; a defense's DPS is roughly linear in gold,
so past the wave-8 break every run *stalls hard* — the geometric/linear gap is
what guarantees failure and sets the loop cadence.

## 3. Engine architecture — a pure, deterministic core

### 3.1 The shape of the engine

```
src/engine/    Pure simulation. Zero dependencies, no DOM, no Date, no Math.random.
src/data/      Content as plain data: towers, enemies, waves, relics, meta tree.
src/harness/   Headless tooling: scenario runner, bots, replay recorder/checker.
src/ui/        Canvas renderer + React shell. Consumes snapshots, emits commands.
```

The one function that matters:

```ts
step(state: RunState, commands: Command[]): { state: RunState; events: GameEvent[] }
```

- **Fixed timestep.** The sim advances in discrete ticks (30 ticks/sec of game time).
  There is no `dt` inside the engine — real time is the UI's problem. This kills the
  entire class of frame-rate-dependent bugs and makes replays exact.
- **Commands in.** Every player action is a serializable command:
  `{ tick, type: 'PLACE_TOWER', at: {x, y}, tower: 'arrow' }`. A full run is exactly
  `(metaSnapshot, seed, Command[])` — which makes save games, replays, golden tests,
  and bot players all the *same mechanism*.
- **Events out.** `step` returns events (`enemy_killed`, `tower_fired`,
  `spire_damaged`, `wave_cleared`, `run_ended`) for the UI, audio, and tests to
  consume. Tests assert on the event stream instead of groping through internals;
  the renderer uses events for effects (muzzle flashes, floaters) without the engine
  knowing renderers exist.
- **Plain data state.** `RunState` is JSON-serializable — no classes, closures, Maps,
  or functions. Snapshot/restore is `structuredClone`; save format is the state
  itself (plus a schema version).

Meta progression sits *outside* the run, same purity rules:

```ts
createRun(meta: MetaState, seed: string): RunState
settleRun(meta: MetaState, summary: RunSummary): MetaState   // award sparks
buyMetaUpgrade(meta: MetaState, id: UpgradeId): MetaState
```

### 3.2 Determinism rules (enforced, not aspirational)

1. **One seeded RNG, owned by the state.** A PCG32-style generator implemented with
   32-bit integer ops (`Math.imul`, `>>>`) — bit-identical on every platform. Its
   state lives *in* `RunState`, so serialize/restore can't fork history.
2. **Named substreams.** Wave generation, relic offers, and combat rolls draw from
   independent streams derived from the run seed (`deriveStream(seed, 'waves')`), so
   adding a crit roll doesn't reshuffle next week's wave composition and invalidate
   every golden replay.
3. **Integer-ish math only.** Positions are fixed-point integers (cell × 1000); HP,
   damage, gold are integers. `+ - * /` on JS doubles is IEEE-deterministic, but we
   still avoid fractional accumulation drift, and we **never** use `Math.sin/cos/
   atan2/pow` in the sim (unlike sqrt, they're not spec-pinned to exact results).
   Distance checks compare squared distances; anything angular uses lookup tables.
4. **Stable iteration order.** Entities live in arrays ordered by monotonic spawn ID.
   No object-key iteration in sim-affecting code.
5. **No ambient anything.** `Date.now`, `Math.random`, `performance`, timers, and I/O
   are banned from `src/engine/`, `src/data/` and `src/harness/` — enforced by
   ESLint rules on those directories, not by code review vigilance.

### 3.3 Sim subsystems (per tick, in fixed order)

1. Apply this tick's commands (validate → mutate copy → emit events; invalid
   commands emit `command_rejected`, never throw).
2. Spawner: release scheduled enemies for the active wave.
3. Movement: advance enemies along their paths (precomputed on placement changes —
   BFS on the grid; a placement that would fully block the path is a rejected
   command).
4. Targeting & firing: towers acquire per their priority, spawn projectiles or apply
   instant hits; cooldowns tick down.
5. Projectiles: advance, collide, apply damage/effects.
6. Status effects: slows/burns tick and expire.
7. Deaths & bounties: remove dead enemies, award gold, emit events.
8. Wave/phase bookkeeping: wave cleared? Spire dead? Emit transitions.

Each subsystem is its own pure function `(state, ctx) → state`, individually
unit-testable; `step` is their composition.

## 4. Why this architecture serves the tests

Every hard-to-test property of a typical game is deliberately absent:

| Typical game | Spirefall engine |
|---|---|
| Logic tangled with rendering | Engine has no DOM; runs in Node as-is |
| `Math.random()` sprinkled everywhere | One seeded RNG in state, named substreams |
| Variable `dt` per frame | Fixed tick; time is a loop counter |
| Player input handled ad hoc | Serializable commands — a recorded run is a test fixture |
| State in class instances | Plain JSON data — snapshot, diff, hash, restore |

Consequence: a full 50-wave run simulates headlessly in well under a second, so CI
can afford *thousands* of runs per push.

## 5. The test harness

### 5.1 Unit tests (Vitest)

Per-subsystem pure-function tests: wave budget math, targeting priority selection,
pathfinding (including "placement would block path" rejection), damage/armor/shield
resolution, economy, Spark payout, meta-tree purchase validation. Colocated as
`src/engine/__tests__/*.test.ts`.

### 5.2 Determinism tests (the keystone)

- **Replay equivalence:** run `(seed, commands)` twice → final states are
  `deepEqual`, and a canonical hash of every Nth intermediate state matches.
- **Serialization equivalence:** run to tick T, `JSON.stringify` → parse, continue
  both copies to tick 2T → identical.
- **Chunking equivalence:** stepping 1000 ticks one-at-a-time equals stepping in
  arbitrary batches (guards against hidden per-call state).

### 5.3 Golden replay tests

Recorded command logs checked into `fixtures/replays/` with expected end-state
hashes and event digests (kills, gold earned, final wave). Any engine change that
alters outcomes trips them. Intentional balance changes regenerate goldens via
`npm run goldens:update` — making balance changes *visible in diffs* instead of
silent.

### 5.4 Property-based tests (fast-check)

Random seeds × generated command sequences (valid and garbage), thousands of ticks,
asserting invariants that must hold in *any* reachable state:

- no `NaN`/`Infinity`/negative gold/HP > maxHP anywhere in state,
- enemies only ever occupy path-connected cells,
- entity IDs unique and monotonic,
- `step` never throws, even on hostile command input,
- sparks awarded is monotonic in waves survived.

These invariants live in `assertInvariants(state)`, which the harness also runs
after every tick in dev/test builds (compiled out of production).

### 5.5 Fuzzing

Two layers:

- **Property fuzzing** — the fast-check suite, with failing seeds shrunk and
  printed as ready-to-paste reproduction cases.
- **The build fuzzer** (`src/harness/policy.ts` + `fuzz.ts`) — a seeded
  evolutionary search over whole strategies as data (`PolicyGenome`: tower
  ratios, upgrade thresholds, relic and meta spending priorities, repair
  habits). The oracle flags any victory at ≤10k sparks as *breaking* (the
  curve says ~20k) and cheap wins / overperformance / soft endless as
  warnings. CI runs a smoke sweep; `npm run fuzz:builds` runs the deep hunt.
  Every find is a JSON genome — trivially reproducible, and confirmed exploits
  get pinned as named regression tests (see the mid-wave repair cap).

### 5.6 Bot playtests / balance regression (the rogue-lite guarantee)

Headless strategy bots play *entire meta-progressions*, not just runs:

- `afk` — starts waves, does nothing else,
- `greedy-dps` — max damage per gold, no economy,
- `economist` — income first, defense late,
- `balanced` — a decent heuristic player,
- `random` — chaos monkey for robustness.

The balance envelope (`src/harness/__tests__/balance*.test.ts`, part of
`npm run test:unit` and runnable alone with `npm run test:slow`) simulates runs
and careers per bot per seed set and asserts the §2.3 envelope: *afk dies by wave 4; balanced fresh dies 8–12; balanced
with full tree wins; each of the first 5 runs reaches strictly further than the
last (given spending)*. Results also emit JSON so CI can diff balance drift between
main and a PR, like the reference repo's `--compare` mode — but gating PRs, not
just observed manually.

**The build fuzzer** (`src/harness/policy.ts` + `fuzz.ts`) goes further: whole
strategies are plain-data `PolicyGenome`s (tower ratios, upgrade/repair/enhance
thresholds, relic and meta spending priorities), and a seeded evolutionary
search evaluates populations of them against the curve contract. The oracle
flags *breaking* builds (any victory at ≤10k sparks — the curve says ~20k) and
*warnings* (cheap wins, +7 waves over the balanced reference, endless running
past wave 34). Every finding carries its genome JSON + map seed, so a break is
a one-liner to reproduce and pin as a named bot (that is exactly how mono-arrow
cheese became `arrowOnlyBot`). A small deterministic sweep gates CI; deep
hunts run via `npm run fuzz:builds` (knobs: FUZZ_POP/GENS/BUDGETS/SEEDS/SEED).

### 5.7 UI smoke tests (Playwright)

The UI layer gets a thin E2E: boot the game, drive a scripted 3-wave run through
the real input path via `window.__harness`, assert no console errors, no layout
overflow, and that the run reaches the expected engine state. Screenshots on
failure. This is deliberately shallow — behavior lives in the headless suites.

### 5.8 Performance budget

A benchmark test steps a synthetic late-game state (200 enemies, 60 towers, 300
projectiles) for 1000 ticks and fails if the per-tick budget (2 ms) is exceeded —
catching perf regressions before players do.

## 6. UI layer

- **Canvas 2D playfield + React shell** (HUD, tower shop, relic picker, Spire Tree,
  run-over screen). Canvas 2D comfortably handles v1 entity counts; the renderer
  only consumes `RunState` snapshots + events, so a WebGL/PixiJS swap at M7 is a
  renderer change, not an engine change.
- **Game loop:** `requestAnimationFrame` accumulates real time → runs N fixed sim
  ticks → renders. The renderer interpolates entity positions between the previous
  and current tick for smooth 60 fps visuals over a 30 Hz sim. A speed multiplier
  (×1/×2/×3, and up to ×100 in the dev harness) just runs more ticks per frame —
  the sim cannot tell the difference, by construction.
- **Input → commands:** clicks/keys produce `Command`s stamped with the next tick;
  nothing in the UI mutates state directly.
- **Dev harness in the browser** (`window.__game` / `window.__harness`, as in the
  reference repo): `setSpeed`, `fastForward`, `snapshot`, `dispatch(command)`,
  `startRecording()/stopRecording()` → downloads a replay fixture. Recording a bug
  in the browser produces a failing golden test verbatim — that's the payoff of the
  command architecture.
- **Saves:** run state + meta state + schema version in `localStorage`, with
  versioned migration functions (tested).

## 7. Tooling, repo layout, CI

### 7.1 Improvements over the reference skeleton

`theruinsremember` validates the broad shape (Vite + Vitest + pure engine + React +
Pages deploy). Deliberate upgrades:

1. **TypeScript, strict.** The engine/UI purity boundary and the command/event
   protocol become compiler-enforced contracts instead of conventions.
2. **CI that tests.** The reference's only workflow builds and deploys; nothing runs
   its excellent test suite automatically. Spirefall's `ci.yml` runs lint +
   typecheck + unit + determinism + balance + build on every PR and push to main,
   and the Pages deploy job runs only after CI passes.
3. **fast-check** for property testing — the reference has none, and it's the
   highest-leverage tool for a deterministic sim.
4. **Lint-enforced purity:** ESLint rules on `src/engine/**`, `src/data/**` and
   `src/harness/**` ban `Math.random`, `Date`, timers, `performance`, `globalThis`,
   `crypto` and DOM globals, and any import of the UI. The simulation proper
   (engine + data) also bans every inexact `Math` function, the `**` operator,
   `process` and `node:*` imports.
5. **Playwright over Puppeteer** for the browser smoke test (first-class runner,
   auto-waiting, preinstalled in more CI images).

### 7.2 Repo layout

```
src/engine/           pure sim (rng, step, subsystems, mapgen, invariants)
src/engine/__tests__/ unit + determinism + property + mechanic tests
src/data/             content as data (towers+specs, enemies, relics, biomes,
                      achievements, meta/ember trees, pacing)
src/harness/          bots, autoplay careers, policy fuzzer (Node, no DOM)
src/ui/               React + canvas renderer, codex, music, run cards
fixtures/             golden playthrough fixtures
scripts/              golden regeneration, deep fuzz entry
.github/workflows/    ci.yml
```

### 7.3 Scripts

```
npm run dev            vite dev server
npm test               vitest watch (fast project)
npm run test:unit      vitest --run: fast + slow projects (balance, fuzz, floors)
npm run test:slow      the slow project alone: headless bot playtests with balance assertions
npm run lint           eslint (includes engine purity rules)
npm run typecheck      tsc --noEmit for src/ and for e2e/ + scripts/ (tsconfig.node.json)
npm run check          lint + typecheck + unit (incl. balance) + build + bundle size (the local gate)
npm run goldens:update regenerate golden replay hashes (balance changes)
```

## 8. Milestones

- ✅ **M0 — Skeleton:** repo scaffold, strict TS, Vitest + fast-check, ESLint with
  engine-purity rules, CI workflow, seeded RNG + fixed-tick `step` skeleton with
  command/event plumbing, determinism + property tests green.
- ✅ **M1 — Headless game** (shipped bigger than planned): grid maps + BFS
  flow-field mazing, full 4-tower/5-enemy roster, budget waves + bosses,
  abilities, relics, meta layer, victory/defeat. Unit + determinism + golden
  coverage; bots play whole careers. *The game was playable by bots before it
  had pixels.*
- ✅ **M2 — Pixels & input:** canvas renderer with interpolation, React shell,
  fixed-timestep loop, placement/upgrade/targeting UI, browser dev harness with
  replay capture.
- ✅ **M3 — The loop closes:** Sparks, 7-node Spire Tree, run-over → meta →
  next-run flow, localStorage saves (schema-versioned), balance envelope in CI,
  Playwright E2E suite, Pages deploy workflow.
- ✅ **M4 — Rogue-lite depth:** 9 enemy types (fliers that ignore the maze,
  healers, splitters), 6 towers (long-range sniper; gold-earning mint), air/
  ground targeting, seeded wave affixes (Frenzied/Armored/Horde/Vanguard),
  11 relics, endless mode (the victory wave is a milestone; runs continue),
  early-wave unit caps to bound seed variance. Procedural maps deferred.
- ✅ **M5 — Balance & feel:** curve re-tuned against bot envelopes each change,
  floating bounty/repair text, screen shake, synthesized WebAudio SFX with a
  persisted mute, responsive canvas for small screens.
- ✅ **M6 — Incremental depth:** Ascension + Ember Tree, achievements, endless
  Cataclysms (permanent stacking modifiers every 5th post-victory wave),
  Trials, daily seeds, deep links (`?seed=`), map select with a picker-only
  sixth map, per-map records — free content via determinism.
- ✅ **M6.5 — The overnight marathon** (`docs/iterations.md`): ~50 logged
  plan→implement→verify→ship cycles covering the build fuzzer (and the balance
  holes it found: sniper/mint trims, the mid-wave repair cap), relic
  rarity/reroll/pity + 23-relic pool, boss roster + boss bar, map themes +
  ambient motes, PWA + haptics + safe areas, accessibility (aria, color
  assist), live run stats, HP timeline, shareable replays.
- **M7 — Optional WebGL renderer** if entity counts demand it.

## 9. Risks & mitigations

- **Float drift breaks determinism** → fixed-point positions, integer combat math,
  no transcendental stdlib calls; determinism tests run on every push and would
  catch a violation the day it lands.
- **Golden tests become a balance-change tax** → substreamed RNG limits blast
  radius; `goldens:update` makes regeneration one command and the diff reviewable.
- **Balance envelopes flake** → bots are deterministic per seed; envelopes assert
  over a fixed seed set, not statistics of random ones.
- **UI drifts into owning logic** → commands are the only write path; the lint
  fence plus "renderer takes snapshots" keeps the skin disposable.

import { RAMPART_CONTRACTS } from '../engine/rampart'
import { DoomSigil } from './DoomSigil'
import { NATIVES } from '../engine/natives'
import { NATIVE_TRICKS } from './nativeTricks'
import { EARLY_GOLD_PCT } from '../engine/early'
import { STAR_SPARKS } from '../engine/stands'
import { FORMATION_FIRST_WAVE, FORMATION_GOLD_PCT, FORMATIONS } from '../engine/formations'
import { VOWS } from '../engine/vows'
import type { MetaState, VowId } from '../engine/types'
import { ASSAULTS, type AssaultId } from '../engine/campaign'
import { DOCTRINES, type DoctrineId } from '../data/doctrines'
import { ChoiceSigil } from './ChoiceSigil'
import { markNewsRead, NEWS } from './news'
import { CLEAR_COST, CLEAR_COST_STEP } from '../engine/clearing'
import { STANDARD_CONTRACTS } from '../engine/contracts'
import { TowerPortrait } from './TowerPortrait'
import { FieldPortrait } from './FieldPortrait'
import { EnemyPortrait } from './EnemyPortrait'
import { MASTERY_WAVES, pathOpen } from '../engine/mastery'
import { BOND_DAMAGE_PCT, BOND_IDS, rules16 } from '../engine/bonds'
import { BondEntry } from './RelicBond'
import { RelicSigil } from './RelicSigil'
import { CHAMPION_FIRST_WAVE, CHAMPION_TRAITS } from '../engine/champions'
import { useEffect, useRef, useState } from 'react'
import {
  AA_TOWER_LIST,
  ABILITIES,
  BEAM_DAMAGE_PER_TICK,
  BEAM_HEAT_MAX,
  COIN_FLASH_TICKS,
  COIN_LIFETIME_TICKS,
  COMBO_HASTE_THRESHOLD,
  COMBO_WINDOW_TICKS,
  EXECUTE_COOLDOWN_TICKS,
  EXECUTE_THRESHOLD_PCT,
  OVERCHARGE_COOLDOWN_TICKS,
  OVERCHARGE_DAMAGE_PCT,
  AFFIXES,
  ARROW_AIR_BONUS_PCT,
  BOSS_WAVE_INTERVAL,
  CATACLYSMS,
  CATACLYSM_WAVE_INTERVAL,
  CRIT_BASE_DAMAGE_PCT,
  CRUCIBLE_HP_PCT_PER_RANK,
  CRUCIBLE_SPARK_PCT_PER_RANK,
  SPARKS_FRONTIER_BONUS,
  SPARKS_PER_WAVE_BASE,
  SPARKS_PER_WAVE_DEPTH_PCT,
  CRUCIBLE_MAX_RANK,
  CRUCIBLE_TIERS,
  ENEMIES,
  ENHANCE_COST_GROWTH_PCT,
  ENHANCE_DAMAGE_PCT,
  GUARDIAN_SPOILS_SIZE,
  RELIC_OFFER_SIZE,
  RELIC_SEALS,
  RELIC_WAVE_INTERVAL,
  RELICS,
  REPAIR_CASTS_PER_WAVE,
  REPAIR_MAX_PER_CAST,
  SELL_REFUND_PCT,
  SNIPER_ELITE_BONUS_PCT,
  TOWER_SPECS,
  TOWERS,
  TRIAL_IDS,
  TRIALS,
  VICTORY_WAVE,
  LANCE_MAX_STACKS,
  LANCE_RAMP_PCT,
  VETERANCY_TIERS,
  WAVE_CLEAR_KNIT_HP,
  type EnemyDef,
} from '../data/content'
import { BIOMES, type BiomeId } from '../data/biomes'
import type { CataclysmId, EnemyType, RelicId, RunState, TowerType } from '../engine/types'
import {
  effectiveAbilityCooldown,
  effectiveDamagePct,
  effectiveTowerCooldown,
  effectiveTowerRange,
} from '../engine/combat'

// The Codex: an in-game reference for enemies, towers, and the rules that
// aren't obvious from playing (armor math, elite bonuses, repair caps…).
// Everything renders straight from the data files — the same objects the
// engine reads — so the reference can never drift from the sim.

export type CodexTab = 'enemies' | 'towers' | 'relics' | 'fields' | 'mechanics' | 'news'

const secs = (ticks: number): string => {
  const s = ticks / 30
  return `${Number.isInteger(s) ? s : s.toFixed(1)}s`
}
const cells = (millicells: number): string => {
  const c = millicells / 1000
  return `${Number.isInteger(c) ? c : c.toFixed(1)}`
}
// cells per second, from millicells per tick
const speedCps = (mcPerTick: number): string => ((mcPerTick * 30) / 1000).toFixed(1)

const home = (type: EnemyType): string => BIOMES[(Object.keys(NATIVES) as BiomeId[]).find((b) => NATIVES[b] === type)!].name
function enemyTraits(type: EnemyType, def: EnemyDef): string[] {
  const traits: string[] = []
  if (def.flying) traits.push(`Flying — walks over the maze; only ${AA_TOWER_LIST} can target it`)
  if (def.phasing)
    traits.push(
      `Phasing — untargetable for ${secs(def.phasing.hiddenTicks)} out of every ${secs(def.phasing.visibleTicks + def.phasing.hiddenTicks)}`,
    )
  if (def.heal)
    traits.push(
      `Heals nearby enemies for ${def.heal.amount} HP (scaling) every ${secs(def.heal.everyTicks)} within ${cells(def.heal.radius)} cells`,
    )
  if (def.brood)
    traits.push(
      `Hatches ${def.brood.count}× ${ENEMIES[def.brood.type].name} every ${secs(def.brood.everyTicks)} while alive — hatchlings pay no bounty`,
    )
  if (def.jam)
    traits.push(
      `Jams the nearest fighting tower within ${cells(def.jam.radius)} cells for ${secs(def.jam.durationTicks)}, every ${secs(def.jam.everyTicks)} — overcharging the tower burns the charge off at once`,
    )
  if (def.rally)
    traits.push(
      `Ground allies within ${cells(def.rally.radius)} cells march ${def.rally.speedPct - 100}% faster unless slowed. When it falls they rout: ${def.rally.routPct}% speed for ${secs(def.rally.routTicks)}`,
    )
  if (def.splitInto) traits.push(`Splits into ${def.splitInto.count}× ${ENEMIES[def.splitInto.type].name} on death`)
  if (def.elite) traits.push(`Elite — Snipers deal +${SNIPER_ELITE_BONUS_PCT}% damage to it`)
  if ((def.shield ?? 0) > 0) traits.push(`Shield ${def.shield} — hits dealing ${def.shield} or less bounce off entirely (scales with waves)`)
  if ((def.armor ?? 0) > 0) traits.push('Armored — every hit loses flat damage from the midgame on; rapid fire suffers most')
  if (def.mech?.kind === 'carapace')
    traits.push(
      'Carapace — periodically raises a shell that caps every hit at 1 damage. A single heavy blow (40+) shatters it instantly: cannons and snipers answer, chip waits it out',
    )
  if (def.mech?.kind === 'gale')
    traits.push('Gale Surge — periodically hastens the whole horde. Slows override the haste: frost coverage cancels the storm')
  if (NATIVE_TRICKS[type]) traits.push(NATIVE_TRICKS[type]!)
  if (type === 'goldback') traits.push('Treasure. Runs with some waves and harms nothing: it only wants out. Fell it before it reaches the Spire and it pays 2 gold for every wave you have reached')
  if (type === 'splitling') traits.push('Only appears when an Amalgam dies')
  if (type.startsWith('boss')) traits.push(`Boss — act guardians at 6/12/18/24; the endless roster rotates every ${BOSS_WAVE_INTERVAL} waves`)
  return traits
}

// The per-tier specials, compressed to one tier-progression line under the
// table (T1 → T2 → T3). As a table column this was the widest cell by far —
// prose belongs under the numbers, not beside them.
function specialProgression(type: TowerType): string | null {
  const [a, b, c] = TOWERS[type].tiers
  if (a.splashRadius) return `Splash ${cells(a.splashRadius)} → ${cells(b.splashRadius!)} → ${cells(c.splashRadius!)} cells around the target`
  if (a.slowFactor)
    return `Slows to ${a.slowFactor}/${b.slowFactor}/${c.slowFactor}% speed for ${secs(a.slowTicks!)}/${secs(b.slowTicks!)}/${secs(c.slowTicks!)}`
  if (a.chain) return `Chains to ${a.chain} → ${b.chain} → ${c.chain} enemies per shot`
  if (a.mintYield) return `Pays ⛀ ${a.mintYield} → ${b.mintYield} → ${c.mintYield} every cleared wave`
  if (a.auraPct) return `Aura: +${a.auraPct}% → +${b.auraPct}% → +${c.auraPct}% damage to towers in range`
  if (type === 'lance')
    return `Ramp: +${LANCE_RAMP_PCT}% per consecutive hit on one target (cap ${LANCE_MAX_STACKS}); switching resets — the rose dial around the tower is the climb`
  return null
}

const TOWER_NOTES: Partial<Record<TowerType, string>> = {
  arrow: `Deals +${ARROW_AIR_BONUS_PCT}% damage to fliers — the sky is its job.`,
  cannon: 'Splash mows packed hordes; heavy shells barely notice armor. Cannot target fliers.',
  frost: 'Slows everything it touches. The slow is the payload — the damage is a courtesy.',
  tesla: 'Arcs between nearby enemies; great against tight columns.',
  sniper: `Executes elites (+${SNIPER_ELITE_BONUS_PCT}% to them) and its heavy single shots punch through shields and armor.`,
  mint: 'Never attacks — pays gold every cleared wave. An investment against future waves.',
  beacon: 'Never attacks — boosts towers in range. Auras do NOT stack: a tower takes only the strongest beacon.',
  spikes: 'Lies on the road, or anywhere the horde might walk, and never blocks it. Strikes up through armor at everything on the plate. A walker crosses once, so lay it where the column bunches or slows: a corner, a frost field, a marsh.',
  lance: 'Commits to one mark: every consecutive hit lands harder. It ships aimed at the Strongest — let it duel the boss; against hordes it keeps starting over. Watch the rose dial fill around the tower: full is ×10, and the tether names its mark.',
}

interface MechanicEntry {
  title: string
  body: string
}

const MECHANICS: MechanicEntry[] = [
  {
    title: 'Armor',
    body:
      'Armor subtracts a flat amount from every single hit (a minimum of 1 damage always lands). It starts at zero and grows as enemy scaling passes its early-game baseline, so armored types bend your build from the midgame on. Rapid chip fire loses a slice of every pellet; heavy shells barely notice.',
  },
  {
    title: 'Shields',
    body:
      'A shield is a threshold: any hit dealing shield-or-less damage bounces off entirely, and anything above it lands in full (shields judge the pre-crit damage). Shields scale with the wave curve, so weak chip that worked early can start bouncing late.',
  },
  {
    title: 'Elites & bosses',
    body: `Heavy units marked ⚔ are elites — Snipers deal +${SNIPER_ELITE_BONUS_PCT}% damage to them. Waves 6, 12, 18 and 24 close an act; every ${BOSS_WAVE_INTERVAL}th wave after victory is led by a boss, and the boss roster rotates as you go deeper.`,
  },
  {
    title: 'Shrines',
    body: 'A shrine wakes on the road after wave 4, and again every seven waves. Select it to hear its terms. To hold it, keep two combat towers within three cells and let nothing into its ring for a wave. It pays gold, Spire health, or a lasting oath to the towers that stood guard. Losing it costs nothing.',
  },
  {
    title: 'The Peddler',
    body: 'After wave 8, and most fifth waves from then on, a peddler draws up beside the road with three wares: often a relic, and oddments that last the run. Select the cart to see them. Buy any, all or none. The cart leaves when you send the next wave.',
  },
  {
    title: 'Champions',
    body: `From wave ${CHAMPION_FIRST_WAVE}, some waves are led by a champion: one named elite with a crown, three times its kind's health and one trait. ${Object.values(CHAMPION_TRAITS).map((t) => `${t.title.replace('the ', '')}: ${t.tell}`).join(' ')} When it falls, every ability, the execute and all command charges are ready again, so spend them on it.`,
  },
  {
    title: 'Flying',
    body: `Fliers (✈) ignore your maze and fly straight for the Spire. Only ${AA_TOWER_LIST} towers can target them — and Arrows deal +${ARROW_AIR_BONUS_PCT}% to them.`,
  },
  {
    title: 'Crits',
    body: `Some meta upgrades and relics grant crit chance. A crit deals ${CRIT_BASE_DAMAGE_PCT}% damage — but shields judge the hit BEFORE the crit roll, so crits never punch through a shield the base hit couldn't.`,
  },
  {
    title: 'Repair',
    body: `Repair mends up to ${REPAIR_MAX_PER_CAST} HP per cast and the price per HP climbs each wave. While a wave is live, repair crews manage only ${REPAIR_CASTS_PER_WAVE} cast${REPAIR_CASTS_PER_WAVE > 1 ? 's' : ''}; they recover when it clears. The Spire also knits ${WAVE_CLEAR_KNIT_HP} HP on its own after every cleared wave.`,
  },
  {
    title: 'Gold on the ground',
    body: `Kill bounties DROP as coins where the enemy fell and live ${COIN_LIFETIME_TICKS / 30} seconds — flashing through the last ${COIN_FLASH_TICKS / 30} — then vanish, gold and all. Your cursor (or finger) is the collector: sweep it near a coin and the coin snaps to your hand. Collector's Reach widens that sweep; the Spire Magnet nodes make the Spire reel in nearby coins by itself, visibly, and a caught coin never expires. Wave-clear income and mint payouts stay automatic — only the bounty layer asks for your hands.`,
  },
  {
    title: 'The Spire beam',
    body: `Press B (or the Beam button) and the ninth tower is your own hand: tap or hover the battlefield to aim, and the ray burns EVERYTHING on the line from the Spire to your aim point for ${BEAM_DAMAGE_PER_TICK} per tick. Armor taxes it to the bone and any shield blocks it outright — a pressure hose for chaff, not a cannon. ${BEAM_HEAT_MAX / 30}s of fire overheats it and it stays locked until FULLY vented (the Beam button counts the seconds; the barrel keeps cooling between waves) — burst, vent, burst.`,
  },
  {
    title: 'Execute windows',
    body: `An enemy at or below ${EXECUTE_THRESHOLD_PCT}% health wears a pulsing gold ring — click it to finish it instantly and pocket its base bounty AGAIN as a bonus. One blade, ${EXECUTE_COOLDOWN_TICKS / 30}s between falls; phased wraiths are beyond its reach. Ignorable at 10×, lucrative at 1×.`,
  },
  {
    title: 'Wave blessings',
    body:
      'Every build phase offers two single-wave blessings — pick one or just start the wave (skipping is free; the offer never gates). Nothing outlives the wave it blessed: a decision every thirty seconds with zero power creep.',
  },
  {
    title: 'Overcharge',
    body: `Tap any combat tower (or press O with it selected) to supercharge its NEXT shot to ×${OVERCHARGE_DAMAGE_PCT / 100} — free, with a ${OVERCHARGE_COOLDOWN_TICKS / 30}s per-tower recharge that only ticks during waves. The cost is your attention: spike the boss, or bank it for the shieldbearers behind it.`,
  },
  {
    title: 'Combo',
    body: `Unbroken kills build a streak. Hold it at ${COMBO_HASTE_THRESHOLD}+ and ability cooldowns recover at DOUBLE speed — the streak's reward is tempo, never gold. ${COMBO_WINDOW_TICKS / 30} seconds without a kill mid-wave, or any enemy reaching the Spire, breaks it. The streak rides across the build phase; the ⚡ badge's underline is the window draining.`,
  },
  {
    title: 'Veterancy',
    body: `Kills earn a tower its stars — ${VETERANCY_TIERS.join(', then ')} kills for the first, second, and third. Stars are recognition alone until you buy Battle-Hardened on the Spire Tree, which turns each one into damage. The third star also earns the tower a name, and the Chronicle keeps the finest you have ever raised.`,
  },
  {
    title: 'Tower specialization',
    body: 'At tier 3, a combat tower can commit to one of two specialized paths. The choice lasts for that tower’s lifetime and changes its attacks.',
  },
  {
    title: 'Selling & enhancing',
    body: `Selling refunds ${SELL_REFUND_PCT}% of placement and tier-upgrade costs, or 100% if the tower has never fired or paid income. Specialization and enhancement spending is not refunded. Past tier 3, towers can be enhanced forever: +${ENHANCE_DAMAGE_PCT}% damage per level, each level costing ${ENHANCE_COST_GROWTH_PCT}% of the last — the unbounded late-game gold sink.`,
  },
  {
    title: 'Relics',
    body: `Every ${RELIC_WAVE_INTERVAL} waves the ruins offer ${RELIC_OFFER_SIZE} relics (one more with Relic Cartography) — take one, reroll once, or bank gold for skipping. Relics last for the run only. At Crucible rank 1 or higher, slaying a guardian on its wave (6, 12, 18) leaves spoils that let you EXCHANGE one relic you carry for one of ${GUARDIAN_SPOILS_SIZE} on offer — never an extra relic. The ${RELIC_SEALS.reduce((n, seal) => n + seal.relics.length, 0)} transformative relics start sealed: ${RELIC_SEALS.map((seal) => `${seal.hint.toLowerCase()} to unseal ${seal.relics.map((r) => RELICS[r].name).join(' and ')}`).join('; ')}.`,
  },
  {
    title: 'Abilities',
    body:
      'Ability cooldowns only recover while a wave is live — build-phase downtime is free planning time, not free cooldown time. Cooldown reduction (meta and relics) therefore shortens real combat time between casts.',
  },
  {
    title: 'Wave affixes',
    body: 'From wave 6 on, some waves roll a modifier — the scouting report shows it before you commit. Hover the badge for exact numbers.',
  },
  {
    title: 'Victory & Endless',
    body: `Clearing wave ${VICTORY_WAVE} wins the run — bank it, or push into Endless where clearing every ${CATACLYSM_WAVE_INTERVAL}th wave strikes a Cataclysm: two dooms offered, you choose which becomes permanent. The next wave waits until you do.`,
  },
  {
    title: 'Sparks',
    body: `Every run that makes progress pays Sparks when it ends. Each cleared wave pays ${SPARKS_PER_WAVE_BASE} plus ${SPARKS_PER_WAVE_DEPTH_PCT / 100}× its wave number, so deep waves are worth far more than early ones; every wave past your best ever pays +${SPARKS_FRONTIER_BONUS} more. Kills add a little, victory adds 500, and Trials, the Crucible and Spark upgrades multiply the total.`,
  },
  {
    title: 'Contracts',
    body: 'Three goals stand from your second run on, each naming a target and its pay. Meet one during a run and it pays when that run ends, win or lose, then a new one takes its place. Unmet contracts wait for you. Between runs you may swap one on the Next run tab. Daily runs pay none.',
  },
  {
    title: 'Clearing ground',
    body: `Between waves, pick a rock, a tree or a wall to clear it away: you can build on the cell, and the horde can walk over it. The first costs ${CLEAR_COST} gold and each one after that ${CLEAR_COST_STEP} more. The offer says what it would do to the road. About one in six hides buried gold. Gorges, cairns and the sea stay where they are.`,
  },
  {
    title: 'Old enemies',
    body: 'Lose the Spire from wave 8 on, and whatever led that wave takes a name. It walks again in your next runs, a champion, a little before the wave it won. Felling it settles the score and pays Sparks, more for every Spire it has broken.',
  },
  {
    title: 'Calling a wave early',
    body: `From wave 3, once everything in a wave has come through the gate, you can call the next one onto its heels. The clear pays ${EARLY_GOLD_PCT}% more, and you give up the pause and the next blessing. It is not offered with a guardian on the road, or when the clear would bring a choice, such as a relic.`,
  },
  {
    title: 'Last stands',
    body: `Twelve short battles with fixed ground, gold, towers and enemies, found in the menu. Each has three stars, for holding, for letting nothing through and for doing it with few towers. The last four open as you collect stars. Stars can come from separate attempts and pay ✦${STAR_SPARKS} each, once. Your own run waits while you play one, as it does for the daily siege.`,
  },
  {
    title: 'The Crucible',
    body: `Opt-in heat, chosen on the Next run tab. Each rank adds +${CRUCIBLE_HP_PCT_PER_RANK}% enemy HP and +${CRUCIBLE_SPARK_PCT_PER_RANK}% Sparks, and a victory pays 1 Ember plus its rank at the next ascension. Your first victory opens rank 1; winning at a rank opens the next, up to ${CRUCIBLE_MAX_RANK}. The ladder is permanent — ascension never resets it. Rank milestones add named tiers — ${CRUCIBLE_TIERS.map((t) => `${t.name} (rank ${t.rank}: ${t.description})`).join('; ')}.`,
  },
  {
    title: 'Trials',
    body: `Opt-in handicaps chosen before a run, each paying bonus Sparks: ${TRIAL_IDS.map((t) => `${TRIALS[t].name} (+${TRIALS[t].sparkBonusPct}%)`).join(', ')}. Stack hardship, stack payout.`,
  },
  {
    title: 'Replays',
    body: 'Every run records its commands. Watch your last run from the run-over screen, paste a copied replay in Settings, or open a shared replay link — determinism plays it back exactly.',
  },
]

export function CodexModal({
  state,
  meta,
  focusEnemy,
  open = 'enemies',
  onClose,
}: {
  state: RunState
  meta: MetaState
  focusEnemy?: EnemyType | null
  open?: CodexTab
  onClose: () => void
}) {
  const [tab, setTab] = useState<CodexTab>(open)
  const bodyRef = useRef<HTMLDivElement | null>(null)

  // Effective vs base: when this run modifies a number (Spire Tree, relics,
  // cataclysms), show what YOUR towers actually do, with base alongside.
  const withBase = (effective: string | number, base: string | number) =>
    String(effective) === String(base) ? (
      <>{effective}</>
    ) : (
      <>
        {effective} <span className="codex-base">({base})</span>
      </>
    )
  const anyTowerModifiers =
    (Object.keys(TOWERS) as TowerType[]).some((t) => effectiveDamagePct(state, t) !== 100) ||
    state.relics.includes('quickdraw') ||
    state.vow === 'long_watch' ||
    state.relics.includes('longsight')

  useEffect(() => {
    if (tab === 'news') markNewsRead()
  }, [tab])

  // Opened from a wave-preview chip: land on that enemy's entry.
  useEffect(() => {
    if (!focusEnemy || !bodyRef.current) return
    const el = bodyRef.current.querySelector(`[data-codex-enemy="${focusEnemy}"]`)
    if (el) el.scrollIntoView({ block: 'center' })
  }, [focusEnemy])

  const enemies = (Object.entries(ENEMIES) as [EnemyType, EnemyDef][]).sort(
    ([, a], [, b]) => a.unlockWave - b.unlockWave || a.cost - b.cost,
  )

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal codex"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Codex"
        data-testid="codex-modal"
      >
        <div className="codex-head">
          <h2>Codex</h2>
          <div className="codex-tabs" role="tablist">
            {(['enemies', 'towers', 'relics', 'fields', 'mechanics', 'news'] as CodexTab[]).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                className={`codex-tab${tab === t ? ' active' : ''}`}
                data-testid={`codex-tab-${t}`}
                onClick={() => setTab(t)}
              >
                {t === 'enemies' ? 'Enemies' : t === 'towers' ? 'Towers' : t === 'relics' ? 'Relics' : t === 'fields' ? 'Battlefields' : t === 'news' ? 'What’s new' : 'Mechanics'}
              </button>
            ))}
          </div>
          <button className="panel-close" aria-label="Close the codex" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="codex-body" ref={bodyRef}>
          {tab === 'enemies' &&
            enemies.map(([type, def]) => (
              <div
                key={type}
                className={`codex-entry${focusEnemy === type ? ' focused' : ''}`}
                data-codex-enemy={type}
                data-testid={`codex-enemy-${type}`}
                data-focused={focusEnemy === type || undefined}
              >
                <div className="codex-entry-head">
                  <EnemyPortrait type={type} />
                  <strong>{def.name}</strong>
                  {def.flying && <span className="air-mark">✈</span>}
                  {(def.armor ?? 0) > 0 && <span className="armor-mark">▣</span>}
                  {def.elite && <span className="codex-elite">⚔ elite</span>}
                  <span className="codex-unlock">
                    {type === 'splitling' ? 'from Amalgams' : type.startsWith('boss') ? 'boss' : NATIVE_TRICKS[type] ? `${home(type)}, wave ${def.unlockWave}+` : `wave ${def.unlockWave}+`}
                  </span>
                </div>
                <div className="codex-stats">
                  <span title="Base HP — scales up every wave">♥ {def.hp}</span>
                  <span title="Speed in cells per second">→ {speedCps(def.speed)} c/s</span>
                  <span title="Damage to the Spire if it arrives">🏰 −{def.damage}</span>
                  <span title="Gold per kill">⛀ {def.bounty}{type === 'goldback' && ' × wave'}</span>
                  {def.pack > 1 && <span title="Spawns in groups of this many">×{def.pack} pack</span>}
                </div>
                {enemyTraits(type, def).map((t) => (
                  <p key={t} className="codex-trait">
                    {t}
                  </p>
                ))}
              </div>
            ))}

          {tab === 'towers' && (
            <>
              {anyTowerModifiers && (
                <p className="codex-note" data-testid="codex-modifier-note">
                  Numbers include this run's modifiers — Spire Tree, relics, cataclysms. Base values in parentheses.
                </p>
              )}
              <p className="codex-note codex-note-muted">
                DPS is per single target — splash and chain multiply it across every enemy hit; armor taxes fast
                firers hardest.
              </p>
              {(Object.keys(TOWERS) as TowerType[]).map((type) => {
                const def = TOWERS[type]
                const dmgPct = effectiveDamagePct(state, type)
                return (
                  <div key={type} className="codex-entry" data-testid={`codex-tower-${type}`}>
                    <div className="codex-entry-head">
                      <TowerPortrait type={type} />
                      <strong>{def.name}</strong>
                      {def.hitsAir ? <span className="air-mark" title="Can target fliers">✈</span> : <span className="codex-noair">ground only</span>}
                    </div>
                    <table className="codex-tiers">
                      <thead>
                        <tr>
                          <th>Tier</th>
                          <th>Cost</th>
                          <th>Dmg</th>
                          <th>DPS</th>
                          <th>Range</th>
                        </tr>
                      </thead>
                      <tbody>
                        {def.tiers.map((t, i) => {
                          const tier = (i + 1) as 1 | 2 | 3
                          const dmg = Math.floor((t.damage * dmgPct) / 100)
                          const range = effectiveTowerRange(state, type, tier)
                          const cd = effectiveTowerCooldown(state, type, tier)
                          const fires = t.damage > 0 && t.cooldown > 0
                          return (
                            <tr key={i}>
                              <td>{tier}</td>
                              <td>⛀ {t.cost}</td>
                              <td>{t.damage ? withBase(dmg, t.damage) : '—'}</td>
                              <td>{fires ? withBase(Math.round((dmg * 30) / cd), Math.round((t.damage * 30) / t.cooldown)) : '—'}</td>
                              <td>{t.range ? withBase(cells(range), cells(t.range)) : '—'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                    {specialProgression(type) && <p className="codex-trait">{specialProgression(type)}</p>}
                    {TOWER_SPECS[type]?.map((sp) => (
                      <p key={sp.id} className="codex-trait">
                        <strong>{sp.mastery ? 'Third path' : 'Path'} · {sp.name}</strong> (⛀ {sp.cost}): {sp.description}{sp.mastery && !pathOpen(state, type, sp.id) && ` Opens after ${MASTERY_WAVES} waves cleared with one standing (${Math.min(MASTERY_WAVES, meta.towerWaves?.[type] ?? 0)} banked).`}
                      </p>
                    ))}
                    {TOWER_NOTES[type] && <p className="codex-trait">{TOWER_NOTES[type]}</p>}
                  </div>
                )
              })}
            </>
          )}

          {tab === 'relics' && (
            <>
              <p className="codex-trait" data-testid="codex-relic-count">
                Every {RELIC_WAVE_INTERVAL} waves the Spire offers {RELIC_OFFER_SIZE} relics — pick one, or skip for
                gold. Relics you hold this run are marked ✦ ({state.relics.length} of{' '}
                {Object.keys(RELICS).length} held). Sealed relics (🔒) join your offers once you break their seal.
              </p>
              <h3 className="codex-rarity">Bonds</h3>
              <p className="codex-trait">Some relics belong together. Hold both halves and the pair does something neither does alone, and every tower deals +{BOND_DAMAGE_PCT}% damage besides. A relic you hold sometimes calls its other half to the table.</p>
              <ul className="bonds" data-testid="codex-bonds">{BOND_IDS.map((bond) => <BondEntry key={bond} bond={bond} held={rules16(state) ? state.relics : []} />)}</ul>
              {(['legendary', 'rare', 'common'] as const).map((rarity) => (
                <div key={rarity}>
                  <h3 className={`codex-rarity ${rarity}`}>{rarity}</h3>
                  {(Object.entries(RELICS) as [RelicId, (typeof RELICS)[RelicId]][])
                    .filter(([, def]) => def.rarity === rarity)
                    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
                    .map(([id, def]) => (
                      <div
                        key={id}
                        className={`codex-entry${state.relics.includes(id) ? ' owned' : ''}`}
                        data-testid={`codex-relic-${id}`}
                      >
                        <div className="codex-entry-head">
                          <RelicSigil id={id} />
                          <strong>
                            {def.name}
                            {state.relics.includes(id) && <span className="codex-owned"> ✦ held</span>}
                            {(state.sealedRelics ?? []).includes(id) && (
                              <span className="codex-owned" data-testid={`codex-sealed-${id}`}>
                                {' '}🔒 sealed — {RELIC_SEALS.find((seal) => seal.relics.includes(id))?.hint}
                              </span>
                            )}
                          </strong>
                        </div>
                        <p className="codex-trait">{def.description}</p>
                      </div>
                    ))}
                </div>
              ))}
            </>
          )}

          {tab === 'fields' && (
            <>
              <p className="codex-note">The battlefield sets the rules of the ground; the run's seed draws the layout. They open as you progress.</p>
              {(Object.keys(BIOMES) as BiomeId[]).map((b) => (
                <div key={b} className="codex-entry codex-field" data-testid={`codex-field-${b}`}>
                  <FieldPortrait biome={b} />
                  <div>
                    <strong>{BIOMES[b].name}</strong>
                    <p className="codex-trait">{BIOMES[b].description}</p>
                    {BIOMES[b].unlockHint && <p className="codex-trait">Opens: {BIOMES[b].unlockHint}</p>}
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'news' && NEWS.map((n) => (
            <div key={n.title} className="codex-entry">
              <div className="codex-entry-head">
                <strong>{n.title}</strong>
              </div>
              <p className="codex-trait">{n.body}</p>
            </div>
          ))}
          {tab === 'mechanics' && (
            <>
              {MECHANICS.map((m) => (
                <div key={m.title} className="codex-entry" data-testid={`codex-mechanic-${m.title.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
                  <div className="codex-entry-head">
                    <strong>{m.title}</strong>
                  </div>
                  <p className="codex-trait">{m.title === 'Gold on the ground' && (state.rulesVersion ?? 4) >= 5 ? '95% of adjusted bounty banks automatically; the remaining 5% is an optional pickup. Sweep bonuses with your pointer or finger. Coins wait through planning and expire after 20 seconds of combat. Collector’s Reach and Spire Magnet apply to these bonuses. Wave clears and Mints pay directly.' : m.title === 'Tower specialization' && (state.rulesVersion ?? 4) >= 5 ? 'Combat towers choose a path from tier 2. After wave 2, your first specialization costs only 20 gold. The commission is spent for the run, even if the tower is sold.' : m.body}</p>
                </div>
              ))}
              <div className="codex-entry">
                <div className="codex-entry-head">
                  <strong>Ability reference</strong>
                </div>
                {(Object.entries(ABILITIES) as [Parameters<typeof effectiveAbilityCooldown>[1], (typeof ABILITIES)[keyof typeof ABILITIES]][]).map(
                  ([id, a]) => (
                    <p key={a.name} className="codex-trait">
                      <strong>{a.name}</strong> — {withBase(secs(effectiveAbilityCooldown(state, id)), secs(a.cooldown))} cooldown
                      {a.damage ? `, ${a.damage} damage in ${cells(a.radius)} cells` : ''}
                      {a.slowFactor ? `, slows to ${a.slowFactor}% for ${secs(a.slowTicks ?? 0)} in ${cells(a.radius)} cells` : ''}
                      {a.hastePct ? `, towers within ${cells(a.radius)} cells reload ${a.hastePct}% faster and shake off jams (earned by keeping ${STANDARD_CONTRACTS} contracts)` : ''}
                      {id === 'rampart' ? `, walls one cell of road or open ground: the horde goes round, or waits if there is no way. Fliers and guardians ignore it (earned by keeping ${RAMPART_CONTRACTS} contracts)` : ''}
                      {a.durationTicks ? `, lasts ${secs(a.durationTicks)}` : ''}
                    </p>
                  ),
                )}
              </div>
              <div className="codex-entry" data-testid="codex-mechanic-vows">
                <div className="codex-entry-head">
                  <strong>Vows</strong>
                </div>
                <p className="codex-trait">From your second run on, one of three vows may be taken before the first wave. Each is a trade that lasts the whole run.</p>
                {(Object.keys(VOWS) as VowId[]).map((id) => (
                  <p key={id} className="codex-trait codex-doom">
                    <ChoiceSigil kind="vow" id={id} />
                    <span><strong>{VOWS[id].name}.</strong> {VOWS[id].gain} {VOWS[id].price}</span>
                  </p>
                ))}
              </div>
              <div className="codex-entry" data-testid="codex-mechanic-formations">
                <div className="codex-entry-head">
                  <strong>Formations</strong>
                </div>
                <p className="codex-trait">From wave {FORMATION_FIRST_WAVE}, many waves march in formation. The scouting report names it, and clearing the wave pays {FORMATION_GOLD_PCT}% more.</p>
                {Object.values(FORMATIONS).map((f) => (
                  <p key={f.name} className="codex-trait">
                    <strong>{f.name}</strong> — {f.tell}.
                  </p>
                ))}
              </div>
              <div className="codex-entry" data-testid="codex-mechanic-doctrines">
                <div className="codex-entry-head">
                  <strong>Doctrines</strong>
                </div>
                <p className="codex-trait">From wave 2, one doctrine may be chosen in Plan. It holds for the rest of the run.</p>
                {(Object.keys(DOCTRINES) as DoctrineId[]).map((id) => (
                  <p key={id} className="codex-trait codex-doom">
                    <ChoiceSigil kind="doctrine" id={id} />
                    <span><strong>{DOCTRINES[id].name}.</strong> {DOCTRINES[id].description}</span>
                  </p>
                ))}
              </div>
              <div className="codex-entry" data-testid="codex-mechanic-assaults">
                <div className="codex-entry-head">
                  <strong>Assaults</strong>
                </div>
                <p className="codex-trait">After waves 6, 12 and 18, three assaults are put forward. Taking one makes the next three waves harder, and outlasting them pays. Sending the next wave without one is always allowed.</p>
                {(Object.keys(ASSAULTS) as AssaultId[]).map((id) => (
                  <p key={id} className="codex-trait codex-doom">
                    <ChoiceSigil kind="assault" id={id} />
                    <span><strong>{ASSAULTS[id].name}.</strong> {ASSAULTS[id].danger} <em>Outlast it: {ASSAULTS[id].reward}</em></span>
                  </p>
                ))}
              </div>
              <div className="codex-entry">
                <div className="codex-entry-head">
                  <strong>Trials</strong>
                </div>
                {Object.values(TRIALS).map((t) => (
                  <p key={t.name} className="codex-trait">
                    <strong>{t.name}</strong> — {t.description} (+{t.sparkBonusPct}% ✦)
                  </p>
                ))}
              </div>
              <div className="codex-entry">
                <div className="codex-entry-head">
                  <strong>Wave affixes</strong>
                </div>
                {Object.values(AFFIXES).map((a) => (
                  <p key={a.name} className="codex-trait">
                    <strong>{a.name}</strong> — {a.description}
                  </p>
                ))}
              </div>
              <div className="codex-entry">
                <div className="codex-entry-head">
                  <strong>Cataclysms (Endless)</strong>
                </div>
                {(Object.keys(CATACLYSMS) as CataclysmId[]).map((id) => (
                  <p key={id} className="codex-trait codex-doom">
                    <DoomSigil id={id} />
                    <span><strong>{CATACLYSMS[id].name}.</strong> {CATACLYSMS[id].description}</span>
                  </p>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

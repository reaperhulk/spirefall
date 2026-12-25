import { bonded, bondsCompletedBy, callPartner, LEDGER_BOND_CAP } from './bonds'
import { CHAMPION_BOUNTY, championDue, championHp, championsMend, crownChampion } from './champions'
import { rules14, ASSAULTS, assaultOn, boonPool, canSpecialize, familyRelicsAvailable, goldbackDue, GUARDIAN_MILESTONES, modernRules, relicPool, rules6, rules7, rules8, specializationCost, swappableRelics, warSupply } from './campaign'
import { BUILD_FAMILIES } from '../data/buildFamilies'
import { navigation } from './navigation'
import { COMMAND_CHARGES, COMMAND_RECHARGE_TICKS, commandChargeCap, DOCTRINES } from '../data/doctrines'
import {
  ABILITIES,
  specForTower,
  BASE_WAVE_BUDGET,
  AFFIX_SHIELD_BONUS,
  CATACLYSM_IDS,
  CATACLYSM_WAVE_INTERVAL,
  ENEMIES,
  enhanceCost,
  COMBO_WINDOW_TICKS,
  EXECUTE_BONUS_PCT,
  HEADSMAN_BOUNTY_MULT,
  HEADSMAN_COOLDOWN_TICKS,
  EXECUTE_COOLDOWN_TICKS,
  EXECUTE_THRESHOLD_PCT,
  ENDLESS_BUDGET_GROWTH_PCT,
  hpGrowthPct,
  RELICS,
  DEEP_POCKETS_GOLD_PCT,
  FIELD_MEDICINE_KNIT_HP,
  RELIC_OFFER_SIZE,
  RELIC_WAVE_INTERVAL,
  GUARDIAN_SPOILS_SIZE,
  SPARKS_FRONTIER_BONUS,
  SPARKS_PER_WAVE_BASE,
  SPARKS_PER_WAVE_DEPTH_PCT,
  relicSkipGold,
  REPAIR_CASTS_PER_WAVE,
  REPAIR_MAX_PER_CAST,
  CRUCIBLE_HP_PCT_PER_RANK,
  crucibleTiersAt,
  GOLDEN_LEDGER_CAP,
  GOLDEN_LEDGER_PCT,
  CRUCIBLE_SPARK_PCT_PER_RANK,
  TRIAL_IRON_HP_PCT,
  TRIAL_SWIFT_SPEED_PCT,
  TRIALS,
  repairCostPerHp,
  SELL_REFUND_PCT,
  TOWERS,
  towerInvested,
  towerTier,
  VICTORY_WAVE,
  WAVE_BUDGET_GROWTH_PCT,
  WAVE_CLEAR_GOLD_BASE,
  WAVE_CLEAR_GOLD_PER_WAVE,
  BOON_MASONS_HP,
  BOON_RUST_SHIELD,
  WAVE_CLEAR_KNIT_HP,
} from '../data/content'
import {
  beamFire,
  beamVent,
  tickCoins,
  bossMechanics,
  carrierBroods,
  sappersThrow,
  castAbility,
  collectDead,
  drawRelicOffer,
  enemyAuras,
  moveEnemies,
  tickStatuses,
  towersFire,
} from './combat'
import { cloneRun } from './clone'
import { VENT_DAMAGE_BASE, VENT_PERIOD_TICKS, VENT_RADIUS } from '../data/biomes'
import { guardShrine, settleShrine } from './shrine'
import { cellIndex, canPlaceTower, cellCenter, distSq, inBounds, sameCell } from './grid'
import { breachCell, breachPath, gateFor } from './breach'
import { getRunMap } from './mapgen'
import { rampartRefusal, tickRampart } from './rampart'
import { formationDue, formationGold, formUp, type FormationId } from './formations'
import { applyWare, peddlerArrives } from './peddler'
import { countWave, pathOpen } from './mastery'
import { decreed, decreeOf, giantHealth, thinOut } from './decrees'
import { canCallEarly, earlyGold } from './early'
import { cacheUnder, clearCost, clearRefusal } from './clearing'
import { standOf, standWave } from './stands'
import { recastNatives, SHELL_PLATES, VENT_MEND_PCT } from './natives'
import { takeVow, vowDebt, vowOf, vowOpen, vowOptions } from './vows'
import type { MapDef } from '../data/maps'
import type { AbilityId, AffixId, CataclysmId, ChampionTrait, Command, EnemyType, GameEvent, PendingSpawn, RelicId, RunState, StepResult, Targeting, Tower } from './types'
import { nextInt } from './rng'
import { encounterHp, bossForWave, affixHpPct, affixSpeedPct, drawBoonOffer, generateWave, type GeneratedWave } from './waves'

export const TICKS_PER_SECOND = 30

const TARGETING_MODES: Targeting[] = ['first', 'last', 'strongest', 'weakest', 'nearest', 'elites']

function isTerminal(state: RunState): boolean {
  return state.phase === 'defeat' || state.phase === 'victory'
}

// Advance the simulation exactly one tick. Pure at the boundary: the input
// state is never mutated (we clone, then mutate the draft), invalid commands
// emit command_rejected instead of throwing, and all randomness comes from
// the streams inside the state.
export function step(state: RunState, commands: Command[]): StepResult {
  const events: GameEvent[] = []
  const s = cloneRun(state)
  s.tick += 1
  const map = getRunMap(s)

  for (const command of commands) applyCommand(s, command, events)

  if (s.phase === 'wave') {
    const field = navigation(map, s.towers).field
    spawnDue(s, events)
    moveEnemies(s, map, s.rampart ? navigation(map, s.towers, s.rampart.cell).field : field, events)
    tickRampart(s, events)
    guardShrine(s, events)
    ventsErupt(s, map, events)
    if (s.spireHp === 0) {
      endRun(s, events)
    } else {
      enemyAuras(s, events)
      bossMechanics(s, events)
      sappersThrow(s, events)
      championsMend(s)
      carrierBroods(s, events)
      towersFire(s, map, field, events)
      beamFire(s, map, events)
      collectDead(s, events)
      checkWaveEnd(s, events)
    }
  }

  // Combo window: silence breaks the streak — a wave-clear pause doesn't
  // tick it down (build phase is planning time, not a dropped combo).
  if (s.phase === 'wave' && s.comboTicks > 0) {
    s.comboTicks -= 1
    if (s.comboTicks === 0) s.combo = 0
  }
  if (s.phase === 'wave' && (s.commandCharges ?? COMMAND_CHARGES) < commandChargeCap(s.mods)) {
    s.commandRecharge = (s.commandRecharge ?? 0) + 1
    const recovery = Math.max(30, Math.floor(COMMAND_RECHARGE_TICKS * (100 - s.mods.overchargeCdPct) / 100))
    if (s.commandRecharge >= recovery) {
      // Legacy default (0, not COMMAND_CHARGES) is pinned by old replays; every
      // run since command charges shipped carries the field.
      s.commandCharges = (s.commandCharges ?? 0) + 1
      s.commandRecharge = 0
    }
  }
  // The execute blade recovers on wave time, like everything active.
  if (s.phase === 'wave' && s.executeCd > 0) s.executeCd -= 1
  // The beam barrel doesn't care what phase the war is in: build-phase
  // downtime vents it too (the wave path vents inside beamFire).
  if (s.phase === 'build') beamVent(s)
  // Coins tick in both live phases: leftovers can be swept up during the
  // build pause, but the clock never stops for them.
  if (s.phase === 'build' || s.phase === 'wave') tickCoins(s, map, events)

  for (const event of events) if (event.type === 'enemy_reached_spire') {
    s.leaks ??= []
    if (s.waveStats) s.waveStats.damageTaken += event.damage
    if (s.leaks.length < 512) s.leaks.push({ tick: s.tick, wave: s.wave, enemy: event.enemy, damage: event.damage })
  }
  tickStatuses(s)
  return { state: s, events }
}

function reject(command: Command, reason: string, events: GameEvent[]): void {
  events.push({ type: 'command_rejected', command, reason })
}

function applyCommand(s: RunState, command: Command, events: GameEvent[]): void {
  if (isTerminal(s)) {
    reject(command, 'run is over', events)
    return
  }
  const map = getRunMap(s)

  switch (command.type) {
    case 'abandon_run': {
      // Concede: the run ends now and pays sparks for progress so far. If
      // the victory wave was already cleared, the cycle still counts as won.
      s.spireHp = 0
      endRun(s, events)
      return
    }

    case 'choose_assault': {
      if (!modernRules(s) || s.phase !== 'build' || !s.assaultOffer || !Object.hasOwn(ASSAULTS, command.assault)) return reject(command, 'no assault choice available', events)
      const breach = command.assault === 'second_front' ? breachCell(s, map) : null
      if (command.assault === 'second_front' && !breach) return reject(command, 'no ground for a second gate', events)
      s.assault = { id: command.assault, fromWave: s.wave, untilWave: s.wave + 3, ...(breach ? { breach } : {}) }
      s.assaultOffer = false
      events.push({ type: 'assault_chosen', assault: command.assault })
      return
    }
    case 'requisition': {
      const tower = s.towers.find(t => t.id === command.id)
      if (s.phase !== 'wave' || warSupply(s) < 1 || !tower || TOWERS[tower.type].support || tower.overcharged) return reject(command, 'requires a supply crate and an unarmed combat tower during combat', events)
      s.supply = warSupply(s) - 1
      tower.cooldown = 0
      tower.overcharged = true
      if ((tower.jamTicks ?? 0) > 0) {
        tower.jamTicks = 0
        events.push({ type: 'jam_cleared', id: tower.id, at: cellCenter(tower.cell) })
      }
      events.push({ type: 'doctrine_trigger', doctrine: 'war_economy', id: tower.id, at: cellCenter(tower.cell) })
      return
    }
    case 'defend_shrine': {
      if (s.phase !== 'build' || s.shrine?.status !== 'offered') return reject(command, 'no shrine available', events)
      s.shrine.status = 'active'
      s.shrine.wave = s.wave + 1
      return
    }
    case 'buy_ware': {
      const offer = s.phase === 'build' ? s.peddler?.wares[command.index] : undefined
      if (!offer) return reject(command, 'no such ware', events)
      if (offer.sold) return reject(command, 'already bought', events)
      if (s.relicOffer !== null) return reject(command, 'a relic must be chosen first', events)
      if (s.gold < offer.price) return reject(command, 'not enough gold', events)
      s.gold -= offer.price
      offer.sold = true
      s.waresBought = (s.waresBought ?? 0) + 1
      events.push({ type: 'ware_bought', ware: offer.ware, price: offer.price })
      if (offer.relic && !s.relics.includes(offer.relic)) gainRelic(s, offer.relic, events)
      else applyWare(s, offer.ware)
      return
    }
    case 'take_vow': {
      if (!vowOpen(s)) return reject(command, 'vows are taken before the first wave', events)
      if (!vowOptions(s).includes(command.vow)) return reject(command, 'vow not offered', events)
      takeVow(s, command.vow)
      events.push({ type: 'vow_taken', vow: command.vow })
      return
    }
    case 'choose_doctrine': {
      if (s.stand) return reject(command, 'a stand is fought without a doctrine', events)
      if (s.phase !== 'build' || s.wave < 2 || s.doctrine) return reject(command, 'choose one doctrine during planning after wave 2', events)
      if (!Object.hasOwn(DOCTRINES, command.doctrine)) return reject(command, 'unknown doctrine', events)
      s.doctrine = command.doctrine
      if (s.doctrine === 'storm' && !s.availableTowers.includes('tesla')) s.availableTowers.push('tesla')
      if (s.doctrine === 'war_economy') {
        s.mods.goldPct += 15
        s.mods.damagePct -= 5
        if (!s.availableTowers.includes('mint')) s.availableTowers.push('mint')
      }
      events.push({ type: 'doctrine_chosen', doctrine: s.doctrine })
      return
    }
    case 'start_wave': {
      if (s.phase !== 'build') return reject(command, `phase is ${s.phase}`, events)
      // The world must settle before the next wave fields under it.
      if (s.cataclysmOffer !== null) return reject(command, 'a Cataclysm must be chosen first', events)
      const { wave, waveBudget, fielded } = nextWaveBudget(s)
      s.wave = wave
      s.waveBudget = waveBudget
      s.hpScalePct = hpScaleFor(s, wave)
      const generated = fieldWave(s, wave, fielded)
      s.rng.waves = generated.rng
      s.activeAffix = generated.affix
      if (generated.formation) s.formation = generated.formation
      s.pendingSpawns = generated.spawns.map((p) => ({ ...p, tick: s.tick + p.tick }))
      s.phase = 'wave'
      if (modernRules(s)) {
        s.assaultOffer = false // sending the standard assault is a valid choice
        s.waveStats = { wave, kills: 0, bankedGold: 0, bonusCollected: 0, bonusMissed: 0, damageTaken: 0 }
        for (const t of s.towers) { t.waveShots = 0; t.waveDamage = 0; t.waveBlocked = 0 }
      }
      s.repairsThisWave = 0
      delete s.peddler // the cart does not wait for the horde
      s.boonOffer = null // starting unchosen forfeits the offer — skipping is free
      // A streak carried across the break gets a fresh window — the build
      // pause froze it, and the opening spawns need time to reach the guns.
      if (s.combo > 0) s.comboTicks = COMBO_WINDOW_TICKS
      events.push({ type: 'wave_started', wave, spawnCount: s.pendingSpawns.length, affix: generated.affix, ...(generated.formation ? { formation: generated.formation } : {}) })
      return
    }

    case 'call_wave': {
      if (!canCallEarly(s)) return reject(command, 'the next wave cannot be called yet', events)
      const before = s.gold
      s.gold += earlyGold(s)
      payWaveClear(s, events, false)
      s.activeBoon = null
      const nextBoons = drawBoonOffer(s.rng.boons, boonPool(s))
      s.rng.boons = nextBoons.rng
      delete s.rampart
      if (s.formation) s.formationsBroken = (s.formationsBroken ?? 0) + 1
      delete s.formation
      countWave(s)
      s.wavesCalled = (s.wavesCalled ?? 0) + 1
      events.push({ type: 'wave_called', wave: s.wave + 1, gold: s.gold - before })
      // The wave behind counts as cleared only once its stragglers fall.
      s.phase = 'build'
      return applyCommand(s, { type: 'start_wave' }, events)
    }

    case 'place_tower': {
      const def = Object.prototype.hasOwnProperty.call(TOWERS, command.tower) ? TOWERS[command.tower] : null
      if (!def) return reject(command, 'unknown tower type', events)
      if (!s.availableTowers.includes(command.tower)) return reject(command, 'tower not unlocked', events)
      const cost = def.tiers[0].cost
      if (s.gold < cost) return reject(command, 'not enough gold', events)
      const placement = canPlaceTower(s, map, command.cell, command.tower)
      if (!placement.ok) return reject(command, placement.reason, events)
      const id = s.nextEntityId
      s.nextEntityId += 1
      s.gold -= cost
      s.towers.push({
        id,
        type: command.tower,
        tier: 1,
        spec: null,
        enhance: 0,
        cell: { ...command.cell },
        cooldown: 0,
        // The lance's whole identity is holding one mark — 'first' would
        // bounce its ramp off every fresh spawn. It ships aimed at the
        // strongest; everything else keeps the classic default.
        targeting: command.tower === 'lance' ? 'strongest' : 'first',
        kills: 0,
        damageDealt: 0,
        shots: 0,
      })
      // Placement changed the maze: force enemies to re-path from their cells.
      if (!def.laid) for (const e of s.enemies) e.targetCell = null
      events.push({ type: 'tower_placed', id, tower: command.tower, cell: { ...command.cell } })
      return
    }

    case 'upgrade_tower': {
      const tower = s.towers.find((t) => t.id === command.id)
      if (!tower) return reject(command, 'no such tower', events)
      if (tower.tier >= 3) {
        // Tier 3 towers enhance indefinitely — the unbounded gold sink.
        const cost = enhanceCost(tower.type, tower.enhance)
        if (s.gold < cost) return reject(command, 'not enough gold', events)
        s.gold -= cost
        tower.enhance += 1
        events.push({ type: 'tower_enhanced', id: tower.id, level: tower.enhance, cost })
        return
      }
      const nextTier = (tower.tier + 1) as 2 | 3
      const cost = towerTier(tower.type, nextTier).cost
      if (s.gold < cost) return reject(command, 'not enough gold', events)
      s.gold -= cost
      tower.tier = nextTier
      events.push({ type: 'tower_upgraded', id: tower.id, tier: nextTier })
      return
    }

    case 'specialize_tower': {
      const tower = s.towers.find((t) => t.id === command.id)
      if (!tower) return reject(command, 'no such tower', events)
      if (!canSpecialize(s, tower)) return reject(command, modernRules(s) ? 'specializations open at tier 2' : 'specializations open at tier 3', events)
      const def = specForTower(tower.type, command.spec)
      if (!def) return reject(command, 'unknown specialization for this tower', events)
      if (!pathOpen(s, tower.type, def.id)) return reject(command, 'this path is not open yet', events)
      const cost = specializationCost(s, tower, def.id)
      if (s.gold < cost) return reject(command, 'not enough gold', events)
      s.gold -= cost
      if (modernRules(s) && s.wave >= 2) s.commissionUsed = true
      tower.spec = def.id
      events.push({ type: 'tower_specialized', id: tower.id, spec: def.id, cost })
      return
    }

    case 'choose_boon': {
      if (s.phase !== 'build') return reject(command, 'boons are chosen before the wave', events)
      if (s.boonOffer === null) return reject(command, 'no boon on offer', events)
      if (!s.boonOffer.includes(command.boon)) return reject(command, 'boon not offered', events)
      s.activeBoon = command.boon
      s.boonOffer = null
      events.push({ type: 'boon_chosen', boon: command.boon })
      return
    }

    case 'set_collect': {
      // The collector is wherever the hand is — free-form, clamped to the
      // board, null when the pointer leaves.
      s.collectAt = command.at
        ? {
            x: Math.max(0, Math.min(map.width * 1000, Math.floor(command.at.x))),
            y: Math.max(0, Math.min(map.height * 1000, Math.floor(command.at.y))),
          }
        : null
      return
    }

    case 'set_beam': {
      // Aiming is free-form: on with a target, off with null. Clamped so a
      // wild pointer can't serialize an off-map aim point.
      s.beamTarget = command.target
        ? {
            x: Math.max(0, Math.min(map.width * 1000, Math.floor(command.target.x))),
            y: Math.max(0, Math.min(map.height * 1000, Math.floor(command.target.y))),
          }
        : null
      return
    }

    case 'execute_enemy': {
      if (s.phase !== 'wave') return reject(command, 'nothing to execute outside a wave', events)
      if (s.executeCd > 0) return reject(command, 'the blade is not ready', events)
      const enemy = s.enemies.find((e) => e.id === command.id)
      if (!enemy || enemy.hp <= 0) return reject(command, 'no such enemy', events)
      if (enemy.phased) return reject(command, 'nothing hits what is not there', events)
      if (enemy.hp * 100 > enemy.maxHp * EXECUTE_THRESHOLD_PCT) return reject(command, 'not wounded enough', events)
      // The finish: hp to zero — collectDead books the kill exactly like any
      // other (bounty, combo, tallies) — plus the bonus for the aimed hand.
      const headsman = s.relics.includes('headsmans_due')
      const bonus = Math.floor((ENEMIES[enemy.type].bounty * EXECUTE_BONUS_PCT) / 100) * (headsman ? HEADSMAN_BOUNTY_MULT : 1)
      if (headsman) for (const id of Object.keys(s.abilities) as AbilityId[]) s.abilities[id] = Math.max(0, s.abilities[id]! - HEADSMAN_COOLDOWN_TICKS)
      enemy.hp = 0
      s.gold += bonus
      // Quick Hands (Ash) shortens the blade's recovery.
      s.executeCd = Math.max(1, Math.floor((EXECUTE_COOLDOWN_TICKS * (100 - s.mods.executeCdPct)) / (bonded(s, 'axe_and_hourglass') ? 200 : 100)))
      events.push({ type: 'enemy_executed', id: enemy.id, at: { ...enemy.pos }, bonus })
      return
    }

    case 'overcharge_tower': {
      const tower = s.towers.find((t) => t.id === command.id)
      if (!tower) return reject(command, 'no such tower', events)
      if (TOWERS[tower.type].support) return reject(command, 'support towers cannot overcharge', events)
      if (tower.overcharged) return reject(command, 'already overcharged', events)
      if ((tower.overchargeCd ?? 0) > 0) return reject(command, 'overcharge recharging', events)
      if ((s.commandCharges ?? COMMAND_CHARGES) <= 0) return reject(command, 'command charges recharging', events)
      s.commandCharges = (s.commandCharges ?? COMMAND_CHARGES) - 1
      tower.overcharged = true
      if ((tower.jamTicks ?? 0) > 0) {
        tower.jamTicks = 0
        events.push({ type: 'jam_cleared', id: tower.id, at: cellCenter(tower.cell) })
      }
      events.push({ type: 'tower_overcharged', id: tower.id, cell: tower.cell })
      return
    }

    case 'sell_tower': {
      const index = s.towers.findIndex((t) => t.id === command.id)
      if (index === -1) return reject(command, 'no such tower', events)
      const tower = s.towers[index]!
      // A tower that never acted (no shots; for mints, no payouts) sells for
      // its full price — misplacements are a free undo until it does something.
      const refundPct = sellRefundPct(s, tower)
      const refund = Math.floor((towerInvested(tower.type, tower.tier) * refundPct) / 100)
      s.towers.splice(index, 1)
      s.gold += refund
      for (const e of s.enemies) e.targetCell = null // maze opened up; re-path
      events.push({ type: 'tower_sold', id: tower.id, refund })
      return
    }

    case 'move_tower': {
      const tower = s.towers.find((t) => t.id === command.id)
      if (!tower) return reject(command, 'no such tower', events)
      if (s.phase !== 'build') return reject(command, 'towers move between waves', events)
      if (sameCell(tower.cell, command.cell)) return reject(command, 'it already stands there', events)
      const others = { ...s, towers: s.towers.filter((t) => t !== tower) }
      const placement = canPlaceTower(others, getRunMap(s), command.cell, tower.type)
      if (!placement.ok) return reject(command, placement.reason, events)
      const cost = moveCost(s, tower)
      if (s.gold < cost) return reject(command, 'not enough gold', events)
      s.gold -= cost
      const from = tower.cell
      tower.cell = { ...command.cell }
      events.push({ type: 'tower_moved', id: tower.id, from, cell: { ...command.cell }, cost })
      return
    }

    case 'clear_rock': {
      const map = getRunMap(s)
      const refusal = clearRefusal(s, map, command.cell)
      if (refusal) return reject(command, refusal, events)
      const cost = clearCost(s)
      s.gold -= cost
      const index = cellIndex(map, command.cell)
      const cache = cacheUnder(s, index)
      s.cleared = [...(s.cleared ?? []), index]
      s.gold += cache
      if (cache > 0) s.cachesFound = (s.cachesFound ?? 0) + 1
      events.push({ type: 'rock_cleared', cell: { ...command.cell }, cost, ...(cache > 0 ? { cache } : {}) })
      return
    }

    case 'repair_spire': {
      // No Mercy trial: the crews were left behind. Damage is forever.
      if (s.trials.includes('no_mercy')) {
        return reject(command, 'No Mercy — the Spire cannot be repaired', events)
      }
      // Under fire the crews manage only a couple of patches — gold cannot
      // tank a wave. Between waves they work freely.
      if (s.phase === 'wave' && s.repairsThisWave >= REPAIR_CASTS_PER_WAVE + s.mods.repairCasts) {
        return reject(command, 'repair crews exhausted until the wave clears', events)
      }
      const missing = s.spireMaxHp - s.spireHp
      const perHp = repairCostPerHp(s.wave)
      const affordable = Math.floor(s.gold / perHp)
      const amount = Math.min(REPAIR_MAX_PER_CAST, missing, affordable)
      if (amount <= 0) {
        return reject(command, missing === 0 ? 'spire is at full health' : 'not enough gold', events)
      }
      const cost = amount * perHp
      s.gold -= cost
      s.spireHp += amount
      if (s.phase === 'wave') s.repairsThisWave += 1
      events.push({ type: 'spire_repaired', amount, cost, spireHp: s.spireHp })
      return
    }

    case 'set_targeting': {
      const tower = s.towers.find((t) => t.id === command.id)
      if (!tower) return reject(command, 'no such tower', events)
      if (!TARGETING_MODES.includes(command.targeting)) return reject(command, 'unknown targeting mode', events)
      tower.targeting = command.targeting
      return
    }

    case 'cast_ability': {
      if (s.phase !== 'wave') return reject(command, 'can only cast during a wave', events)
      if (!Object.prototype.hasOwnProperty.call(ABILITIES, command.ability))
        return reject(command, 'unknown ability', events)
      if (!Object.prototype.hasOwnProperty.call(s.abilities, command.ability))
        return reject(command, 'ability not equipped', events)
      if (s.abilities[command.ability]! > 0) return reject(command, 'ability on cooldown', events)
      if (!inBounds(map, command.cell)) return reject(command, 'out of bounds', events)
      if (command.ability === 'rampart') {
        const refusal = rampartRefusal(s, map, command.cell)
        if (refusal) return reject(command, refusal, events)
      }
      castAbility(s, command.ability, command.cell, events)
      return
    }

    case 'choose_cataclysm': {
      if (s.cataclysmOffer === null) return reject(command, 'no cataclysm pending', events)
      if (!s.cataclysmOffer.includes(command.cataclysm)) return reject(command, 'not among the offered dooms', events)
      const cataclysm = command.cataclysm
      s.cataclysmOffer = null
      s.cataclysms.push(cataclysm)
      if (cataclysm === 'dampening') s.mods.damagePct -= 10
      if (cataclysm === 'crumbling') {
        s.spireMaxHp = Math.max(1, s.spireMaxHp - 2)
        s.spireHp = Math.max(1, Math.min(s.spireHp, s.spireMaxHp))
      }
      events.push({ type: 'cataclysm_struck', cataclysm, wave: s.wave })
      return
    }

    case 'reroll_relic': {
      if (s.relicOffer === null) return reject(command, 'no relic offer pending', events)
      if (s.relicSpoils) return reject(command, 'spoils cannot be rerolled', events)
      if (s.relicRerolled) return reject(command, 'offer already rerolled', events)
      if (command.focus !== undefined && command.focus !== s.doctrine) return reject(command, 'focus must match your doctrine', events)
      if (command.focus && familyRelicsAvailable(s, command.focus).length === 0) return reject(command, 'no focus relics left to offer', events)
      const cost = command.focus ? Math.ceil(relicSkipGold(s.wave) * 3 / 2) : relicSkipGold(s.wave)
      if (s.gold < cost) return reject(command, 'not enough gold', events)
      s.gold -= cost
      const pool = relicPool(s)
      s.relicOffer = drawRelicOffer(s, pool, Math.min(relicOfferSize(s), pool.length)) as RelicId[]
      if (command.focus) {
        const preferred = BUILD_FAMILIES[command.focus].relics.filter(r => pool.includes(r))
        if (preferred.length && !s.relicOffer.some(r => preferred.includes(r))) {
          const chosen = drawRelicOffer(s, preferred, 1)[0] as RelicId
          // Keep the normal offer's rare-or-better pity floor: replace a
          // common slot first, or one of several rare-or-better choices.
          const common = s.relicOffer.findIndex(r => RELICS[r].rarity === 'common')
          s.relicOffer[common >= 0 ? common : s.relicOffer.length - 1] = chosen
        }
      }
      s.relicRerolled = true
      if (!command.focus) s.relicOffer = callPartner(s, s.relicOffer, pool)
      events.push({ type: 'relic_offered', options: [...s.relicOffer] })
      return
    }

    case 'choose_relic': {
      if (s.relicOffer === null) return reject(command, 'no relic offer pending', events)
      if (s.relicSpoils) {
        // Guardian spoils are an exchange, never an addition: give up one
        // relic you carry for one on offer, or walk away with nothing.
        if (command.relic === null) {
          s.relicOffer = null
          s.relicSpoils = false
          events.push({ type: 'relic_chosen', relic: null, goldAwarded: 0 })
          return
        }
        if (!s.relicOffer.includes(command.relic)) return reject(command, 'relic not in the offer', events)
        const out = command.replace
        if (out === undefined || !swappableRelics(s).includes(out)) return reject(command, 'spoils need a carried relic to exchange', events)
        s.relics = s.relics.filter((r) => r !== out)
        events.push({ type: 'relic_swapped', out, in: command.relic })
      } else if (command.replace !== undefined) return reject(command, 'only guardian spoils exchange relics', events)
      if (command.relic === null) {
        // Passing on all three is a paid choice, not a dead end — some
        // relics carry downsides worth more than the gold.
        const goldAwarded = relicSkipGold(s.wave)
        s.gold += goldAwarded
        s.relicOffer = null
        if (s.relicSpoils) s.relicSpoils = false
        events.push({ type: 'relic_chosen', relic: null, goldAwarded })
        return
      }
      if (!s.relicOffer.includes(command.relic)) return reject(command, 'relic not in the offer', events)
      gainRelic(s, command.relic, events)
      s.relicOffer = null
      if (s.relicSpoils) s.relicSpoils = false
      events.push({ type: 'relic_chosen', relic: command.relic, goldAwarded: 0 })
      return
    }
  }
}

// The exact budget arithmetic start_wave will use for the NEXT wave — shared
// with previewNextWave so the scouting report can never drift from reality.
// The first waves field reduced strength: at 10 spire HP a fresh defense must
// not be forced to leak half its life to opening RNG.
function cataclysmCount(s: RunState, id: CataclysmId): number {
  let n = 0
  for (const c of s.cataclysms) if (c === id) n += 1
  return n
}

function nextWaveBudget(s: RunState): { wave: number; waveBudget: number; fielded: number } {
  const wave = s.wave + 1
  const waveBudget = wave === 1 ? BASE_WAVE_BUDGET : Math.floor((s.waveBudget * (rules14(s) && wave > VICTORY_WAVE ? ENDLESS_BUDGET_GROWTH_PCT : WAVE_BUDGET_GROWTH_PCT)) / 100)
  const budgetPct = wave === 1 ? 50 : wave === 2 ? 65 : wave === 3 ? 80 : wave === 4 ? 90 : 100
  const swarm = 100 + 25 * cataclysmCount(s, 'swarm') + (assaultOn(s, wave)?.budgetPct ?? 0)
  return { wave, waveBudget, fielded: Math.floor((waveBudget * budgetPct * swarm) / 10_000) }
}

// How far enemy health has grown by a wave. A stand's is fixed.
function hpScaleFor(s: RunState, wave: number): number {
  const stand = standOf(s)
  if (stand) return stand.hpPct
  return wave === 1 ? 100 : Math.floor((s.hpScalePct * hpGrowthPct(wave, rules14(s))) / 100)
}

// The wave as it will march: the drawn spawns, plus a Sky Raid's flight, which
// comes in behind the vanguard on its own clock.
function fieldWave(s: RunState, wave: number, fielded: number): GeneratedWave {
  const stand = standOf(s)
  if (stand) return { spawns: standWave(stand, wave), affix: null, rng: s.rng.waves }
  const generated = generateWave(s.rng.waves, wave, fielded, rules8(s))
  generated.spawns = thinOut(s, recastNatives(s, generated.spawns, wave))
  const formation = formationDue(s, wave, generated.affix, generated.spawns)
  if (formation) {
    generated.spawns = formUp(generated.spawns, formation)
    generated.formation = formation
  }
  if (goldbackDue(s, wave)) {
    // In the thick of it, where a good eye earns something.
    const middle = Math.floor(generated.spawns.length / 2)
    generated.spawns.splice(middle, 0, { type: 'goldback', tick: generated.spawns[middle]?.tick ?? 0 })
  }
  const champion = championDue(s, wave)
  if (champion?.nemesis) {
    const middle = Math.floor(generated.spawns.length / 2)
    generated.spawns.splice(middle, 0, { type: s.nemesis!.enemy, tick: generated.spawns[middle]?.tick ?? 0, champion: champion.trait })
  } else if (champion) generated.spawns = crownChampion(generated.spawns, champion.trait)
  if (s.assault?.id !== 'sky_raid' || !assaultOn(s, wave)) return generated
  const flight: PendingSpawn[] = []
  for (let i = 0; i < 4 + Math.floor(wave / 3); i++) flight.push({ type: 'flier', tick: 120 + i * 12 })
  return { ...generated, spawns: [...generated.spawns, ...flight].sort((a, b) => a.tick - b.tick) }
}

export interface WavePreview {
  wave: number
  affix: AffixId | null
  boss: boolean
  counts: Partial<Record<EnemyType, number>>
  total: number
  totalHp: number // exact effective HP the wave will field (affixes + cataclysms included)
  champion: { trait: ChampionTrait; name: string; enemy: EnemyType; nemesis?: true } | null
  formation: FormationId | null // the order it marches in
  elites: number // count of elite units in the wave
}

// A pure scouting report of the next wave. It runs the real generator against
// the CURRENT waves stream without committing the advanced stream back, so
// previewing never changes anything and start_wave always fields exactly what
// was previewed.
export function previewNextWave(s: RunState): WavePreview | null {
  if (s.phase !== 'build') return null
  const { wave, fielded } = nextWaveBudget(s)
  const generated = fieldWave(s, wave, fielded)
  const counts: Partial<Record<EnemyType, number>> = {}
  // Mirror spawnDue's HP math exactly so the threat estimate can never lie.
  const nextHpScale = hpScaleFor(s, wave)
  const juggernaut = 100 + 30 * cataclysmCount(s, 'juggernaut')
  const iron = Math.floor((s.trials.includes('iron_horde') ? TRIAL_IRON_HP_PCT : 100) * (assaultOn(s, s.phase === 'build' ? s.wave + 1 : s.wave)?.hpPct ?? 100) / 100)
  const crucible = 100 + CRUCIBLE_HP_PCT_PER_RANK * s.crucible
  let totalHp = 0
  let elites = 0
  const crowned = generated.spawns.find((p) => p.champion)
  const due = championDue(s, wave)
  for (const spawn of generated.spawns) {
    counts[spawn.type] = (counts[spawn.type] ?? 0) + 1
    totalHp += Math.max(
      1,
      Math.floor(
        (Math.floor((Math.floor((encounterHp(spawn.type, nextHpScale, wave) * affixHpPct(generated.affix) * juggernaut) / 10_000) * iron) / 100) *
          crucible) /
          100,
      ),
    ) * (spawn.champion ? championHp(s, wave) : 1) * giantHealth(s, spawn.type)
    if (ENEMIES[spawn.type].elite) elites += 1
  }
  return {
    wave,
    affix: generated.affix,
    boss: bossForWave(wave) !== null,
    counts,
    total: generated.spawns.length,
    totalHp,
    champion: crowned && due ? { ...due, enemy: crowned.type } : null,
    formation: generated.formation ?? null,
    elites,
  }
}

// Wave-clears remaining until the next Cataclysm strikes: 1 means it lands
// when the wave you're facing (or about to send) clears. Pure schedule
// arithmetic mirroring checkWaveEnd's strike condition, so the HUD countdown
// can never disagree with the engine. Null outside endless — no victory yet,
// no Cataclysms coming.
export function wavesUntilCataclysm(s: RunState): number | null {
  // The wave whose clear is next: mid-wave it's this one, in build it's the
  // one about to be sent.
  const facing = s.phase === 'build' ? s.wave + 1 : s.wave
  // The victory wave's own clear strikes the first one.
  if (!s.victoryClaimed) return facing === VICTORY_WAVE ? 1 : null
  const since = facing - VICTORY_WAVE
  if (since < 0) return null
  const rem = since % CATACLYSM_WAVE_INTERVAL
  return rem === 0 ? 1 : CATACLYSM_WAVE_INTERVAL - rem + 1
}

// A relic taken from an offer or bought: its bonds, and any price it asks.
function gainRelic(s: RunState, relic: RelicId, events: GameEvent[]): void {
  for (const bond of bondsCompletedBy(s, relic)) events.push({ type: 'bond_formed', bond })
  s.relics.push(relic)
  if (relic === 'golden_touch') reduceSpireMax(s, 90)
  // 60: the 2026-07 deep hunt won at 5k AND 8k sparks with Glass Cannon
  // as the linchpin — at −20% the downside never bound, and even −35%
  // left an 8k win standing. Truly glass: −40% max HP.
  if (relic === 'glass_cannon') reduceSpireMax(s, 60)
}

// Scale current HP proportionally with a max-HP reduction: losing max HP must
// never make the spire relatively healthier on the bar.
function reduceSpireMax(s: RunState, keepPct: number): void {
  const oldMax = s.spireMaxHp
  s.spireMaxHp = Math.max(1, Math.floor((oldMax * keepPct) / 100))
  s.spireHp = Math.max(1, Math.min(s.spireMaxHp, Math.floor((s.spireHp * s.spireMaxHp) / oldMax)))
}

function spawnDue(s: RunState, events: GameEvent[]): void {
  if (s.pendingSpawns.length === 0) return
  const due = s.pendingSpawns.filter((p) => p.tick <= s.tick)
  if (due.length === 0) return
  s.pendingSpawns = s.pendingSpawns.filter((p) => p.tick > s.tick)
  const map = getRunMap(s)
  const juggernaut = 100 + 30 * cataclysmCount(s, 'juggernaut')
  const surge = 100 + 20 * cataclysmCount(s, 'surge')
  const ironclad = 100 + 50 * cataclysmCount(s, 'ironclad')
  const iron = Math.floor((s.trials.includes('iron_horde') ? TRIAL_IRON_HP_PCT : 100) * (assaultOn(s, s.phase === 'build' ? s.wave + 1 : s.wave)?.hpPct ?? 100) / 100)
  const swift = Math.floor((s.trials.includes('swift_horde') ? TRIAL_SWIFT_SPEED_PCT : 100) * (assaultOn(s)?.speedPct ?? 100) / 100)
  const crucible = 100 + CRUCIBLE_HP_PCT_PER_RANK * s.crucible
  const march = Math.floor(((vowOf(s)?.enemySpeedPct ?? 100) * (decreeOf(s)?.speedPct ?? 100)) / 100)
  for (const spawn of due) {
    const def = ENEMIES[spawn.type]
    const hp = Math.max(
      1,
      Math.floor(
        (Math.floor((Math.floor((encounterHp(spawn.type, s.hpScalePct, s.wave) * affixHpPct(s.activeAffix) * juggernaut) / 10_000) * iron) / 100) *
          crucible) /
          100,
      ),
    ) * (spawn.champion ? championHp(s, s.wave) : 1) * giantHealth(s, spawn.type)
    let speed = Math.floor((Math.floor((def.speed * affixSpeedPct(s.activeAffix) * surge) / 10_000) * swift) / 100)
    if (march !== 100) speed = Math.floor((speed * march) / 100)
    if (spawn.champion === 'swift') speed = Math.floor((speed * 130) / 100)
    // Named Crucible tiers: texture on top of the flat HP ramp.
    let crucibleArmor = 0
    for (const tier of crucibleTiersAt(s.crucible)) {
      speed = Math.floor((speed * tier.speedPct) / 100)
      crucibleArmor += tier.armorBonus
    }
    // Shields grow at HALF the HP curve's rate. A static shield is trivia
    // once damage multipliers stack; full-rate scaling walls out even heavy
    // shells at a sharp cliff. Half-rate keeps the composition check honest:
    // permanently above rapid-fire chip damage, below cannon shells until
    // deep endless, and always pierced by snipers.
    const shieldScalePct = 100 + Math.floor((s.hpScalePct - 100) / 2)
    const ward = spawn.champion === 'warded' ? Math.max(3, def.shield + 1) : def.shield
    const baseShield =
      ward > 0
        ? Math.max(ward, Math.floor((ward * shieldScalePct * ironclad) / 10_000))
        : 0
    // Shielded affix: a flat, unscaled shield on EVERYONE — the shield
    // composition check spread across a whole wave instead of one unit type.
    const fullShield = baseShield + (s.activeAffix === 'shielded' ? AFFIX_SHIELD_BONUS : 0)
    const rust = s.activeBoon === 'rust'
    const shield = rust ? Math.max(0, fullShield - BOON_RUST_SHIELD) : fullShield
    // Armor grows out of the hp curve's EXCESS over baseline: zero at spawn
    // parity (the fresh-account opening is untouched — wave 5 was already a
    // knife's edge), ~1 point by wave 8, a third of every arrow by the late
    // teens while heavy shells barely notice. Gradual midgame composition
    // pressure, never an early-game cliff; min 1 damage always lands.
    const plate = (def.armor ?? 0) + (spawn.champion === 'ironhide' ? 1 : 0)
    const fullArmor = (plate ? Math.floor((plate * Math.max(0, s.hpScalePct - 100)) / 100) : 0) + crucibleArmor + (assaultOn(s)?.armor ?? 0)
    const armor = rust ? Math.floor(fullArmor / 2) : fullArmor
    const id = s.nextEntityId
    s.nextEntityId += 1
    const gate = gateFor(s, map, spawn.type, id)
    s.enemies.push({
      id,
      type: spawn.type,
      pos: cellCenter(gate),
      hp,
      maxHp: hp,
      speed,
      slowFactor: 100,
      slowTicks: 0,
      bounty: spawn.type === 'goldback' ? def.bounty * s.wave : def.bounty * (spawn.champion ? CHAMPION_BOUNTY : 1),
      damage: def.damage,
      shield,
      armor,
      healCooldown: def.heal ? def.heal.everyTicks : 0,
      burnTicks: 0,
      burnPerTick: 0,
      overcharge: 0,
      ...(spawn.champion ? { champion: spawn.champion } : {}),
      // A veil that only a bridge can lift would never lift on a road without one.
      ...(spawn.type === 'riftshade' && gate !== map.spawn && !breachPath(s, map).some((c) => map.bridge?.[cellIndex(map, c)]) ? { crossed: true } : {}),
      ...(spawn.type === 'shellback' ? { plates: SHELL_PLATES } : {}),
      ...(def.jam ? { jamCooldown: Math.floor(def.jam.everyTicks / 2) } : {}),
      mechCooldown: def.mech ? def.mech.everyTicks : 0,
      mechActiveTicks: 0,
      brittleTicks: 0,
      broodCooldown: def.brood ? def.brood.everyTicks : 0,
      phased: false,
      phaseCooldown: def.phasing ? def.phasing.visibleTicks : 0,
      targetCell: null,
    })
    events.push({ type: 'enemy_spawned', id, enemy: spawn.type })
    if (spawn.champion) {
      const who = championDue(s, s.wave)
      if (who?.nemesis) s.nemesis!.id = id
      events.push({ type: 'champion_arrived', id, enemy: spawn.type, trait: spawn.champion, name: who?.name ?? ENEMIES[spawn.type].name, ...(who?.nemesis ? { nemesis: true } : {}) })
    }
  }
}

// Ember Waste fissures: every few seconds each vent sears ground enemies
// near it. Environmental, elemental — armor and shields don't apply, and
// the damage rides the wave HP curve so it never falls behind the horde.
function ventsErupt(s: RunState, map: MapDef, events: GameEvent[]): void {
  if (map.vents.length === 0 || s.tick % VENT_PERIOD_TICKS !== 0) return
  const damage = Math.max(1, Math.floor((VENT_DAMAGE_BASE * s.hpScalePct) / 100))
  const radiusSq = VENT_RADIUS * VENT_RADIUS
  let seared = 0
  for (const idx of map.vents) {
    const center = cellCenter({ cx: idx % map.width, cy: Math.floor(idx / map.width) })
    for (const e of s.enemies) {
      if (e.hp <= 0 || ENEMIES[e.type].flying) continue
      if (distSq(center, e.pos) <= radiusSq) {
        // The fissures made a Slagback; they mend it.
        if (e.type === 'slagback') {
          e.hp = Math.min(e.maxHp, e.hp + Math.floor((damage * VENT_MEND_PCT) / 100))
          continue
        }
        e.hp -= Math.min(e.hp, damage)
        seared += 1
      }
    }
  }
  if (seared > 0) events.push({ type: 'vents_erupted', cells: [...map.vents], seared })
}

function checkWaveEnd(s: RunState, events: GameEvent[]): void {
  if (s.pendingSpawns.length > 0 || s.enemies.length > 0) return
  s.wavesCleared = s.wave
  const stand = standOf(s)
  if (stand) {
    payWaveClear(s, events)
    s.phase = 'build'
    if (s.wave < stand.waves.length) return
    s.victoryClaimed = true
    endRun(s, events)
    return
  }
  // No sweep at wave end: coins left on the ground stay there through the
  // build phase, still flashing down their lifetime. Only the player's
  // collector or a spire magnet gathers them — collect-or-lose is real.
  // The blessing dies with its wave, once it has paid, and the next choice is
  // on the table.
  payWaveClear(s, events)
  s.activeBoon = null
  const nextBoons = drawBoonOffer(s.rng.boons, boonPool(s))
  s.rng.boons = nextBoons.rng
  s.boonOffer = nextBoons.offer

  // Clearing the victory wave completes the cycle — but the run continues
  // into the endless if the player wants to push further. Sparks keep
  // accruing; the victory bonus is banked whenever the run finally ends.
  if (s.wave >= VICTORY_WAVE && !s.victoryClaimed) {
    s.victoryClaimed = true
    events.push({ type: 'victory_achieved', wave: s.wave })
  }

  offerCataclysm(s, events)

  s.phase = 'build'
  delete s.rampart
  if (s.formation) s.formationsBroken = (s.formationsBroken ?? 0) + 1
  delete s.formation
  countWave(s)
  settleShrine(s, events)
  offerWaveRelics(s, events)
  peddlerArrives(s, events)
}

// Everything a cleared wave pays, in order: clear gold, the Spire's knit,
// the HP timeline sample, mint yields, war supply, an assault's reward and
// Golden Ledger interest (after mints, so hoarding compounds).
function payWaveClear(s: RunState, events: GameEvent[], announce = true): void {
  const clearBonus = s.relics.includes('deep_pockets') ? DEEP_POCKETS_GOLD_PCT : 0
  const goldAwarded = decreed(s, 'windfall') ? 0 : Math.max(
    0,
    Math.floor(
      ((WAVE_CLEAR_GOLD_BASE + s.wave * WAVE_CLEAR_GOLD_PER_WAVE) * (100 + s.mods.goldPct + clearBonus + (s.formation ? formationGold(s) : 0) + (vowOf(s)?.clearGoldPct ?? 0))) / 100,
    ) - vowDebt(s),
  )
  s.gold += goldAwarded
  if (announce) events.push({ type: 'wave_cleared', wave: s.wave, goldAwarded, ...(s.formation ? { formation: s.formation } : {}) })

  // The spire knits itself a little after every survived wave — early
  // scratches are forgivable; late-game floods far outpace it. Under the
  // No Mercy trial nothing heals: what breaks stays broken.
  if (s.spireHp < s.spireMaxHp && !s.trials.includes('no_mercy')) {
    const knit = WAVE_CLEAR_KNIT_HP + (s.relics.includes('field_medicine') ? FIELD_MEDICINE_KNIT_HP : 0) + (s.activeBoon === 'masons' ? BOON_MASONS_HP : 0)
    s.spireHp = Math.min(s.spireMaxHp, s.spireHp + knit)
    events.push({ type: 'spire_repaired', amount: knit, cost: 0, spireHp: s.spireHp })
  }

  // The run's health timeline: HP entering the next build phase, one sample
  // per cleared wave. The run-over screen draws it to show where blood was
  // spilled.
  s.hpByWave.push(s.spireHp)

  // Mints pay out on every cleared wave.
  const mintBonus = s.relics.includes('mint_condition') ? 50 : 0
  for (const t of s.towers) {
    if (t.type !== 'mint') continue
    const base = towerTier('mint', t.tier).mintYield!
    const amount = Math.floor((base * (100 + s.mods.goldPct + mintBonus + 10 * t.enhance)) / 100)
    s.gold += amount
    t.shots += 1 // a payout counts as "acting" — the mint no longer sells at 100%
    t.earned = (t.earned ?? 0) + amount // lifetime ledger: is this mint paying for itself?
    events.push({ type: 'mint_income', id: t.id, amount })
  }

  if (modernRules(s) && s.doctrine === 'war_economy' && s.towers.some(t => t.type === 'mint')) s.supply = Math.min(3, (s.supply ?? 0) + 1)
  if (s.assault && s.wave === s.assault.untilWave) {
    const id = s.assault.id
    const def = ASSAULTS[id]
    const owned = def.relic !== undefined && s.relics.includes(def.relic)
    const gold = def.gold?.(s.wave, owned) ?? 0
    s.gold += gold
    if (def.relic && !owned) {
      for (const bond of bondsCompletedBy(s, def.relic)) events.push({ type: 'bond_formed', bond })
      s.relics.push(def.relic)
    }
    if (id === 'iron_column' && owned && !s.trials.includes('no_mercy')) s.spireHp = Math.min(s.spireMaxHp, s.spireHp + 5)
    if (id === 'blood_price') {
      s.spireMaxHp += 3
      s.spireHp += 3
    }
    if (id === 'second_front') {
      for (const ability of Object.keys(s.abilities) as (keyof RunState['abilities'])[]) s.abilities[ability] = 0
      s.commandCharges = commandChargeCap(s.mods)
    }
    events.push({ type: 'assault_reward', assault: id, gold })
    s.assault = null
    s.assaultsOutlasted = [...(s.assaultsOutlasted ?? []), id]
  }
  if (modernRules(s) && [6, 12, 18].includes(s.wave)) s.assaultOffer = true

  // Golden Ledger: interest on whatever survived the wave unspent — paid
  // AFTER mints so hoarding compounds. The cap keeps banked fortunes from
  // compounding into a runaway economy (the Bounty Banner lesson).
  if (s.relics.includes('golden_ledger')) {
    const interest = Math.min(bonded(s, 'old_money') ? LEDGER_BOND_CAP : GOLDEN_LEDGER_CAP, Math.floor((s.gold * GOLDEN_LEDGER_PCT) / 100))
    if (interest > 0) {
      s.gold += interest
      events.push({ type: 'gold_interest', amount: interest, gold: s.gold })
    }
  }
}

  // Past the cycle, every 5th cleared wave strikes a Cataclysm: a permanent,
  // stacking run modifier. Struck at wave CLEAR so the build phase (and the
  // scouting report) see the new world before the next wave fields under it.
  // The strike OFFERS two distinct dooms and the player picks their poison
  // (choose_cataclysm; start_wave is gated until the world settles) — endless
  // is a gauntlet you steer, not weather that happens to you.
function offerCataclysm(s: RunState, events: GameEvent[]): void {
  if (s.wave < VICTORY_WAVE || (s.wave - VICTORY_WAVE) % CATACLYSM_WAVE_INTERVAL !== 0) return
  const first = nextInt(s.rng.relics, 0, CATACLYSM_IDS.length - 1)
  s.rng.relics = first.rng
  const second = nextInt(s.rng.relics, 0, CATACLYSM_IDS.length - 2)
  s.rng.relics = second.rng
  // Second draw over a pool with the first removed: always distinct.
  const secondIdx = second.value >= first.value ? second.value + 1 : second.value
  s.cataclysmOffer = [CATACLYSM_IDS[first.value]!, CATACLYSM_IDS[secondIdx]!]
  events.push({ type: 'cataclysm_offered', options: [...s.cataclysmOffer], wave: s.wave })
}

// Relic offers at a build phase: Ashen Road's debt first, then the regular
// cadence, then (rules 6, Crucible 1+) a slain guardian's spoils.
function offerWaveRelics(s: RunState, events: GameEvent[]): void {
  // Ashen Road pays its skipped offers back, one per build phase, before the
  // regular cadence resumes.
  if ((s.relicDebt ?? 0) > 0 && s.wave % RELIC_WAVE_INTERVAL !== 0) {
    if (offerRelics(s, events, relicOfferSize(s), false)) s.relicDebt = (s.relicDebt ?? 0) - 1
  }
  if (s.wave % RELIC_WAVE_INTERVAL === 0) offerRelics(s, events, relicOfferSize(s), false)
  // Rules 6, Crucible rank 1+: a guardian slain on its own wave leaves
  // spoils — a chance to EXCHANGE one carried relic for one of a small
  // offer. Never an addition, and never at rank 0. Measured (active pilot,
  // 4 biomes x 4-5 seeds): added relics, even commons only, let three
  // pinned exploit builds win below their floors and full-table additions
  // won 2/16 at the 5k breaking boundary; the exchange still took the
  // calibrated 5k Glassforge build from 0/20 wins to 5/20 (commons-only
  // offers 5/20, common-for-common 3/20, drawing without swapping 2/20).
  // Relic agency is worth real power, so it is Crucible content: the heat
  // pays for it, and every account that sees it has already won.
  // Spoils wait for a quiet build phase: they never displace another offer.
  if (rules6(s) && s.crucible >= 1 && s.relicOffer === null && swappableRelics(s).length > 0) {
    const guardian = GUARDIAN_MILESTONES.find((m) => m.wave === s.wave)
    if (guardian && (s.killsByEnemy[guardian.enemy] ?? 0) > 0) {
      offerRelics(s, events, GUARDIAN_SPOILS_SIZE + (s.mods.relicChoices ?? 0), true)
    }
  }
}

// Put a fresh relic offer on the table (replacing any pending one). False
// when the pool is empty. Every offer states whether it is guardian spoils:
// before rules 7 a regular offer left the flag alone, so an ignored spoils
// offer turned the next regular one swap-only.
function offerRelics(s: RunState, events: GameEvent[], size: number, spoils: boolean): boolean {
  const pool = relicPool(s)
  if (pool.length === 0) return false
  const drawn = drawRelicOffer(s, pool, Math.min(size, pool.length)) as RelicId[]
  s.relicRerolled = false
  const offer = spoils ? drawn : callPartner(s, drawn, pool)
  s.relicOffer = offer
  if (spoils) s.relicSpoils = true
  else if (rules7(s) && s.relicSpoils) s.relicSpoils = false
  events.push(spoils ? { type: 'relic_offered', options: [...offer], spoils: true } : { type: 'relic_offered', options: [...offer] })
  return true
}

// Rules 6: a wave pays more the deeper it is (SPARKS_PER_WAVE_BASE plus
// SPARKS_PER_WAVE_DEPTH_PCT% of its number), so pushing further is what
// grows income — the flat 15/wave made a wave-22 run worth barely more than
// a wave-12 one while the tree's prices climbed geometrically. Every wave
// cleared past the account's best (the frontier) pays a bonus on top.
// Relic Cartography widens every offer by one.
/** What selling this tower returns of its build and tier price. */
export function sellRefundPct(s: RunState, tower: Tower): number {
  return tower.shots === 0 || s.relics.includes('caravan') ? 100 : SELL_REFUND_PCT
}

// Carting a tower off costs what selling and rebuilding would have lost, but
// it arrives whole: path, enhancements, stars and name.
export function moveCost(s: RunState, tower: Tower): number {
  return Math.ceil((towerInvested(tower.type, tower.tier) * (100 - sellRefundPct(s, tower))) / 100)
}

export function relicOfferSize(s: RunState): number {
  return RELIC_OFFER_SIZE + (s.mods.relicChoices ?? 0) + (vowOf(s)?.relicChoices ?? 0)
}

export function depthSparks(s: RunState): number {
  let total = 0
  for (let w = s.startWave + 1; w <= s.wavesCleared; w++) {
    total += SPARKS_PER_WAVE_BASE + Math.floor((w * SPARKS_PER_WAVE_DEPTH_PCT) / 100)
    if (w > (s.frontierWave ?? 0)) total += SPARKS_FRONTIER_BONUS
  }
  return total
}

export function computeSparks(s: RunState): number {
  // Sparks are earned by PROGRESS only: waves cleared this run (skipped
  // starting waves excluded) and kills. No flat participation payout — a
  // zero-progress run pays zero, so instantly abandoning runs farms nothing.
  // kills/12 (not /6): horde waves double the body count, so the per-kill
  // rate halves to keep spark income on the same curve.
  if (s.stand) return 0 // stands pay by the star (stands.ts)
  const cleared = Math.max(0, s.wavesCleared - s.startWave)
  const base = (rules6(s) ? depthSparks(s) : cleared * 15) + Math.floor(s.kills / 12) + (s.victoryClaimed ? 500 : 0)
  let pct = 100 + s.mods.sparkPct
  if (s.relics.includes('spark_siphon')) pct += 25
  for (const t of s.trials) pct += TRIALS[t].sparkBonusPct // opt-in hardship pays
  pct += CRUCIBLE_SPARK_PCT_PER_RANK * s.crucible // the hardened horde pays too
  return Math.floor((base * pct) / 100)
}

// A run ends when the spire falls or the player concedes. If the victory
// wave was cleared at any point, the cycle counts as won — endless waves
// past it only add to the spoils.
function endRun(s: RunState, events: GameEvent[]): void {
  const outcome = s.victoryClaimed ? 'victory' : 'defeat'
  const sparks = computeSparks(s)
  s.phase = outcome
  s.sparksEarned = sparks
  s.relicOffer = null
  s.cataclysmOffer = null
  s.pendingSpawns = []
  events.push({ type: 'run_ended', outcome, wavesCleared: s.wavesCleared, kills: s.kills, sparks })
}

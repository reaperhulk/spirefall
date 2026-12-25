import { AVALANCHE_RADIUS, bondDamagePct, bonded, BRINK_HP_PCT, HERMITAGE_PCT, THUNDER_SLOW_FACTOR, THUNDER_SLOW_TICKS, WILDFIRE_PCT, WILDFIRE_RADIUS } from './bonds'
import { addFrostBrittleness, assaultOn, isHeavy, isSlowed, modernRules, rules7, stormNetwork } from './campaign'
import { commandChargeCap, doctrineDamage } from '../data/doctrines'
import type { MapDef } from '../data/maps'
import {
  ABILITIES,
  ARROW_AIR_BONUS_PCT,
  AUTO_COLLECT_PULL_SPEED,
  COIN_LIFETIME_TICKS,
  BLIZZARD_RADIUS,
  BLIZZARD_SPLASH_TICKS_PCT,
  BREAKER_DAMAGE_PCT,
  CAPACITOR_DAMAGE_PCT,
  BURNING_GLASS_PCT,
  LONE_SENTINEL_PCT,
  PHALANX_PCT,
  BEAM_COOL_PER_TICK,
  BEAM_DAMAGE_PER_TICK,
  BEAM_HEAT_MAX,
  BEAM_RADIUS,
  BOON_BOUNTY_GOLD,
  BOON_CRIT_PCT,
  BOON_DAMAGE_PCT,
  BOON_RANGE_PCT,
  BOON_SLOW_PCT,
  COMBO_HASTE_THRESHOLD,
  COMBO_MILESTONE,
  COMBO_WINDOW_TICKS,
  OVERCHARGE_COOLDOWN_TICKS,
  OVERCHARGE_DAMAGE_PCT,
  LANCE_MAX_STACKS,
  LANCE_RAMP_PCT,
  CALTROPS_SLOW_FACTOR,
  CALTROPS_SLOW_TICKS,
  MANTRAP_HOLD_TICKS,
  MANTRAP_IMMUNE_TICKS,
  SKYHOOK_TICKS, SKYHOOK_SLOW_FACTOR, THUNDERCLAP_HOLD_TICKS, GLACIER_EVERY_SHOTS, GLACIER_HOLD_TICKS, BACKLASH_PCT, TROPHY_PCT, TROPHY_MAX, IMPALER_PCT, IMPALER_GUARDIAN_PCT, SUNLANCE_PCT, SUNLANCE_WIDTH,
  MOMENTUM_RAMP_PCT,
  CAPACITOR_EVERY_SHOTS,
  EXECUTOR_THRESHOLD_PCT,
  LATTICE_EXTRA_CHAIN,
  LONGBOW_RANGE_PCT,
  MORTAR_COOLDOWN_PCT,
  MORTAR_DAMAGE_PCT,
  MORTAR_SPLASH_PCT,
  OVERPEN_RANGE,
  PERMAFROST_BONUS_PCT,
  VOLLEY_EXTRA_TARGETS,
  VOLLEY_PCT,
  CARAPACE_BREAK_DAMAGE,
  GALE_SPEED_PCT,
  CINDER_BURN_PCT,
  CINDER_BURN_TICKS,
  DEADEYE_EXECUTE_PCT,
  PRISM_LENS_CRIT_PCT,
  RICOCHET_PCT,
  RICOCHET_RANGE,
  SHATTERHEART_PCT,
  SHATTERHEART_RADIUS,
  STORM_COILS_MAX_STACKS,
  STORM_COILS_PCT_PER_STACK,
  CRIT_BASE_DAMAGE_PCT,
  CRIT_RELIC_CHANCE_PCT,
  CRIT_RELIC_DAMAGE_PCT,
  ENEMIES,
  ENHANCE_DAMAGE_PCT,
  COLOSSUS_DAMAGE_PCT,
  FORTUNE_IDOL_CHANCE_PCT,
  GLASS_CANNON_PCT,
  LAST_STAND_PCT,
  LONGSIGHT_RANGE_PCT,
  QUICKDRAW_COOLDOWN_PCT,
  SHATTER_BONUS_PCT,
  SOUL_HARVEST_EVERY_KILLS,
  SPLASH_FALLOFF_PCT,
  SPLASH_MIN_PCT,
  RELIC_PITY_WAVE,
  RELIC_RARITY_WEIGHTS,
  RELICS,
  PIERCING_ARROWS_PCT,
  SNIPER_ELITE_BONUS_PCT,
  TESLA_CHAIN_RANGE,
  TOWERS,
  towerTier,
  veterancyStars,
} from '../data/content'
import { MARSHAL_RADIUS, MARSHAL_SPEED_PCT, TWICE_BORN_PCT } from './champions'
import { BRIDGE_DAMAGE_PCT, MARSH_SPEED_PCT, MESA_RANGE_PCT } from '../data/biomes'
import { blockedGrid, cellCenter, cellIndex, cellOf, distSq, nextCell, wayOut, sameCell } from './grid'
import { nextInt } from './rng'
import { SWORN_DAMAGE_PCT } from './shrine'
import { decreeOf, giantHealth } from './decrees'
import { vowOf } from './vows'
import { raiseRampart } from './rampart'
import { getRunMap } from './mapgen'
import { cairnNear, feedCairns } from './cairns'
import { nativePacePct, SHADE_DAMAGE_PCT, WIGHT_RISE_PCT } from './natives'
import type { TowerSpecId } from '../data/content'
import type { AbilityId, CellPos, Coin, Enemy, GameEvent, RelicId, RunState, Tower, TowerType, Vec } from './types'
import { scaledHp } from './waves'

// All functions in this file mutate a draft RunState that step() has already
// cloned — mutation never escapes the step boundary.

function lastStandHolds(state: RunState): boolean {
  if (!state.relics.includes('last_stand')) return false
  return state.spireHp * 100 <= state.spireMaxHp * (bonded(state, 'the_brink') ? BRINK_HP_PCT : 50)
}

export function effectiveDamagePct(state: RunState, tower: Tower['type']): number {
  let pct = 100 + state.mods.damagePct + doctrineDamage(state.doctrine, tower, modernRules(state)) + (vowOf(state)?.damagePct ?? 0)
  if (state.activeBoon === 'sharpened') pct += BOON_DAMAGE_PCT // wave boon, dies with the wave
  if (tower === 'arrow' && state.relics.includes('piercing_arrows')) pct += PIERCING_ARROWS_PCT
  if (state.relics.includes('glass_cannon')) pct += GLASS_CANNON_PCT
  if (state.relics.includes('colossus')) pct += COLOSSUS_DAMAGE_PCT
  if (lastStandHolds(state)) pct += LAST_STAND_PCT
  pct += bondDamagePct(state)
  // Stacked Dampening cataclysms can drive mods negative; towers never go
  // below a tenth of their base output.
  return Math.max(10, pct)
}

// Battle-Hardened: each veterancy star a tower has earned adds damage.
export function veteranDamagePct(state: RunState, tower: Tower): number {
  return (state.mods.veteranDamagePct ?? 0) * veterancyStars(tower.kills)
}

// Lone Sentinel and Phalanx read the ground around a tower. They pull against
// each other: one pays for distance, the other for walls of the same kind.
export function formationPct(state: RunState, tower: Tower): number {
  const alone = state.relics.includes('lone_sentinel')
  const ranks = state.relics.includes('phalanx')
  if (!alone && !ranks) return 0
  let near = 0
  let beside = 0
  for (const other of state.towers) {
    const dx = Math.abs(other.cell.cx - tower.cell.cx)
    const dy = Math.abs(other.cell.cy - tower.cell.cy)
    if (dx + dy === 0 || dx > 1 || dy > 1) continue
    near += 1
    if (dx + dy === 1 && other.type === tower.type) beside += 1
  }
  return (alone && near === 0 ? LONE_SENTINEL_PCT + (bonded(state, 'hermitage') ? HERMITAGE_PCT : 0) : 0) + (ranks ? PHALANX_PCT * beside : 0)
}

export interface DamagePart {
  source: string
  pct: number
}

// Itemized version of the damage math the towers actually use, for UI
// display: base tier damage plus every multiplier and where it comes from.
// A test pins this to effectiveDamagePct so the two can never drift.
export function damageBreakdown(
  state: RunState,
  tower: Tower,
): { base: number; parts: DamagePart[]; totalPct: number; specPct: number; effective: number } {
  const base = towerTier(tower.type, tower.tier).damage
  const parts: DamagePart[] = []
  const doctrinePct = doctrineDamage(state.doctrine, tower.type, modernRules(state))
  if (doctrinePct) parts.push({ source: `${state.doctrine} doctrine`, pct: doctrinePct })
  if (state.activeBoon === 'sharpened') parts.push({ source: 'Sharpened Steel (boon, this wave)', pct: BOON_DAMAGE_PCT })
  const vow = vowOf(state)
  if (vow?.damagePct) parts.push({ source: `${vow.name} (vow)`, pct: vow.damagePct })
  if (state.mods.damagePct > 0) parts.push({ source: 'Honed Arsenal (Spire Tree)', pct: state.mods.damagePct })
  else if (state.mods.damagePct < 0) parts.push({ source: 'Dampening Field (cataclysm)', pct: state.mods.damagePct })
  if (tower.type === 'arrow' && state.relics.includes('piercing_arrows'))
    parts.push({ source: 'Piercing Arrows (relic)', pct: PIERCING_ARROWS_PCT })
  if (state.relics.includes('glass_cannon')) parts.push({ source: 'Glass Cannon (relic)', pct: GLASS_CANNON_PCT })
  if (state.relics.includes('colossus')) parts.push({ source: 'Colossus (relic)', pct: COLOSSUS_DAMAGE_PCT })
  if (lastStandHolds(state))
    parts.push({ source: 'Last Stand (relic, active)', pct: LAST_STAND_PCT })
  const bonds = bondDamagePct(state)
  if (bonds > 0) parts.push({ source: 'Relic bonds', pct: bonds })
  if (tower.enhance > 0) parts.push({ source: `Enhance +${tower.enhance}`, pct: ENHANCE_DAMAGE_PCT * tower.enhance })
  const veteran = veteranDamagePct(state, tower)
  if (veteran > 0) parts.push({ source: `Battle-Hardened ${'★'.repeat(veterancyStars(tower.kills))}`, pct: veteran })
  if (tower.sworn) parts.push({ source: 'Sworn (shrine)', pct: SWORN_DAMAGE_PCT })
  const formation = formationPct(state, tower)
  if (formation > 0) parts.push({ source: 'Formation (relic)', pct: formation })
  if (tower.trophies) parts.push({ source: `Trophies ×${tower.trophies}`, pct: TROPHY_PCT * tower.trophies })
  const aura = beaconAuraPct(state, tower)
  if (aura > 0) parts.push({ source: 'Beacon aura', pct: aura })
  // Lance ramp: the LIVE stack count, so the panel reads what the next shot
  // will actually do — the whole tower is this number climbing.
  if (tower.type === 'lance' && (tower.rampStacks ?? 0) > 0) {
    const perStack = tower.spec === 'momentum' ? MOMENTUM_RAMP_PCT : LANCE_RAMP_PCT
    parts.push({ source: `Ramp ×${tower.rampStacks} (held target)`, pct: perStack * (tower.rampStacks ?? 0) })
  }
  const totalPct = 100 + parts.reduce((sum, p) => sum + p.pct, 0)
  // Tier-3 paths multiply AFTER the additive stack — the same order
  // towersFire applies them, so the panel's number is the shot's number.
  // (Capacitor's burst is periodic, not steady — reported separately.)
  const specPct = tower.spec === 'mortar' ? MORTAR_DAMAGE_PCT : tower.spec === 'breaker' ? BREAKER_DAMAGE_PCT : 100
  const effective = Math.floor((Math.floor((base * totalPct) / 100) * specPct) / 100)
  return { base, parts, totalPct, specPct, effective }
}

// The probability layer: crit chance comes from the meta tree and relics,
// crit damage starts at double and relics push it further. Rolls happen on
// the combat stream — and only when the chance is nonzero, so runs without
// any crit investment never touch the stream at all.
export function effectiveCritChancePct(state: RunState): number {
  let pct = state.mods.critChancePct
  if (state.relics.includes('keen_sights')) pct += CRIT_RELIC_CHANCE_PCT
  if (state.activeBoon === 'keen_edge') pct += BOON_CRIT_PCT
  return Math.min(100, pct)
}

// Per-tower crit chance: the global pool (meta + Keen Sights) plus Prism
// Lens for towers standing in a beacon aura. towersFire rolls with THIS, so
// a lens build turns beacon placement into a crit decision.
export function towerCritChancePct(state: RunState, tower: Tower): number {
  let pct = effectiveCritChancePct(state)
  if (state.relics.includes('prism_lens') && beaconAuraPct(state, tower) > 0) pct += PRISM_LENS_CRIT_PCT
  return Math.min(100, pct)
}

export function effectiveCritDamagePct(state: RunState): number {
  let pct = CRIT_BASE_DAMAGE_PCT
  if (state.relics.includes('executioners_seal')) pct += CRIT_RELIC_DAMAGE_PCT
  return pct
}

export function applyHit(enemy: Enemy, damage: number, pierceShield = false, pierceArmor = false): number {
  // Permafrost brittleness amplifies EVERYTHING — the hit is judged (and
  // dealt) at its amplified weight.
  if (enemy.type === 'boss_final' && enemy.mechActiveTicks === 0 && enemy.mechCooldown > 90) damage = Math.floor(damage * 135 / 100)
  if (enemy.exposed) damage = Math.floor((damage * BRIDGE_DAMAGE_PCT) / 100)
  if (enemy.brittleTicks > 0) damage = Math.floor((damage * (100 + PERMAFROST_BONUS_PCT)) / 100)
  // A Shellback's plates each stop one hit, large or small.
  if (enemy.plates) {
    enemy.plates -= 1
    return 0
  }
  if (enemy.type === 'riftshade' && !enemy.crossed) damage = Math.max(1, Math.floor((damage * SHADE_DAMAGE_PCT) / 100))
  if (!pierceShield && damage <= enemy.shield) return 0 // shieldbearers ignore weak hits entirely
  // Spirebreaker's carapace: while raised, everything lands for 1 — except
  // a single heavy blow (>= CARAPACE_BREAK_DAMAGE), which SHATTERS it and
  // lands in full. Heavy hitters answer the window; chip waits it out.
  if (enemy.mechActiveTicks > 0 && ENEMIES[enemy.type].mech?.kind === 'carapace') {
    if (damage >= CARAPACE_BREAK_DAMAGE) {
      enemy.mechActiveTicks = 0 // shattered
    } else {
      const chip = Math.min(enemy.hp, 1)
      enemy.hp -= chip
      return chip
    }
  }
  // Armor: flat reduction per hit, min 1 always lands. Chip damage bleeds a
  // large fraction to it; heavy shells barely notice — the midgame
  // composition pressure that shields (a late threshold) never provided.
  const dealt = Math.min(enemy.hp, Math.max(1, damage - (pierceArmor ? 0 : enemy.armor)))
  enemy.hp -= dealt
  return dealt
}

// Target-dependent damage bonus: the single-target towers' niche.
function bonusPctVs(tower: Tower['type'], enemy: Enemy): number {
  if (tower === 'arrow' && ENEMIES[enemy.type].flying) return ARROW_AIR_BONUS_PCT
  if (tower === 'sniper' && ENEMIES[enemy.type].elite) return SNIPER_ELITE_BONUS_PCT
  return 0
}

function applySlow(enemy: Enemy, slowFactor: number, slowTicks: number, state: RunState): void {
  let factor = slowFactor
  if (state.relics.includes('winters_grip')) factor = Math.max(20, factor - 15)
  if (bonded(state, 'deep_winter')) slowTicks = Math.floor((slowTicks * 3) / 2)
  const current = enemy.slowTicks > 0 ? enemy.slowFactor : 100
  enemy.slowFactor = Math.min(current, factor) // strongest slow wins
  enemy.slowTicks = Math.max(enemy.slowTicks, slowTicks) // longest duration wins
}

// ---------------------------------------------------------------------------
// Movement

// Enemies walk cell-center to cell-center along the flow field. Movement is
// axis-by-axis (x then y) so re-pathing mid-transit stays well-defined.
export function moveEnemies(state: RunState, map: MapDef, field: Int32Array, events: GameEvent[]): void {
  const blocked = blockedGrid(map, state.towers, state.rampart?.cell)
  let arrived: number[] = []
  const horns = state.enemies.filter((e) => e.hp > 0 && ENEMIES[e.type].rally)
  const marshal = state.enemies.find((e) => e.hp > 0 && e.champion === 'marshal')

  for (const enemy of state.enemies) {
    if ((enemy.heldTicks ?? 0) > MANTRAP_IMMUNE_TICKS) continue // in the jaws
    let budget = enemy.slowTicks > 0 ? Math.max(1, Math.floor((enemy.speed * enemy.slowFactor) / 100)) : enemy.speed
    // Frostfen pools: soft ground drags at ground enemies (fliers skip it).
    // Rimestriders were born in it, and no cold holds them.
    const coldblood = enemy.type === 'rimestrider'
    if (coldblood) budget = Math.max(enemy.speed, budget)
    const pace = nativePacePct(enemy)
    if (pace !== 100) budget = Math.max(1, Math.floor((budget * pace) / 100))
    if (!coldblood && map.marsh.length > 0 && !ENEMIES[enemy.type].flying && map.marsh[cellIndex(map, cellOf(enemy.pos))]) {
      budget = Math.max(1, Math.floor((budget * MARSH_SPEED_PCT) / 100))
    }
    // A Marshal drives its company the same way, but never doubles a horn.
    if (marshal && enemy !== marshal && enemy.slowTicks === 0 && !ENEMIES[enemy.type].flying && distSq(marshal.pos, enemy.pos) <= MARSHAL_RADIUS * MARSHAL_RADIUS) {
      budget = Math.floor((budget * MARSHAL_SPEED_PCT) / 100)
    }
    // The horn: ground allies in earshot of a living Hornbearer hurry on,
    // unless something is already slowing (or a gale already driving) them.
    else if (horns.length > 0 && enemy.slowTicks === 0 && !ENEMIES[enemy.type].flying && !ENEMIES[enemy.type].rally) {
      const horn = horns.find((h) => {
        const { radius } = ENEMIES[h.type].rally!
        return distSq(h.pos, enemy.pos) <= radius * radius
      })
      if (horn) budget = Math.floor((budget * ENEMIES[horn.type].rally!.speedPct) / 100)
    }
    // Hoarfrost Wind (wave boon): the whole horde wades through it.
    if (state.activeBoon === 'frosted') {
      budget = Math.max(1, Math.floor((budget * BOON_SLOW_PCT) / 100))
    }

    // Fliers ignore the maze entirely: straight for the spire, over
    // everything. Only air-capable towers can touch them.
    if (ENEMIES[enemy.type].flying) {
      const target = cellCenter(map.spire)
      const dx = target.x - enemy.pos.x
      const dy = target.y - enemy.pos.y
      const need = Math.abs(dx) + Math.abs(dy)
      if (need <= budget) {
        enemy.pos = target
        arrived.push(enemy.id)
      } else {
        const moveX = Math.min(Math.abs(dx), budget) * Math.sign(dx)
        enemy.pos.x += moveX
        const rest = budget - Math.abs(moveX)
        enemy.pos.y += Math.min(Math.abs(dy), rest) * Math.sign(dy)
      }
      continue
    }

    // Standing on the spire cell IS arrival — enemies hatched or split
    // right on top of it have no waypoint to walk toward and would
    // otherwise stand there forever, stalling the wave.
    if (sameCell(cellOf(enemy.pos), map.spire)) {
      arrived.push(enemy.id)
      continue
    }

    // Re-path if we have no waypoint or ours was built over.
    if (enemy.targetCell !== null && blocked[cellIndex(map, enemy.targetCell)] === 1) enemy.targetCell = null
    if (enemy.targetCell === null) {
      const here = cellOf(enemy.pos)
      const caught = state.rampart !== undefined && sameCell(state.rampart.cell, here)
      enemy.targetCell = caught ? wayOut(map, field, here) : nextCell(map, field, here)
    }
    if (enemy.targetCell === null) continue // momentarily walled in; stand fast

    while (budget > 0 && enemy.targetCell !== null) {
      const target = cellCenter(enemy.targetCell)
      const dx = target.x - enemy.pos.x
      const dy = target.y - enemy.pos.y
      const need = Math.abs(dx) + Math.abs(dy)
      if (need <= budget) {
        enemy.pos = target
        budget -= need
        if (sameCell(enemy.targetCell, map.spire)) {
          arrived.push(enemy.id)
          break
        }
        const next = nextCell(map, field, enemy.targetCell)
        // Cliff Rams gather speed on the straight and lose it at a corner.
        if (enemy.type === 'cliff_ram' && next) {
          const straight = Math.abs(dx) > 0 ? next.cy === enemy.targetCell.cy : Math.abs(dy) > 0 ? next.cx === enemy.targetCell.cx : true
          enemy.stride = straight ? (enemy.stride ?? 0) + 1 : 0
        }
        enemy.targetCell = next
      } else {
        const moveX = Math.min(Math.abs(dx), budget) * Math.sign(dx)
        enemy.pos.x += moveX
        const rest = budget - Math.abs(moveX)
        enemy.pos.y += Math.min(Math.abs(dy), rest) * Math.sign(dy)
        budget = 0
      }
    }
  }

  // Riftlands bridges: nowhere to dodge. Judged where the step ended, so a
  // hit this tick and the enemy's drawn position always agree.
  if (map.bridge) {
    for (const enemy of state.enemies) {
      if (enemy.exposed && enemy.type === 'riftshade') enemy.crossed = true
      enemy.exposed = !ENEMIES[enemy.type].flying && map.bridge[cellIndex(map, cellOf(enemy.pos))] === true
    }
  }

  // Rules 7: an enemy already emptied (an execute this tick, last tick's
  // burn) is only awaiting collection later this tick. It still drifts on
  // (its coin drops where it falls, as before), but the dead never reach
  // the Spire: collectDead pays its bounty instead.
  if (rules7(state)) {
    const dead = new Set(state.enemies.filter((e) => e.hp <= 0).map((e) => e.id))
    if (dead.size > 0) arrived = arrived.filter((id) => !dead.has(id))
  }
  if (arrived.length > 0) {
    const leakPct = assaultOn(state)?.leakPct ?? 100
    const stoneskin = state.relics.includes('stoneskin')
    const bedrock = bonded(state, 'bedrock')
    state.enemies = state.enemies.filter((e) => {
      if (!arrived.includes(e.id)) return true
      if (e.type === 'goldback') {
        // It only ever wanted out: no harm done, no streak broken.
        events.push({ type: 'treasure_escaped', id: e.id, at: { ...e.pos } })
        return false
      }
      // A leak breaks the flow: the kill streak zeroes the moment anything
      // reaches the spire — even a bulwark-absorbed arrival.
      state.combo = 0
      state.comboTicks = 0
      // Bulwark: the spire absorbs arrivals entirely while the sigil burns.
      // Bedrock: the first blow of a wave breaks on the wall.
      const turned = bedrock && state.bedrockWave !== state.wave && !e.type.startsWith('boss')
      if (turned) state.bedrockWave = state.wave
      const damage = state.bulwarkTicks > 0 || turned ? 0 : Math.floor(((stoneskin ? Math.max(1, e.damage - 1) : e.damage) * leakPct) / 100)
      state.spireHp = Math.max(0, state.spireHp - damage)
      events.push({ type: 'enemy_reached_spire', id: e.id, enemy: e.type, damage, spireHp: state.spireHp })
      return false
    })
  }
}

// ---------------------------------------------------------------------------
// Targeting

// Progress toward the Spire: field distance dominates, distance to the next
// waypoint breaks ties within a cell. Lower = closer to the Spire.
function progressKey(map: MapDef, field: Int32Array, enemy: Enemy): number {
  if (ENEMIES[enemy.type].flying) {
    const spire = cellCenter(map.spire)
    return (Math.abs(spire.x - enemy.pos.x) + Math.abs(spire.y - enemy.pos.y)) * 10
  }
  const d = field[cellIndex(map, cellOf(enemy.pos))] ?? -1
  if (d === -1) return 1_000_000_000
  const target = enemy.targetCell ? cellCenter(enemy.targetCell) : cellCenter(cellOf(enemy.pos))
  const frac = Math.abs(target.x - enemy.pos.x) + Math.abs(target.y - enemy.pos.y)
  return d * 10_000 + frac
}

export function selectTarget(
  tower: Tower,
  candidates: Enemy[],
  map: MapDef,
  field: Int32Array,
  rangeSq?: number, // when provided, out-of-range candidates are skipped inline
): Enemy | null {
  if (candidates.length === 0) return null
  const origin = cellCenter(tower.cell)
  let best: Enemy | null = null
  let bestKey = 0
  for (const e of candidates) {
    if (e.hp <= 0) continue // shared lists go stale mid-tick as towers kill
    if (rangeSq !== undefined && distSq(origin, e.pos) > rangeSq) continue
    let key: number
    switch (tower.targeting) {
      case 'first':
        key = progressKey(map, field, e)
        break
      case 'last':
        key = -progressKey(map, field, e)
        break
      case 'strongest':
        key = -e.hp
        break
      case 'weakest':
        key = e.hp
        break
      case 'nearest':
        key = distSq(origin, e.pos)
        break
      case 'elites':
        // Elites first (by path progress); non-elites only as fallback.
        key = (ENEMIES[e.type].elite ? 0 : 1_000_000_000_000) + progressKey(map, field, e)
        break
    }
    if (best === null || key < bestKey || (key === bestKey && e.id < best.id)) {
      best = e
      bestKey = key
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Firing

// The strongest beacon aura covering a tower's cell (non-stacking).
export function beaconAuraPct(state: RunState, tower: Tower): number {
  let best = 0
  const at = cellCenter(tower.cell)
  for (const b of state.towers) {
    if (b.type !== 'beacon' || b.id === tower.id) continue
    const def = towerTier('beacon', b.tier)
    const reach = def.range
    if (distSq(cellCenter(b.cell), at) <= reach * reach) best = Math.max(best, def.auraPct!)
  }
  return best
}

/** Whether a planted Battle Standard reaches this tower. */
export function underStandard(state: RunState, tower: Tower): boolean {
  if (!state.standard) return false
  const { radius } = ABILITIES.battle_standard
  return distSq(cellCenter(state.standard.cell), cellCenter(tower.cell)) <= radius * radius
}

// Stopped where it stands. It shares the Mantrap's immunity, so nothing can be
// passed from one hold to the next all the way down the road.
function hold(e: Enemy, ticks: number): void {
  if (e.hp > 0 && !e.type.startsWith('boss') && (e.heldTicks ?? 0) === 0) e.heldTicks = ticks + MANTRAP_IMMUNE_TICKS
}

export function towersFire(state: RunState, map: MapDef, field: Int32Array, events: GameEvent[]): void {
  // Candidate lists are computed ONCE per tick and shared by every tower —
  // with a full board this kills ~2 array allocations per tower per tick.
  // Phased wraiths are untargetable by towers (abilities still hit them).
  const aliveAll: Enemy[] = [] // everyone — what an air-capable tower sees
  const aliveGrounded: Enemy[] = [] // fliers excluded — a ground-only tower's world
  for (const e of state.enemies) {
    if (e.hp <= 0 || e.phased) continue
    aliveAll.push(e)
    if (!ENEMIES[e.type].flying || e.hookTicks) aliveGrounded.push(e)
  }

  for (const tower of state.towers) {
    if (TOWERS[tower.type].support) continue // support towers don't fight
    if ((tower.overchargeCd ?? 0) > 0) tower.overchargeCd = tower.overchargeCd! - 1
    if ((tower.jamTicks ?? 0) > 0) {
      tower.jamTicks = tower.jamTicks! - 1
      continue
    }
    if (modernRules(state) && state.doctrine === 'siege' && (tower.type === 'sniper' || tower.type === 'lance')) {
      const held = state.enemies.find(e => e.id === tower.siegeTarget && e.hp > 0 && !e.phased)
      if (held && distSq(held.pos, cellCenter(tower.cell)) <= towerRangeOnBoard(state, map, tower) * towerRangeOnBoard(state, map, tower)) tower.siegeAim = Math.min(45, (tower.siegeAim ?? 0) + 1)
      else tower.siegeAim = 0
    }
    if (tower.cooldown > 0) {
      const hasted = state.standard && (state.standard.ticks * ABILITIES.battle_standard.hastePct!) % 100 < ABILITIES.battle_standard.hastePct! && underStandard(state, tower)
      tower.cooldown = Math.max(0, tower.cooldown - (hasted ? 2 : 1))
      continue
    }
    const def = towerTier(tower.type, tower.tier)
    const hitsAir = TOWERS[tower.type].hitsAir
    const origin = cellCenter(tower.cell)
    const range = towerRangeOnBoard(state, map, tower)
    const rangeSq = range * range
    const alive = hitsAir ? aliveAll : aliveGrounded
    const target = selectTarget(tower, alive, map, field, rangeSq)
    if (target === null) continue

    let siegeBurst = false
    let stormBurst = false
    if (modernRules(state) && state.doctrine === 'siege' && (tower.type === 'sniper' || tower.type === 'lance')) {
      siegeBurst = tower.siegeTarget === target.id && (tower.siegeAim ?? 0) >= 45
      if (tower.siegeTarget !== target.id || siegeBurst) tower.siegeAim = 0
      tower.siegeTarget = target.id
    }
    if (modernRules(state) && state.doctrine === 'storm' && tower.type === 'tesla') {
      const network = stormNetwork(state, tower)
      if (network.length >= 2) {
        const store = network[0]!
        store.stormCharge = (store.stormCharge ?? 0) + 1
        if (store.stormCharge >= 6) { store.stormCharge = 0; stormBurst = true }
      }
    }
    if (siegeBurst || stormBurst) events.push({ type: 'doctrine_trigger', doctrine: siegeBurst ? 'siege' : 'storm', id: tower.id, at: origin })
    const pct = effectiveDamagePct(state, tower.type) + ENHANCE_DAMAGE_PCT * tower.enhance + beaconAuraPct(state, tower) + veteranDamagePct(state, tower) + (tower.sworn ? SWORN_DAMAGE_PCT : 0) + formationPct(state, tower) + TROPHY_PCT * (tower.trophies ?? 0)
    let baseDamage = Math.floor((def.damage * pct) / 100)
    if (tower.spec === 'mortar') baseDamage = Math.floor((baseDamage * MORTAR_DAMAGE_PCT) / 100)
    else if (tower.spec === 'breaker') baseDamage = Math.floor((baseDamage * BREAKER_DAMAGE_PCT) / 100)
    // Capacitor: a deterministic burst cycle — every 4th shot discharges.
    else if (tower.spec === 'capacitor' && (tower.shots + 1) % CAPACITOR_EVERY_SHOTS === 0) {
      baseDamage = Math.floor((baseDamage * CAPACITOR_DAMAGE_PCT) / 100)
    }
    // Lance ramp: consecutive hits on the SAME target each hit harder;
    // switching targets (or the target dying) resets the climb to zero.
    // Bookkeeping happens before the shot so this shot pays for the aim
    // already held, not for itself. The bonus joins the ADDITIVE damage
    // stack — the same math damageBreakdown reports, so the panel's number
    // is the shot's number.
    if (tower.type === 'lance') {
      if (tower.rampTarget === target.id) {
        const prevStacks = tower.rampStacks ?? 0
        tower.rampStacks = Math.min(LANCE_MAX_STACKS, prevStacks + 1)
        if (tower.rampStacks > state.maxRampStacks) state.maxRampStacks = tower.rampStacks
        // The moment the climb tops out is an event — once per climb, not
        // once per capped shot.
        if (tower.rampStacks === LANCE_MAX_STACKS && prevStacks < LANCE_MAX_STACKS) {
          events.push({ type: 'ramp_capped', id: tower.id, cell: tower.cell })
        }
      } else {
        tower.rampTarget = target.id
        // Duelist's Oath: the climb never starts from nothing.
        // High Noon: nor does it lose a step.
        tower.rampStacks = bonded(state, 'high_noon') ? (tower.rampStacks ?? 0) : state.relics.includes('duelists_oath') ? Math.floor((tower.rampStacks ?? 0) / 2) : 0
      }
      const perStack = tower.spec === 'momentum' ? MOMENTUM_RAMP_PCT : LANCE_RAMP_PCT
      const rampBonus = perStack * (tower.rampStacks ?? 0)
      if (rampBonus > 0) baseDamage = Math.floor((def.damage * (pct + rampBonus)) / 100)
    }

    // Overcharge: the armed shot lands at double weight, then the charge is
    // spent and the tower's personal recharge begins. Applied after the
    // additive stack, before the crit roll — a lucky overcharged crit is
    // both, multiplied.
    const wasOvercharged = tower.overcharged === true
    if (tower.overcharged) {
      baseDamage = Math.floor((baseDamage * OVERCHARGE_DAMAGE_PCT) / 100)
      tower.overcharged = false
      // Steady Aim (Ash) shortens the recharge.
      tower.overchargeCd = Math.max(1, Math.floor((OVERCHARGE_COOLDOWN_TICKS * (100 - state.mods.overchargeCdPct)) / 100))
    }

    // One crit roll per shot: a critical cannon shell crits its whole splash,
    // a critical tesla arc crits the whole chain.
    let crit = false
    const critChance = towerCritChancePct(state, tower)
    if (critChance > 0) {
      const roll = nextInt(state.rng.combat, 1, 100)
      state.rng.combat = roll.rng
      crit = roll.value <= critChance
    }
    const critPct = crit ? effectiveCritDamagePct(state) : 100
    const hitIds: number[] = [target.id]

    // Every hit is attributed to the tower: damage always, kill on the blow
    // that empties the enemy's hp — so per-tower stats answer "what is this
    // tower actually doing?" Snipers pierce shields outright; per-target
    // bonuses (arrow vs air, sniper vs elites) apply on top of crits.
    // Shields judge a shot by its HONEST (pre-crit) weight: a lucky crit
    // never slips a light shot through — piercing or heavy hits only.
    const pierceShield = tower.type === 'sniper' || tower.spec === 'longbow' || tower.spec === 'skewer' || (crit && bonded(state, 'red_thread'))
    const shatter = state.relics.includes('shatter')
    const stormCoils = tower.type === 'tesla' && state.relics.includes('storm_coils')
    const cinder = tower.type === 'cannon' && state.relics.includes('cinder_shells')
    // scalePct: secondary hits (Ricochet Strings) land at a fraction of the
    // shot's weight — shields judge the SCALED pre-crit damage, so a weak
    // bounce can bounce off a shield the primary punched through.
    let blocked = false
    const hit = (enemy: Enemy, scalePct = 100): void => {
      let bonus = bonusPctVs(tower.type, enemy) + (shatter && isSlowed(state, enemy) ? SHATTER_BONUS_PCT : 0)
      if (state.doctrine === 'shatter' && isSlowed(state, enemy) && !modernRules(state)) bonus += 20
      const crystals = modernRules(state) && state.doctrine === 'shatter' && isHeavy(tower.type) ? enemy.frostStacks ?? 0 : 0
      bonus += crystals * 20
      if (enemy.id === target.id) bonus += (siegeBurst ? 40 : 0) + (stormBurst ? 75 : 0)
      if (enemy.litTick !== undefined && enemy.litTick >= state.tick - 1) bonus += BURNING_GLASS_PCT
      if (stormCoils) bonus += STORM_COILS_PCT_PER_STACK * enemy.overcharge
      let preCrit = bonus > 0 ? Math.floor((baseDamage * (100 + bonus)) / 100) : baseDamage
      if (scalePct !== 100) preCrit = Math.floor((preCrit * scalePct) / 100)
      if (stormCoils) enemy.overcharge = Math.min(STORM_COILS_MAX_STACKS, enemy.overcharge + 1)
      if (!pierceShield && preCrit <= enemy.shield) { blocked = true; if (modernRules(state)) tower.waveBlocked = (tower.waveBlocked ?? 0) + 1; return } // fully blocked
      const dmg = crit ? Math.floor((preCrit * critPct) / 100) : preCrit
      const dealt = applyHit(enemy, dmg, pierceShield, tower.type === 'spikes')
      tower.damageDealt += dealt
      if (modernRules(state)) tower.waveDamage = (tower.waveDamage ?? 0) + dealt
      if (crystals > 0 && dealt > 0) {
        enemy.frostStacks = 0
        events.push({ type: 'doctrine_trigger', doctrine: 'shatter', id: tower.id, at: { ...enemy.pos } })
      }
      if (dealt > 0) state.damageByTower[tower.type] = (state.damageByTower[tower.type] ?? 0) + dealt
      if (dealt > 0 && enemy.hp === 0) {
        tower.kills += 1
        if (tower.spec === 'trophy' && ENEMIES[enemy.type].elite) tower.trophies = Math.min(TROPHY_MAX, (tower.trophies ?? 0) + 1)
      }
      // Cinder Shells: part of the blow keeps burning. Refresh keeps the
      // hotter of the two burns — stacking would trivialize bosses.
      if (cinder && dealt > 0 && enemy.hp > 0) {
        const perTick = Math.max(1, Math.floor((dealt * CINDER_BURN_PCT) / 100 / CINDER_BURN_TICKS))
        if (perTick >= enemy.burnPerTick) {
          enemy.burnPerTick = perTick
          enemy.burnTicks = CINDER_BURN_TICKS
        }
      }
    }

    switch (tower.type) {
      case 'arrow': {
        hit(target)
        if (tower.spec === 'skyhook' && ENEMIES[target.type].flying) {
          target.hookTicks = SKYHOOK_TICKS
          applySlow(target, SKYHOOK_SLOW_FACTOR, SKYHOOK_TICKS, state)
        }
        // Volley: the shot strikes extra enemies near the target at reduced
        // weight (nearest-first, ties to the older spawn).
        if (tower.spec === 'volley') {
          const rangeSq2 = RICOCHET_RANGE * RICOCHET_RANGE
          for (let extra = 0; extra < VOLLEY_EXTRA_TARGETS; extra++) {
            let next: Enemy | null = null
            let nextDist = 0
            for (const e of alive) {
              if (e.hp <= 0 || e.id === target.id || hitIds.includes(e.id)) continue
              const d = distSq(target.pos, e.pos)
              if (d <= rangeSq2 && (next === null || d < nextDist || (d === nextDist && e.id < next.id))) {
                next = e
                nextDist = d
              }
            }
            if (next === null) break
            hit(next, VOLLEY_PCT)
            hitIds.push(next.id)
          }
        }
        // Ricochet Strings: the shot bounces to the nearest other enemy in
        // reach of the impact (nearest, ties to the older spawn — the same
        // deterministic rule tesla chains use).
        if (state.relics.includes('ricochet_strings')) {
          const rangeSq2 = RICOCHET_RANGE * RICOCHET_RANGE
          let from = target
          const bounced = [target.id]
          for (let left = bonded(state, 'splinterstorm') ? 2 : 1; left > 0; left--) {
            let next: Enemy | null = null
            let nextDist = 0
            for (const e of alive) {
              if (e.hp <= 0 || bounced.includes(e.id)) continue
              const d = distSq(from.pos, e.pos)
              if (d <= rangeSq2 && (next === null || d < nextDist || (d === nextDist && e.id < next.id))) {
                next = e
                nextDist = d
              }
            }
            if (next === null) break
            hit(next, RICOCHET_PCT)
            hitIds.push(next.id)
            bounced.push(next.id)
            from = next
          }
        }
        break
      }
      case 'sniper': {
        hit(target)
        // Overpenetration: the slug carries into one more enemy at full weight.
        if (tower.spec === 'overpen') {
          const rangeSq2 = OVERPEN_RANGE * OVERPEN_RANGE
          let next: Enemy | null = null
          let nextDist = 0
          for (const e of alive) {
            if (e.hp <= 0 || e.id === target.id) continue
            const d = distSq(target.pos, e.pos)
            if (d <= rangeSq2 && (next === null || d < nextDist || (d === nextDist && e.id < next.id))) {
              next = e
              nextDist = d
            }
          }
          if (next !== null) {
            hit(next)
            hitIds.push(next.id)
          }
        }
        // Executor: the spec's own execute — a lower bar than Deadeye's.
        const executeAt = Math.max(
          tower.spec === 'executor' ? EXECUTOR_THRESHOLD_PCT : 0,
          state.relics.includes('deadeye_sigil') ? DEADEYE_EXECUTE_PCT : 0,
        )
        if (
          executeAt > 0 &&
          target.hp > 0 &&
          !target.type.startsWith('boss') &&
          target.hp * 100 <= target.maxHp * executeAt
        ) {
          const executed = target.hp
          target.hp = 0
          tower.damageDealt += executed
          state.damageByTower[tower.type] = (state.damageByTower[tower.type] ?? 0) + executed
          tower.kills += 1
        }
        break
      }
      case 'cannon': {
        if (tower.spec === 'breaker') {
          hit(target) // the whole charge, one target
          break
        }
        let radius = def.splashRadius!
        if (tower.spec === 'mortar') radius = Math.floor((radius * MORTAR_SPLASH_PCT) / 100)
        if (state.relics.includes('heavy_powder')) radius = Math.floor((radius * 130) / 100)
        const radiusSq = radius * radius
        hit(target)
        // Splash falloff: the blast still catches EVERY body in radius (the
        // ring you see is the ring that burns), but each additional one takes
        // less than the body before it, down to a floor.
        //
        // Unbounded full-weight splash was the cheap-win engine. One shell
        // into a ten-pack was ten times its damage, so a cannon wall scaled
        // with how tightly the horde bunched — and the consolidation pass
        // deliberately made the horde bunch. That is how a cannon comp won at
        // 8000 sparks against a curve that says a win costs ~20k. Falloff
        // taxes exactly that multiplication and leaves single-target and
        // small-group shells where they were, so a MIXED comp barely notices
        // while a stack-everything-on-the-choke comp loses its engine.
        const caught: { e: Enemy; d: number }[] = []
        for (const e of alive) {
          if (e.hp <= 0 || e.id === target.id) continue // killed earlier this tick
          const d = distSq(target.pos, e.pos)
          if (d <= radiusSq) caught.push({ e, d })
        }
        // Nearest first, id as tiebreak — entity order stays stable.
        caught.sort((a, b) => a.d - b.d || a.e.id - b.e.id)
        // An overcharged shell is a charge AIMED at one target: the primary
        // takes it, the blast around it does not. Overcharge x splash was the
        // remaining multiplier behind the cheap cannon win — one tap turning
        // a whole pack's worth of damage into double a whole pack's worth —
        // and it is also where the verb's own "+12% for one tower" claim
        // stopped being true. Single-target towers keep the charge in full.
        const chargeDivisor = wasOvercharged ? OVERCHARGE_DAMAGE_PCT : 100
        let sharePct = 100
        for (const { e } of caught) {
          sharePct = Math.max(SPLASH_MIN_PCT, Math.floor((sharePct * SPLASH_FALLOFF_PCT) / 100))
          hit(e, Math.max(1, Math.floor((sharePct * 100) / chargeDivisor)))
          hitIds.push(e.id)
        }
        if (tower.spec === 'thunderclap') for (const e of [target, ...caught.map((c) => c.e)]) hold(e, THUNDERCLAP_HOLD_TICKS)
        break
      }
      case 'frost': {
        hit(target)
        applySlow(target, def.slowFactor!, def.slowTicks!, state)
        addFrostBrittleness(state, target)
        if (tower.spec === 'permafrost') target.brittleTicks = Math.max(target.brittleTicks, def.slowTicks!)
        if (tower.spec === 'glacier' && (tower.shots + 1) % GLACIER_EVERY_SHOTS === 0) hold(target, GLACIER_HOLD_TICKS)
        // Blizzard: the cold lands on everyone near the impact — at half
        // duration. A chill, not a lock: massed blizzards perma-freezing the
        // whole field carried a fuzzer win before this haircut.
        if (tower.spec === 'blizzard') {
          const radiusSq = BLIZZARD_RADIUS * BLIZZARD_RADIUS
          const splashTicks = Math.max(1, Math.floor((def.slowTicks! * BLIZZARD_SPLASH_TICKS_PCT) / 100))
          for (const e of alive) {
            if (e.hp <= 0 || e.id === target.id) continue
            if (distSq(target.pos, e.pos) <= radiusSq) { applySlow(e, def.slowFactor!, splashTicks, state); addFrostBrittleness(state, e) }
          }
        }
        break
      }
      case 'tesla': {
        let chain = def.chain!
        if (tower.spec === 'lattice') chain += LATTICE_EXTRA_CHAIN
        if (state.relics.includes('overcharge')) chain += 2
        if (state.relics.includes('echo_chamber')) chain += 1
        const chainRange = state.relics.includes('echo_chamber')
          ? Math.floor((TESLA_CHAIN_RANGE * 120) / 100)
          : TESLA_CHAIN_RANGE
        const chainRangeSq = chainRange * chainRange
        let current = target
        hit(current)
        while (hitIds.length < chain) {
          let next: Enemy | null = null
          let nextDist = 0
          for (const e of alive) {
            if (e.hp <= 0 || hitIds.includes(e.id)) continue
            const d = distSq(current.pos, e.pos)
            if (d <= chainRangeSq && (next === null || d < nextDist || (d === nextDist && e.id < next.id))) {
              next = e
              nextDist = d
            }
          }
          if (next === null) break
          hit(next)
          hitIds.push(next.id)
          current = next
        }
        if (tower.spec === 'backlash') for (let left = chain - hitIds.length; left > 0 && current.hp > 0; left--) hit(current, BACKLASH_PCT)
        if (bonded(state, 'rolling_thunder'))
          for (const e of alive) if (e.hp > 0 && hitIds.includes(e.id)) applySlow(e, THUNDER_SLOW_FACTOR, THUNDER_SLOW_TICKS, state)
        break
      }
      case 'lance': {
        // Single-target by design: the ramp (applied to baseDamage above) is
        // the whole identity — commitment to one mark, nothing else.
        hit(target)
        // Sunlance: until the climb is done, and then the light has width.
        if (tower.spec === 'sunlance' && tower.rampStacks === LANCE_MAX_STACKS) {
          for (const e of alive) {
            if (e.hp <= 0 || e.id === target.id || distSqToSegment(e.pos, origin, target.pos) > SUNLANCE_WIDTH * SUNLANCE_WIDTH) continue
            hit(e, SUNLANCE_PCT)
            hitIds.push(e.id)
          }
        }
        break
      }
      case 'spikes': {
        // Every body on the plate, with the cannon's falloff so a packed
        // column is worth more than one walker but never ten times one. The
        // charge of an overcharged strike belongs to the first body alone.
        hit(target)
        const caught = alive.filter((e) => e.hp > 0 && e.id !== target.id && distSq(origin, e.pos) <= rangeSq)
        const chargeDivisor = wasOvercharged ? OVERCHARGE_DAMAGE_PCT : 100
        let sharePct = 100
        for (const e of caught) {
          sharePct = Math.max(SPLASH_MIN_PCT, Math.floor((sharePct * SPLASH_FALLOFF_PCT) / 100))
          hit(e, Math.max(1, Math.floor((sharePct * 100) / chargeDivisor)))
          hitIds.push(e.id)
        }
        const standing = [target, ...caught].filter((e) => e.hp > 0)
        if (tower.spec === 'impaler') {
          for (const e of standing) {
            const wound = Math.min(e.hp, Math.floor((e.hp * (e.type.startsWith('boss') ? IMPALER_GUARDIAN_PCT : IMPALER_PCT)) / 100))
            e.hp -= wound
            tower.damageDealt += wound
            state.damageByTower.spikes = (state.damageByTower.spikes ?? 0) + wound
          }
        }
        if (tower.spec === 'caltrops') for (const e of standing) applySlow(e, CALTROPS_SLOW_FACTOR, CALTROPS_SLOW_TICKS, state)
        if (tower.spec === 'mantrap') {
          let toughest: Enemy | null = null
          for (const e of standing) {
            if (e.type.startsWith('boss') || (e.heldTicks ?? 0) > 0) continue
            if (toughest === null || e.hp > toughest.hp) toughest = e
          }
          if (toughest) toughest.heldTicks = MANTRAP_HOLD_TICKS + MANTRAP_IMMUNE_TICKS
        }
        break
      }
    }

    tower.cooldown = effectiveTowerCooldown(state, tower.type, tower.tier, tower.spec)
    tower.shots += 1
    if (modernRules(state)) tower.waveShots = (tower.waveShots ?? 0) + 1
    events.push({
      type: 'tower_fired',
      id: tower.id,
      tower: tower.type,
      from: origin,
      to: { ...target.pos },
      targets: hitIds,
      crit,
      ...(blocked ? { blocked: true } : {}),
    })
  }
}

// ---------------------------------------------------------------------------
// Abilities

export function castAbility(
  state: RunState,
  ability: AbilityId,
  cell: CellPos,
  events: GameEvent[],
): void {
  const def = ABILITIES[ability]
  const at = cellCenter(cell)
  const radiusSq = def.radius * def.radius
  switch (ability) {
    case 'meteor': {
      const damage = Math.floor((def.damage! * (100 + state.mods.damagePct)) / 100)
      for (const e of state.enemies) {
        if (e.hp > 0 && distSq(at, e.pos) <= radiusSq) applyHit(e, damage)
      }
      break
    }
    case 'frost_nova': {
      for (const e of state.enemies) {
        if (e.hp > 0 && distSq(at, e.pos) <= radiusSq) applySlow(e, def.slowFactor!, def.slowTicks!, state)
      }
      break
    }
    case 'gold_rush': {
      state.goldRushTicks = def.durationTicks!
      break
    }
    case 'battle_standard': {
      state.standard = { cell: { ...cell }, ticks: def.durationTicks! }
      for (const tower of state.towers) {
        if ((tower.jamTicks ?? 0) === 0 || distSq(at, cellCenter(tower.cell)) > radiusSq) continue
        tower.jamTicks = 0
        events.push({ type: 'jam_cleared', id: tower.id, at: cellCenter(tower.cell) })
      }
      break
    }
    case 'rampart': {
      raiseRampart(state, cell)
      break
    }
    case 'bulwark': {
      state.bulwarkTicks = def.durationTicks!
      break
    }
  }
  state.abilities[ability] = effectiveAbilityCooldown(state, ability)
  events.push({ type: 'ability_cast', ability, cell })
}

// The ability cooldown a cast will actually incur — Overclock and Swift
// Sigils included, 1s floor. The UI shows this number; castAbility uses it,
// so the display can never drift from the engine.
export function effectiveAbilityCooldown(state: RunState, ability: AbilityId): number {
  let cooldown = ABILITIES[ability].cooldown
  if (state.relics.includes('overclock')) cooldown = Math.floor((cooldown * 75) / 100)
  if (state.mods.abilityCdPct > 0) cooldown = Math.max(30, Math.floor((cooldown * (100 - state.mods.abilityCdPct)) / 100))
  const hand = vowOf(state)?.abilityCdPct
  if (hand) cooldown = Math.max(30, Math.floor((cooldown * (100 - hand)) / 100))
  return cooldown
}

// Ticks between shots for a tower of this type/tier — Quickdraw included.
// Same single-source-of-truth deal: towersFire reloads with this, and the
// tower panel's fire rate is computed from it.
export function effectiveTowerCooldown(state: RunState, type: TowerType, tier: 1 | 2 | 3, spec: TowerSpecId | null = null): number {
  let base = towerTier(type, tier).cooldown
  if (spec === 'mortar') base = Math.floor((base * MORTAR_COOLDOWN_PCT) / 100)
  return state.relics.includes('quickdraw') ? Math.max(3, Math.floor((base * QUICKDRAW_COOLDOWN_PCT) / 100)) : base
}

// Targeting range for a tower of this type/tier — Longsight included. Used
// by towersFire and by every UI surface that quotes a range, so the numbers
// players read are the numbers the engine rolls.
export function effectiveTowerRange(state: RunState, type: TowerType, tier: 1 | 2 | 3, spec: TowerSpecId | null = null): number {
  let base = towerTier(type, tier).range
  if (spec === 'longbow') base = Math.floor((base * LONGBOW_RANGE_PCT) / 100)
  if (state.relics.includes('longsight')) base = Math.floor((base * LONGSIGHT_RANGE_PCT) / 100)
  return Math.floor((base * (vowOf(state)?.rangePct ?? 100) * (decreeOf(state)?.rangePct ?? 100)) / 10_000)
}

// The single source of a PLACED tower's true targeting radius on this board —
// spec, relics, and mesa terrain included. towersFire fires with this and
// the UI draws its range rings and tooltips from it, so the circle players
// see is exactly the circle the engine rolls. (Beacons are the exception
// everywhere: their aura reach is raw tier range by design — beaconAuraPct.)
export function towerRangeOnBoard(state: RunState, map: MapDef, tower: Tower): number {
  let range = effectiveTowerRange(state, tower.type, tower.tier, tower.spec)
  if (map.mesa.length > 0 && map.mesa[cellIndex(map, tower.cell)]) {
    range = Math.floor((range * MESA_RANGE_PCT) / 100)
  }
  const dark = state.assault ? assaultOn(state, state.phase === 'build' ? state.wave + 1 : state.wave)?.rangePct : undefined
  if (dark !== undefined) range = Math.floor((range * dark) / 100)
  if (state.activeBoon === 'clear_air') range = Math.floor((range * BOON_RANGE_PCT) / 100)
  return range
}

// ---------------------------------------------------------------------------
// Per-tick bookkeeping

export function tickStatuses(state: RunState): void {
  for (const e of state.enemies) {
    // Cinder Shells: the burn is elemental — armor and shields don't help.
    // Deaths are collected by the next collectDead pass.
    if (e.burnTicks > 0 && e.hp > 0) {
      e.burnTicks -= 1
      const dealt = Math.min(e.hp, e.burnPerTick)
      e.hp -= dealt
      if (dealt > 0) state.damageByTower.cannon = (state.damageByTower.cannon ?? 0) + dealt
      if (e.burnTicks === 0) e.burnPerTick = 0
    }
    if (e.heldTicks) e.heldTicks -= 1
    if (e.hookTicks) e.hookTicks -= 1
    if (e.brittleTicks > 0) e.brittleTicks -= 1
    if (e.slowTicks > 0) {
      e.slowTicks -= 1
      if (e.slowTicks === 0) { e.slowFactor = 100; if (e.frostStacks !== undefined) e.frostStacks = 0 }
    }
    // Wraiths flicker: corporeal for visibleTicks, phased for hiddenTicks.
    const phasing = ENEMIES[e.type].phasing
    if (phasing) {
      e.phaseCooldown -= 1
      if (e.phaseCooldown <= 0) {
        e.phased = !e.phased
        e.phaseCooldown = e.phased ? phasing.hiddenTicks : phasing.visibleTicks
      }
    }
  }
  // Ability cooldowns recover ONLY while a wave is live. Abilities cannot be
  // cast in the build phase, so build-time recovery meant any unhurried
  // player had everything ready every wave — cooldown durations (and every
  // cooldown-reduction pickup) were dead stats. Combat-only recovery makes
  // cooldown time a real in-fight resource at every play speed.
  if (state.phase === 'wave') {
    // Combo haste: a held streak doubles recharge — the streak's whole
    // reward is tempo, so keeping the mow alive cycles abilities faster.
    // Quickened Air (wave boon) adds another point on top.
    const recover = (state.combo >= COMBO_HASTE_THRESHOLD ? 2 : 1) + (state.activeBoon === 'swift' ? 1 : 0)
    for (const key of Object.keys(state.abilities)) {
      const cd = state.abilities[key]!
      if (cd > 0) state.abilities[key] = Math.max(0, cd - recover)
    }
  }
  if (state.goldRushTicks > 0) state.goldRushTicks -= 1
  if (state.bulwarkTicks > 0) state.bulwarkTicks -= 1
  if (state.standard && --state.standard.ticks <= 0) delete state.standard
}

// Carriers hatch broods of lesser enemies at their own position while alive.
// Children get fresh (highest) ids, so appending preserves spawn order.
// Boss signature mechanics: tick the timers, trigger the windows. Carapace
// raises a break-or-wait immunity window; gale hastens every OTHER enemy —
// unless it is already slowed (applySlow keeps the strongest factor, so
// frost coverage cancels the storm outright).
export function bossMechanics(state: RunState, events: GameEvent[]): void {
  for (const boss of state.enemies) {
    const mech = ENEMIES[boss.type].mech
    if (!mech || boss.hp <= 0) continue
    if (boss.mechActiveTicks > 0) boss.mechActiveTicks -= 1
    if (boss.mechCooldown === 30) events.push({ type: 'boss_warning', id: boss.id })
    if (boss.mechCooldown > 0) {
      boss.mechCooldown -= 1
      continue
    }
    boss.mechCooldown = mech.everyTicks
    if (mech.kind === 'carapace') {
      boss.mechActiveTicks = mech.durationTicks
      events.push({ type: 'boss_carapace', id: boss.id })
    } else {
      let hastened = 0
      for (const e of state.enemies) {
        if (e.id === boss.id || e.hp <= 0 || e.slowTicks > 0) continue
        e.slowFactor = GALE_SPEED_PCT
        e.slowTicks = mech.durationTicks
        hastened += 1
      }
      events.push({ type: 'boss_gale', id: boss.id, hastened })
    }
  }
}

// Sappers: each throws at the nearest fighting tower in reach that is not
// already jammed. Ties go to the older tower (array order is id order).
export function sappersThrow(state: RunState, events: GameEvent[]): void {
  for (const e of state.enemies) {
    const jam = ENEMIES[e.type].jam
    if (!jam || e.hp <= 0) continue
    if ((e.jamCooldown ?? 0) > 0) {
      e.jamCooldown = e.jamCooldown! - 1
      continue
    }
    let best: Tower | null = null
    let bestSq = jam.radius * jam.radius + 1
    for (const tower of state.towers) {
      // Plates in the ground are beneath a Sapper's notice, or a cheap one
      // would draw every charge meant for the towers behind it.
      if (TOWERS[tower.type].support || TOWERS[tower.type].laid || (tower.jamTicks ?? 0) > 0) continue
      const d = distSq(e.pos, cellCenter(tower.cell))
      if (d < bestSq) {
        best = tower
        bestSq = d
      }
    }
    if (!best) continue // holds the charge until a tower comes into reach
    best.jamTicks = jam.durationTicks
    e.jamCooldown = jam.everyTicks
    events.push({ type: 'tower_jammed', id: best.id, by: e.id, from: { ...e.pos }, to: cellCenter(best.cell) })
  }
}

export function carrierBroods(state: RunState, events: GameEvent[]): void {
  const children: Enemy[] = []
  for (const carrier of state.enemies) {
    const brood = ENEMIES[carrier.type].brood
    if (!brood || carrier.hp <= 0) continue
    if (carrier.broodCooldown > 0) {
      carrier.broodCooldown -= 1
      continue
    }
    carrier.broodCooldown = brood.everyTicks
    const def = ENEMIES[brood.type]
    for (let i = 0; i < brood.count; i++) {
      const hp = scaledHp(brood.type, state.hpScalePct)
      const id = state.nextEntityId
      state.nextEntityId += 1
      children.push({
        id,
        type: brood.type,
        pos: { ...carrier.pos },
        hp,
        maxHp: hp,
        speed: def.speed,
        slowFactor: 100,
        slowTicks: 0,
        bounty: 0, // hatchlings pay nothing — stalling a carrier is never profit
        damage: def.damage,
        shield: def.shield,
        armor: 0, // hatchlings and shards are trash — no defense stats
        healCooldown: 0,
        broodCooldown: 0,
        phased: false,
        phaseCooldown: 0,
        burnTicks: 0,
        burnPerTick: 0,
        overcharge: 0,
        mechCooldown: 0,
        mechActiveTicks: 0,
        brittleTicks: 0,
        targetCell: null,
      })
      events.push({ type: 'enemy_spawned', id, enemy: brood.type })
    }
  }
  if (children.length > 0) state.enemies = state.enemies.concat(children)
}

// Healers pulse healing to nearby wounded allies. Runs after movement so the
// pulse lands where enemies actually are this tick.
export function enemyAuras(state: RunState, events: GameEvent[]): void {
  for (const healer of state.enemies) {
    const heal = ENEMIES[healer.type].heal
    if (!heal || healer.hp <= 0) continue
    if (healer.healCooldown > 0) {
      healer.healCooldown -= 1
      continue
    }
    const amount = Math.max(1, Math.floor((heal.amount * state.hpScalePct) / 100))
    const radiusSq = heal.radius * heal.radius
    const healed: number[] = []
    for (const e of state.enemies) {
      if (e.id === healer.id || e.hp <= 0 || e.hp >= e.maxHp) continue
      if (distSq(healer.pos, e.pos) > radiusSq) continue
      e.hp = Math.min(e.maxHp, e.hp + amount)
      healed.push(e.id)
    }
    healer.healCooldown = heal.everyTicks
    if (healed.length > 0) events.push({ type: 'enemy_healed', healer: healer.id, targets: healed, amount })
  }
}

// Integer point-to-segment distance², for the beam's path. Pure arithmetic
// (projection with floored division) — no trig, spec-stable.
function distSqToSegment(p: Vec, a: Vec, b: Vec): number {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const lenSq = abx * abx + aby * aby
  let tNum = (p.x - a.x) * abx + (p.y - a.y) * aby
  if (lenSq === 0) tNum = 0
  else if (tNum < 0) tNum = 0
  else if (tNum > lenSq) tNum = lenSq
  const cx = lenSq === 0 ? a.x : a.x + Math.floor((abx * tNum) / lenSq)
  const cy = lenSq === 0 ? a.y : a.y + Math.floor((aby * tNum) / lenSq)
  const dx = p.x - cx
  const dy = p.y - cy
  return dx * dx + dy * dy
}

// Venting is shared between phases: build-phase downtime cools the beam too
// (a hot barrel doesn't care what phase the war is in).
export function beamVent(state: RunState): void {
  if (state.beamHeat > 0) {
    state.beamHeat = Math.max(0, state.beamHeat - BEAM_COOL_PER_TICK)
    if (state.beamHeat === 0) state.beamOverheated = false
  }
}

// The Spire beam: the player's own hand. The ray runs spire → aim point and
// bites EVERYTHING along it — the line you see is the line that burns.
// Aimed = heating (a hose that's on is hot whether or not it bites);
// overheat locks it until fully vented. Every bite goes through applyHit
// unmodified — armor taxes it, shields block it, phased wraiths are beyond
// it — but the ray never finishes anything: see the clamp below.
export function beamFire(state: RunState, map: MapDef, events: GameEvent[]): void {
  if (state.beamTarget === null || state.beamOverheated) {
    beamVent(state)
    return
  }
  state.beamHeat += 1
  if (state.beamHeat >= BEAM_HEAT_MAX) {
    state.beamHeat = BEAM_HEAT_MAX
    state.beamOverheated = true
    events.push({ type: 'beam_overheated' })
    return
  }
  const from = cellCenter(map.spire)
  const rSq = BEAM_RADIUS * BEAM_RADIUS
  const glass = state.relics.includes('burning_glass')
  for (const e of state.enemies) {
    if (e.hp <= 0 || e.phased) continue
    if (distSqToSegment(e.pos, from, state.beamTarget) <= rSq) {
      if (glass) e.litTick = state.tick
      // The beam SOFTENS — it never lands the killing blow, leaving every
      // target at 1 HP for a tower (or your own execute) to finish.
      //
      // Without this it was not a hose but the main gun: 1 damage a tick to
      // EVERY body on the line is 30 damage a second times the length of the
      // column, free, from wave 1, forever. The 2026-07 hunt found a build
      // that won at 5000 sparks on frost towers and nothing else — the frost
      // slowed, the beam killed, and pulling the beam out of that genome
      // dropped it from a victory to wave ONE. Slowed enemies plus infinite
      // free damage is a soft-lock no throughput trim can reach: cutting the
      // beam to a quarter of its output only made the same clear take
      // longer, because nothing was ever racing it. Denying the last point
      // of damage is what makes it a supplement instead of a substitute, and
      // it hands the kill to the execute window — burn it down, then finish
      // it by hand.
      if (e.hp > 1) {
        applyHit(e, BEAM_DAMAGE_PER_TICK)
        if (e.hp < 1) e.hp = 1
      }
    }
  }
}

// The coin loop, every tick in every live phase: the cursor-collector banks
// what it reaches instantly (the render answers with the magnet suck), the
// Spire Magnet catches coins inside its radius and reels them home at
// AUTO_COLLECT_PULL_SPEED (a visible drift — the coin entity itself moves),
// and anything older than COIN_LIFETIME_TICKS fizzles away, gold and all.
export function tickCoins(state: RunState, map: MapDef, events: GameEvent[]): void {
  if (state.coins.length === 0) return
  const spire = cellCenter(map.spire)
  const collectSq = state.mods.collectRadius * state.mods.collectRadius
  const autoSq = state.mods.autoCollectRadius * state.mods.autoCollectRadius
  const kept: Coin[] = []
  for (const coin of state.coins) {
    // Planning never costs a bounty. Collection still works.
    if (state.phase === 'build' && coin.bornTick < state.tick) coin.bornTick += 1
    // Manual collection wins ties: the hand is faster than the magnet.
    if (state.collectAt !== null && distSq(coin.pos, state.collectAt) <= collectSq) {
      state.gold += coin.gold
      if (state.waveStats) state.waveStats.bonusCollected += coin.gold
      events.push({ type: 'coin_collected', from: { ...coin.pos }, to: { ...state.collectAt }, gold: coin.gold, auto: false })
      continue
    }
    if (state.mods.autoCollectRadius > 0 && !coin.pulling && distSq(coin.pos, spire) <= autoSq) {
      coin.pulling = true // caught — the reel-in is visible, not instant
    }
    if (coin.pulling) {
      const dx = spire.x - coin.pos.x
      const dy = spire.y - coin.pos.y
      const dist = Math.max(1, isqrt(dx * dx + dy * dy))
      if (dist <= AUTO_COLLECT_PULL_SPEED) {
        state.gold += coin.gold
      if (state.waveStats) state.waveStats.bonusCollected += coin.gold
        events.push({ type: 'coin_collected', from: { ...coin.pos }, to: { ...spire }, gold: coin.gold, auto: true })
        continue
      }
      coin.pos.x += Math.floor((dx * AUTO_COLLECT_PULL_SPEED) / dist)
      coin.pos.y += Math.floor((dy * AUTO_COLLECT_PULL_SPEED) / dist)
      kept.push(coin) // a pulling coin never expires — it's already yours
      continue
    }
    if (state.tick - coin.bornTick >= COIN_LIFETIME_TICKS) {
      if (state.waveStats) state.waveStats.bonusMissed += coin.gold
      events.push({ type: 'coin_expired', at: { ...coin.pos }, gold: coin.gold })
      continue
    }
    kept.push(coin)
  }
  state.coins = kept
}

export function collectDead(state: RunState, events: GameEvent[]): void {
  const map = getRunMap(state)
  const fallen: Vec[] = []
  const survivors: Enemy[] = []
  const children: Enemy[] = []
  const routs: { pos: Vec; type: Enemy['type'] }[] = []
  const bursts: { pos: Vec; damage: number }[] = [] // rules 7: Shatterheart, after the pass
  const wildfire = bonded(state, 'wildfire')
  const embers: { pos: Vec; perTick: number }[] = []
  for (const e of state.enemies) {
    if (e.hp > 0) {
      survivors.push(e)
      continue
    }
    if (e.champion === 'twice_born' && !e.risen) {
      e.risen = true
      e.hp = Math.max(1, Math.floor((e.maxHp * TWICE_BORN_PCT) / 100))
      e.burnTicks = 0
      e.burnPerTick = 0
      survivors.push(e)
      events.push({ type: 'wight_rose', id: e.id, at: { ...e.pos } })
      continue
    }
    // A Wight gets up once, unless a cairn is near enough to keep it.
    if (e.type === 'wight' && !e.risen && cairnNear(map, e.pos) < 0) {
      e.risen = true
      e.hp = Math.max(1, Math.floor((e.maxHp * WIGHT_RISE_PCT) / 100))
      e.burnTicks = 0
      e.burnPerTick = 0
      survivors.push(e)
      events.push({ type: 'wight_rose', id: e.id, at: { ...e.pos } })
      continue
    }
    fallen.push({ ...e.pos })
    if (wildfire && e.burnTicks > 0) embers.push({ pos: { ...e.pos }, perTick: Math.max(1, Math.floor((e.burnPerTick * WILDFIRE_PCT) / 100)) })
    let bounty = e.bounty
    if (state.relics.includes('golden_touch')) bounty += 2
    // Every second kill: the horde rebalance made flat per-kill gold scale
    // with body count — at +1 on EVERY kill this common relic out-earned
    // mints and carried a 5k-spark victory in the 2026-07 deep hunt.
    if (state.relics.includes('bounty_banner') && state.kills % 2 === 1) bounty += 1
    bounty = Math.floor((bounty * (100 + state.mods.goldPct)) / 100)
    if (state.goldRushTicks > 0) bounty *= 2
    bounty *= giantHealth(state, e.type)
    // Fortune Idol: a seeded chance for any kill to pay out double.
    let lucky = false
    if (state.relics.includes('fortune_idol')) {
      const roll = nextInt(state.rng.combat, 1, 100)
      state.rng.combat = roll.rng
      if (roll.value <= FORTUNE_IDOL_CHANCE_PCT) {
        lucky = true
        bounty *= bonded(state, 'midas') ? 3 : 2
      }
    }
    // Combo: this kill joins the streak. The reward is tempo (ability
    // recharge haste above the threshold), never gold — flat per-kill gold
    // re-broke the economy the first time it was tried here.
    state.combo += 1
    state.comboTicks = COMBO_WINDOW_TICKS
    if (state.combo > state.bestCombo) state.bestCombo = state.combo
    if (state.combo % COMBO_MILESTONE === 0) events.push({ type: 'combo_milestone', combo: state.combo })
    if (state.activeBoon === 'bounty') bounty += BOON_BOUNTY_GOLD // War Levy, this wave only
    // The bounty is PHYSICAL: it drops where the enemy fell and lives for
    // COIN_LIFETIME_TICKS. Collect it (cursor/finger, or the Spire Magnet)
    // or lose it — the floor of the economy (wave clears, mints) stays
    // direct; the bounty layer rewards presence.
    let dropped = bounty
    if (modernRules(state)) {
      // 95% guaranteed, 5% optional. Carry fractional gold across kills so
      // small bounties keep their exact value; perfect pickup stays at the
      // previous economy ceiling, without making collection mandatory.
      const guaranteed = bounty * 95 + (state.bountyRemainder ?? 0)
      const banked = Math.floor(guaranteed / 100)
      state.bountyRemainder = guaranteed % 100
      dropped = bounty - banked
      state.gold += banked
      if (state.waveStats) { state.waveStats.bankedGold += banked; state.waveStats.kills += 1 }
    }
    if (dropped > 0) {
      const pile = state.coins.find(c => c.bornTick === state.tick && !c.pulling && distSq(c.pos, e.pos) <= 350 * 350)
      if (pile) pile.gold += dropped
      else state.coins.push({ id: state.nextEntityId, pos: { ...e.pos }, gold: dropped, bornTick: state.tick, pulling: false })
      state.nextEntityId += 1
    }
    state.kills += 1
    state.killsByEnemy[e.type] = (state.killsByEnemy[e.type] ?? 0) + 1
    events.push({ type: 'enemy_killed', id: e.id, enemy: e.type, at: { ...e.pos }, bounty, lucky })
    if (e.champion) {
      // The prize is tempo: everything the player can do, ready again.
      for (const id of Object.keys(state.abilities) as AbilityId[]) state.abilities[id] = 0
      state.executeCd = 0
      state.commandCharges = commandChargeCap(state.mods)
      state.commandRecharge = 0
      const avenged = state.nemesis?.id === e.id
      if (avenged) state.nemesis!.slain = true
      events.push({ type: 'champion_felled', at: { ...e.pos }, ...(avenged ? { avenged: state.nemesis!.name } : {}) })
    }
    // Shatterheart: a slowed death detonates. Elemental — ignores shields
    // and armor. Rules 7 applies every burst after this pass, so victims
    // dropped to zero are collected next tick: no cascades within a tick.
    // (Before rules 7, victims later in the array died in this same pass.)
    if (state.relics.includes('shatterheart') && isSlowed(state, e)) {
      const radiusSq = SHATTERHEART_RADIUS * SHATTERHEART_RADIUS
      const burst = Math.max(1, Math.floor((e.maxHp * SHATTERHEART_PCT) / 100))
      if (rules7(state)) bursts.push({ pos: { ...e.pos }, damage: burst })
      else for (const other of state.enemies) {
        if (other.id === e.id || other.hp <= 0) continue
        if (distSq(e.pos, other.pos) <= radiusSq) {
          const dealt = Math.min(other.hp, burst)
          other.hp -= dealt
          state.damageByTower.frost = (state.damageByTower.frost ?? 0) + dealt
        }
      }
    }
    // Soul Harvest: the horde's own mass mends the walls, one drop at a time.
    if (
      state.relics.includes('soul_harvest') &&
      state.kills % SOUL_HARVEST_EVERY_KILLS === 0 &&
      state.spireHp < state.spireMaxHp
    ) {
      state.spireHp += 1
      events.push({ type: 'spire_repaired', amount: 1, cost: 0, spireHp: state.spireHp })
    }

    if (ENEMIES[e.type].rally) routs.push({ pos: { ...e.pos }, type: e.type })
    // Splitters burst into shards where they fell.
    const split = ENEMIES[e.type].splitInto
    if (split) {
      const def = ENEMIES[split.type]
      for (let i = 0; i < split.count; i++) {
        const hp = scaledHp(split.type, state.hpScalePct)
        const id = state.nextEntityId
        state.nextEntityId += 1
        children.push({
          id,
          type: split.type,
          pos: { ...e.pos },
          hp,
          maxHp: hp,
          speed: def.speed,
          slowFactor: 100,
          slowTicks: 0,
          bounty: def.bounty,
          damage: def.damage,
          shield: def.shield,
          armor: 0, // shards carry no defense stats
          healCooldown: 0,
          broodCooldown: 0,
          phased: false,
          phaseCooldown: 0,
          burnTicks: 0,
          burnPerTick: 0,
          overcharge: 0,
          mechCooldown: 0,
          mechActiveTicks: 0,
          brittleTicks: 0,
          targetCell: null,
        })
        events.push({ type: 'enemy_spawned', id, enemy: split.type })
      }
    }
  }
  // Each death passes on a cooler fire than the one it died in, so a blaze
  // runs through a crowd and burns itself out.
  for (const ember of embers) {
    let caught = false
    for (const other of survivors) {
      if (other.hp <= 0 || (other.burnTicks > 0 && other.burnPerTick >= ember.perTick) || distSq(ember.pos, other.pos) > WILDFIRE_RADIUS * WILDFIRE_RADIUS) continue
      other.burnPerTick = ember.perTick
      other.burnTicks = CINDER_BURN_TICKS
      caught = true
    }
    if (caught) events.push({ type: 'fire_spread', at: ember.pos })
  }
  const burstReach = bonded(state, 'avalanche') ? AVALANCHE_RADIUS : SHATTERHEART_RADIUS
  const radiusSq = burstReach * burstReach
  for (const burst of bursts) {
    for (const other of survivors) {
      if (other.hp <= 0 || distSq(burst.pos, other.pos) > radiusSq) continue
      const dealt = Math.min(other.hp, burst.damage)
      other.hp -= dealt
      state.damageByTower.frost = (state.damageByTower.frost ?? 0) + dealt
    }
  }
  // A fallen Hornbearer turns its own horn against the column.
  for (const rout of routs) {
    const { radius, routPct, routTicks } = ENEMIES[rout.type].rally!
    let count = 0
    for (const e of survivors) {
      if (e.hp <= 0 || distSq(rout.pos, e.pos) > radius * radius) continue
      e.slowFactor = Math.min(e.slowTicks > 0 ? e.slowFactor : 100, routPct)
      e.slowTicks = Math.max(e.slowTicks, routTicks)
      count += 1
    }
    events.push({ type: 'horde_routed', at: rout.pos, count })
  }
  // Children have the highest ids, so appending keeps spawn order stable.
  state.enemies = survivors.concat(children)
  feedCairns(state, map, fallen, events)
}

// Integer square root (floor) by Newton's method. Math.sqrt is only
// "implementation-approximated" by the spec; this is exact everywhere.
export function isqrt(n: number): number {
  if (n <= 0) return 0
  let x = n
  let y = Math.floor((x + 1) / 2)
  while (y < x) {
    x = y
    y = Math.floor((x + Math.floor(n / x)) / 2)
  }
  return x
}

// Deterministic "densest cluster" helper used by bots and available to UI:
// the position of the enemy with the most living enemies within `radius`.
export function densestEnemyCell(state: RunState, radius: number): CellPos | null {
  let best: Enemy | null = null
  let bestCount = 0
  const radiusSq = radius * radius
  for (const e of state.enemies) {
    if (e.hp <= 0) continue
    let count = 0
    for (const other of state.enemies) {
      if (other.hp > 0 && distSq(e.pos, other.pos) <= radiusSq) count += 1
    }
    // Enemies iterate in ascending id order, so ties keep the earliest spawn.
    if (count > bestCount) {
      best = e
      bestCount = count
    }
  }
  return best ? cellOf(best.pos) : null
}

// Draw distinct relics from the relic stream for an offer, weighted by
// rarity: roll a rarity bucket (among those still available), then uniform
// within it. Legendaries are events, not table stakes.
export function drawRelicOffer(state: RunState, pool: string[], size: number): string[] {
  const remaining = [...pool]
  const offer: string[] = []
  const rarities = ['common', 'rare', 'legendary'] as const
  while (offer.length < size && remaining.length > 0) {
    const present = rarities.filter((r) => remaining.some((id) => RELICS[id as RelicId].rarity === r))
    const total = present.reduce((sum, r) => sum + RELIC_RARITY_WEIGHTS[r], 0)
    const roll = nextInt(state.rng.relics, 1, total)
    state.rng.relics = roll.rng
    let v = roll.value
    let rarity = present[0]!
    for (const r of present) {
      v -= RELIC_RARITY_WEIGHTS[r]
      if (v <= 0) {
        rarity = r
        break
      }
    }
    const bucket = remaining.filter((id) => RELICS[id as RelicId].rarity === rarity)
    const pick = nextInt(state.rng.relics, 0, bucket.length - 1)
    state.rng.relics = pick.rng
    const chosen = bucket[pick.value]!
    remaining.splice(remaining.indexOf(chosen), 1)
    offer.push(chosen)
  }
  // Pity floor: past RELIC_PITY_WAVE an all-common offer upgrades its last
  // slot to a random rare-or-better still in the pool. Deep runs are decided
  // by relics; a blank offer at wave 20 is variance nobody enjoys.
  if (state.wave >= RELIC_PITY_WAVE && offer.length > 0) {
    const allCommon = offer.every((id) => RELICS[id as RelicId].rarity === 'common')
    const upgrades = remaining.filter((id) => RELICS[id as RelicId].rarity !== 'common')
    if (allCommon && upgrades.length > 0) {
      const pick = nextInt(state.rng.relics, 0, upgrades.length - 1)
      state.rng.relics = pick.rng
      offer[offer.length - 1] = upgrades[pick.value]!
    }
  }
  return offer
}

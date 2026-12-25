import { BIOME_IDS } from '../data/biomes'
import { GALE_SPEED_PCT, REPAIR_CASTS_PER_WAVE } from '../data/content'
import { cellIndex, inBounds, sameCell } from './grid'
import { getRunMap } from './mapgen'
import type { Rng } from './rng'
import type { RunState } from './types'

// Structural truths that must hold in every reachable state, no matter what
// commands or seeds produced it. The property suite hammers these with random
// inputs; the harness can also run them after every tick in dev builds.
export function assertInvariants(state: RunState): void {
  assertFiniteNumbers(state, 'state')
  const map = getRunMap(state)

  check(Number.isInteger(state.tick) && state.tick >= 0, `tick must be a non-negative integer, got ${state.tick}`)
  check(Number.isInteger(state.wave) && state.wave >= 0, `wave must be a non-negative integer, got ${state.wave}`)
  check(
    Number.isInteger(state.startWave) && state.startWave >= 0 && state.startWave <= state.wave,
    `startWave must be in [0, wave], got ${state.startWave}`,
  )
  check(
    Number.isInteger(state.wavesCleared) && state.wavesCleared >= 0 && state.wavesCleared <= state.wave,
    `wavesCleared must be in [0, wave], got ${state.wavesCleared} (wave ${state.wave})`,
  )
  check(Number.isInteger(state.gold) && state.gold >= 0, `gold must be a non-negative integer, got ${state.gold}`)
  check(Number.isInteger(state.kills) && state.kills >= 0, `kills must be non-negative, got ${state.kills}`)
  check(
    Number.isInteger(state.spireHp) && state.spireHp >= 0 && state.spireHp <= state.spireMaxHp,
    `spireHp must be in [0, ${state.spireMaxHp}], got ${state.spireHp}`,
  )
  check(state.sparksEarned >= 0, `sparksEarned must be non-negative, got ${state.sparksEarned}`)
  check(
    ['build', 'wave', 'defeat', 'victory'].includes(state.phase),
    `unknown phase ${String(state.phase)}`,
  )
  check(state.phase !== 'defeat' || state.spireHp === 0, 'defeat requires a fallen spire')
  check(state.phase !== 'victory' || state.victoryClaimed, 'victory phase requires a claimed victory')
  check(
    state.activeAffix === null || ['frenzied', 'armored', 'horde', 'vanguard', 'shielded'].includes(state.activeAffix),
    `unknown affix ${String(state.activeAffix)}`,
  )

  // Entities
  const ids = new Set<number>()
  for (const t of state.towers) {
    check(!ids.has(t.id), `duplicate entity id ${t.id}`)
    ids.add(t.id)
    check(t.id < state.nextEntityId, `tower id ${t.id} >= nextEntityId`)
    check(inBounds(map, t.cell), `tower ${t.id} out of bounds`)
    check(!map.rocks[cellIndex(map, t.cell)], `tower ${t.id} on a rock`)
    check(!map.marsh[cellIndex(map, t.cell)], `tower ${t.id} on marsh`)
    check(!sameCell(t.cell, map.spawn) && !sameCell(t.cell, map.spire), `tower ${t.id} on gate/spire`)
    check(t.cooldown >= 0 && Number.isInteger(t.cooldown), `tower ${t.id} negative cooldown`)
    check(t.tier >= 1 && t.tier <= 3, `tower ${t.id} bad tier ${t.tier}`)
    check(Number.isInteger(t.enhance) && t.enhance >= 0, `tower ${t.id} bad enhance ${t.enhance}`)
    check(t.enhance === 0 || t.tier === 3, `tower ${t.id} enhanced before tier 3`)
    check(Number.isInteger(t.kills) && t.kills >= 0, `tower ${t.id} bad kills ${t.kills}`)
    check(Number.isInteger(t.damageDealt) && t.damageDealt >= 0, `tower ${t.id} bad damageDealt`)
    check(Number.isInteger(t.shots) && t.shots >= 0, `tower ${t.id} bad shots ${t.shots}`)
    check(t.shots > 0 || (t.kills === 0 && t.damageDealt === 0), `tower ${t.id} has stats without shots`)
  }
  const towerCells = new Set(state.towers.map((t) => cellIndex(map, t.cell)))
  check(towerCells.size === state.towers.length, 'two towers share a cell')

  for (const e of state.enemies) {
    check(!ids.has(e.id), `duplicate entity id ${e.id}`)
    ids.add(e.id)
    check(e.id < state.nextEntityId, `enemy id ${e.id} >= nextEntityId`)
    // Burns tick after the dead are collected, so an enemy can end a tick
    // at 0 hp; the next tick collects it before anything else moves.
    check(e.hp >= 0 && e.hp <= e.maxHp, `enemy ${e.id} hp ${e.hp} out of [0, ${e.maxHp}]`)
    check(
      e.pos.x >= 0 && e.pos.x <= map.width * 1000 && e.pos.y >= 0 && e.pos.y <= map.height * 1000,
      `enemy ${e.id} out of the world at ${e.pos.x},${e.pos.y}`,
    )
    // A gale boss hastens enemies through the same factor slows use.
    check(e.slowFactor >= 1 && e.slowFactor <= Math.max(100, GALE_SPEED_PCT), `enemy ${e.id} slowFactor ${e.slowFactor}`)
    check(e.slowTicks >= 0, `enemy ${e.id} negative slowTicks`)
    check(Number.isInteger(e.armor) && e.armor >= 0, `enemy ${e.id} bad armor ${e.armor}`)
    check(Number.isInteger(e.healCooldown) && e.healCooldown >= 0, `enemy ${e.id} bad healCooldown`)
    check(Number.isInteger(e.broodCooldown) && e.broodCooldown >= 0, `enemy ${e.id} bad broodCooldown`)
    check(Number.isInteger(e.phaseCooldown) && e.phaseCooldown >= 0, `enemy ${e.id} bad phaseCooldown`)
  }

  // Enemy ids strictly increase with array position (stable iteration order).
  for (let i = 1; i < state.enemies.length; i++) {
    check(state.enemies[i]!.id > state.enemies[i - 1]!.id, 'enemy array not in spawn order')
  }

  for (const p of state.pendingSpawns) {
    check(Number.isInteger(p.tick), 'pendingSpawn tick must be an integer')
  }
  check(
    state.pendingSpawns.length === 0 || state.phase === 'wave',
    'pendingSpawns outside of a wave',
  )

  if (state.rampart) check(Number.isInteger(state.rampart.ticks) && state.rampart.ticks > 0, 'bad rampart')
  if (state.standard) check(Number.isInteger(state.standard.ticks) && state.standard.ticks > 0, 'bad standard')
  check(Number.isInteger(state.bulwarkTicks) && state.bulwarkTicks >= 0, 'bad bulwarkTicks')
  for (const [ability, cd] of Object.entries(state.abilities)) {
    check(Number.isInteger(cd) && cd >= 0, `ability ${ability} cooldown ${cd}`)
  }

  check(
    Number.isInteger(state.mods.critChancePct) && state.mods.critChancePct >= 0 && state.mods.critChancePct <= 100,
    `mods.critChancePct must be in [0, 100], got ${state.mods.critChancePct}`,
  )

  for (const c of state.cataclysms) {
    check(
      ['surge', 'juggernaut', 'swarm', 'dampening', 'crumbling', 'ironclad'].includes(c),
      `unknown cataclysm ${String(c)}`,
    )
  }
  check(
    state.cataclysms.length === 0 || state.victoryClaimed,
    'cataclysms can only strike after the victory wave',
  )
  if (state.cataclysmOffer !== null) {
    check(state.cataclysmOffer.length === 2, 'cataclysm offer must hold exactly two options')
    check(new Set(state.cataclysmOffer).size === 2, 'cataclysm offer options must be distinct')
    for (const c of state.cataclysmOffer) {
      check(
        ['surge', 'juggernaut', 'swarm', 'dampening', 'crumbling', 'ironclad'].includes(c),
        `unknown offered cataclysm ${String(c)}`,
      )
    }
    check(state.victoryClaimed, 'cataclysm offers only exist past the victory wave')
  }

  for (const t of state.trials) {
    check(['glass_spire', 'swift_horde', 'iron_horde', 'famine', 'no_mercy', 'blackout'].includes(t), `unknown trial ${String(t)}`)
  }
  check(new Set(state.trials).size === state.trials.length, 'duplicate trials')
  check(Number.isInteger(state.crucible) && state.crucible >= 0, 'crucible must be a non-negative integer')
  check(typeof state.mapSeed === 'string', 'mapSeed must be a string')
  check(BIOME_IDS.includes(state.biome), `unknown biome ${String(state.biome)}`)

  // The analytics tallies reconcile exactly with the kill counter.
  let tally = 0
  for (const [enemy, n] of Object.entries(state.killsByEnemy)) {
    check(Number.isInteger(n) && n >= 0, `killsByEnemy.${enemy} bad count ${n}`)
    tally += n
  }
  check(tally === state.kills, `killsByEnemy sums to ${tally}, kills is ${state.kills}`)
  for (const [tw, dmg] of Object.entries(state.damageByTower)) {
    check(Number.isInteger(dmg) && dmg >= 0, `damageByTower.${tw} bad total ${dmg}`)
  }
  // A wave left behind by an early call has its sample before it is cleared.
  check(
    state.hpByWave.length <= Math.max(0, (state.wavesCalled ? state.wave : state.wavesCleared) - state.startWave),
    `hpByWave has ${state.hpByWave.length} samples for ${state.wavesCleared - state.startWave} cleared waves`,
  )
  for (const hp of state.hpByWave) {
    check(Number.isInteger(hp) && hp >= 0, `hpByWave bad sample ${hp}`)
  }
  check(
    Number.isInteger(state.repairsThisWave) && state.repairsThisWave >= 0 && state.repairsThisWave <= REPAIR_CASTS_PER_WAVE + state.mods.repairCasts,
    `repairsThisWave out of range: ${state.repairsThisWave}`,
  )

  check(new Set(state.relics).size === state.relics.length, 'duplicate relics')
  if (state.relicOffer !== null) {
    // An offer may stay pending into a wave: choose_relic works in any phase.
    check(state.relicOffer.length > 0, 'empty relic offer')
    for (const r of state.relicOffer) check(!state.relics.includes(r), `offered relic ${r} already owned`)
  }

  const streams: [string, Rng][] = [
    ['waves', state.rng.waves],
    ['combat', state.rng.combat],
    ['relics', state.rng.relics],
    ['boons', state.rng.boons],
  ]
  for (const [name, rng] of streams) {
    for (const word of ['a', 'b', 'c', 'd'] as const) {
      const value = rng[word]
      check(
        Number.isInteger(value) && value >= 0 && value <= 0xffffffff,
        `rng.${name}.${word} must be a uint32, got ${value}`,
      )
    }
  }
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`invariant violated: ${message}`)
}

function assertFiniteNumbers(value: unknown, path: string): void {
  if (typeof value === 'number') {
    check(Number.isFinite(value), `${path} must be finite, got ${value}`)
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => assertFiniteNumbers(v, `${path}[${i}]`))
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertFiniteNumbers(v, `${path}.${k}`)
  }
}

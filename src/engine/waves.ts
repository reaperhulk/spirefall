import {
  AFFIX_CHANCE_PCT,
  AFFIX_FIRST_WAVE,
  AFFIX_IDS,
  BOON_IDS,
  type BoonId,
  BOSS_ROSTER,
  BOSS_WAVE_INTERVAL,
  ENEMIES,
  MAX_UNITS_PER_WAVE,
} from '../data/content'
import { nextInt, type Rng } from './rng'
import type { FormationId } from './formations'
import type { AffixId, EnemyType, PendingSpawn } from './types'

const GROUP_GAP_TICKS = 8
const FIRST_SPAWN_DELAY = 15

const SPAWNABLE: EnemyType[] = ['runner', 'swarmling', 'brute', 'flier', 'shieldbearer', 'healer', 'splitter', 'wraith', 'carrier']

// Rules 8 adds two enemies that act on the board rather than soak damage.
// They stand in for Brutes, which they match in weight, instead of joining the
// draw: the waves stay as heavy as the balance envelope measured them.
function recastBrutes(spawns: PendingSpawn[], wave: number): PendingSpawn[] {
  let brutes = 0
  return spawns.map((spawn) => {
    if (spawn.type !== 'brute') return spawn
    const slot = brutes++ % 4
    if (slot === 0 && wave >= ENEMIES.sapper.unlockWave) return { ...spawn, type: 'sapper' }
    if (slot === 1 && wave >= ENEMIES.herald.unlockWave) return { ...spawn, type: 'herald' }
    return spawn
  })
}

// Early waves are capped in unit count so seed variance can't triple the
// pressure on a fresh two-tower defense; the cap fades out by mid-game.
export function bossForWave(wave: number): EnemyType | null {
  if (wave === 24) return 'boss_final'
  if (wave === 6) return 'boss'
  if (wave === 12) return 'boss2'
  if (wave === 18) return 'boss3'
  return wave > 24 && wave % BOSS_WAVE_INTERVAL === 0 ? BOSS_ROSTER[(wave / BOSS_WAVE_INTERVAL - 1) % BOSS_ROSTER.length]! : null
}

export function waveUnitCap(wave: number): number {
  return Math.min(MAX_UNITS_PER_WAVE, 10 + wave * 8)
}

export interface GeneratedWave {
  spawns: PendingSpawn[]
  affix: AffixId | null
  formation?: FormationId
  rng: Rng
}

// Spend the wave's budget on enemy groups, drawn from the waves RNG stream,
// possibly under a seeded affix that reshapes the wave. Spawn times are
// relative to wave start; the caller absolutizes them.
export function generateWave(rng: Rng, wave: number, budget: number, newRoster = true): GeneratedWave {
  let r = rng

  // Affixes appear from AFFIX_FIRST_WAVE on (never on boss waves) and make
  // escalation legible: this wave is fast, or armored, or a horde.
  let affix: AffixId | null = null
  if (wave >= AFFIX_FIRST_WAVE && bossForWave(wave) === null) {
    const roll = nextInt(r, 1, 100)
    r = roll.rng
    if (roll.value <= AFFIX_CHANCE_PCT) {
      const pick = nextInt(r, 0, AFFIX_IDS.length - 1)
      r = pick.rng
      affix = AFFIX_IDS[pick.value]!
    }
  }

  let remaining = affix === 'horde' ? Math.floor((budget * 160) / 100) : budget
  let spawns: PendingSpawn[] = []
  let t = FIRST_SPAWN_DELAY
  let units = 0
  const unitCap = waveUnitCap(wave)

  if (bossForWave(wave) !== null) {
    const boss = bossForWave(wave)!
    spawns.push({ type: boss, tick: t })
    units += 1
    t += 40
    remaining = Math.floor(remaining / 2) // escort gets half the budget
  }

  for (;;) {
    const affordable = SPAWNABLE.filter((type) => {
      const def = ENEMIES[type]
      return def.unlockWave <= wave && def.cost * def.pack <= remaining
    })
    if (affordable.length === 0 || units >= unitCap) break

    // Weighted pick: comp-check enemies (e.g. shieldbearers) keep their
    // frequency no matter how many types have unlocked.
    const totalWeight = affordable.reduce((sum, type) => sum + (ENEMIES[type].weight ?? 1), 0)
    const pick = nextInt(r, 1, totalWeight)
    r = pick.rng
    let roll = pick.value
    let type = affordable[0]!
    for (const candidate of affordable) {
      roll -= ENEMIES[candidate].weight ?? 1
      if (roll <= 0) {
        type = candidate
        break
      }
    }
    const def = ENEMIES[type]
    remaining -= def.cost * def.pack
    for (let i = 0; i < def.pack && units < unitCap; i++) {
      spawns.push({ type, tick: t })
      t += def.spacing
      units += 1
    }
    t += GROUP_GAP_TICKS
  }

  if (newRoster) spawns = recastBrutes(spawns, wave)

  if (affix === 'vanguard') {
    spawns = spawns.map((s) => ({
      type: s.type,
      tick: FIRST_SPAWN_DELAY + Math.floor(((s.tick - FIRST_SPAWN_DELAY) * 60) / 100),
    }))
  }

  return { spawns, affix, rng: r }
}

// Two DISTINCT boons per offer, drawn from the dedicated boons stream —
// structural distinctness the same way cataclysm offers do it.
export function drawBoonOffer(rng: Rng): { offer: BoonId[]; rng: Rng } {
  const first = nextInt(rng, 0, BOON_IDS.length - 1)
  const second = nextInt(first.rng, 0, BOON_IDS.length - 2)
  const secondIdx = second.value >= first.value ? second.value + 1 : second.value
  return { offer: [BOON_IDS[first.value]!, BOON_IDS[secondIdx]!], rng: second.rng }
}

export function scaledHp(type: EnemyType, hpScalePct: number): number {
  return Math.max(1, Math.floor((ENEMIES[type].hp * hpScalePct) / 100))
}

// Per-wave stat adjustments from the active affix.
export function affixHpPct(affix: AffixId | null): number {
  if (affix === 'armored') return 140
  if (affix === 'horde') return 70
  return 100
}

export function affixSpeedPct(affix: AffixId | null): number {
  return affix === 'frenzied' ? 130 : 100
}

export function encounterHp(type: EnemyType, hpScalePct: number, wave: number): number {
  const pct = type.startsWith('boss') ? (wave === 6 ? 45 : wave === 12 ? 65 : wave === 18 ? 80 : 100) : 100
  return scaledHp(type, Math.floor(hpScalePct * pct / 100))
}

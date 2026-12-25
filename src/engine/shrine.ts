import { TOWERS } from '../data/content'
import { rules11 } from './campaign'
import { blockedGrid, cellCenter, distanceField, distSq, pathFrom } from './grid'
import { getRunMap } from './mapgen'
import { deriveStream, nextInt } from './rng'
import type { GameEvent, RunState, ShrineGift, Tower } from './types'

// Shrines: an optional stand on the road. Accepted between waves, one is held
// by killing everything short of its ring while two combat towers are in
// reach. It costs nothing to lose and nothing to ignore.
//
// Before rules 11 there was one a run, after wave 4, and it paid gold. Since
// then another wakes every seven waves, and each names one of three gifts.

export const SHRINE_RING = 1200 // millicells no enemy may enter
export const SHRINE_REACH = 3000 // a combat tower this close stands guard
export const SHRINE_GUARDS = 2
const GUARD_TICKS = 90 // three seconds with the guard posted
const FIRST_WAVE = 4
const EVERY = 7
export const SWORN_DAMAGE_PCT = 20
export const HEARTH_HP = 3

export const shrineGold = (wave: number): number => 100 + wave * 12

export const SHRINE_GIFTS: Record<ShrineGift, { name: string; gift: (wave: number) => string }> = {
  coffer: { name: 'Shrine of the Coffer', gift: (wave) => `${shrineGold(wave)} gold` },
  hearth: { name: 'Shrine of the Hearth', gift: () => `+${HEARTH_HP} Spire HP, now and at most` },
  oath: { name: 'Shrine of the Oath', gift: () => `+${SWORN_DAMAGE_PCT}% damage, for good, to every combat tower in reach` },
}

/** The combat towers close enough to stand guard. */
export function shrineGuards(s: RunState): Tower[] {
  if (!s.shrine) return []
  const at = cellCenter(s.shrine.cell)
  return s.towers.filter((t) => !TOWERS[t.type].support && distSq(cellCenter(t.cell), at) <= SHRINE_REACH * SHRINE_REACH)
}

/** One tick of an accepted defence: the guard's clock, and the ring. */
export function guardShrine(s: RunState, events: GameEvent[]): void {
  if (s.shrine?.status !== 'active') return
  if (shrineGuards(s).length >= SHRINE_GUARDS) s.shrine.guardTicks = (s.shrine.guardTicks ?? 0) + 1
  const at = cellCenter(s.shrine.cell)
  if (s.enemies.some((e) => e.hp > 0 && distSq(e.pos, at) < SHRINE_RING * SHRINE_RING)) {
    s.shrine.status = 'lost'
    events.push({ type: 'shrine_resolved', won: false, gold: 0 })
  }
}

/** A cleared wave settles a defence, and on its beat wakes the next shrine. */
/** Whether clearing this wave brings a shrine to light. */
export const shrineDue = (s: RunState): boolean => (rules11(s) ? s.wave % EVERY === FIRST_WAVE : s.wave === FIRST_WAVE && !s.shrine)

export function settleShrine(s: RunState, events: GameEvent[]): void {
  if (s.shrine?.status === 'active') {
    const won = (s.shrine.guardTicks ?? 0) >= GUARD_TICKS
    const gift = s.shrine.gift ?? 'coffer'
    const gold = won && gift === 'coffer' ? shrineGold(s.wave) : 0
    s.gold += gold
    if (won && gift === 'hearth') {
      s.spireMaxHp += HEARTH_HP
      s.spireHp = Math.min(s.spireMaxHp, s.spireHp + HEARTH_HP)
    }
    if (won && gift === 'oath') for (const tower of shrineGuards(s)) tower.sworn = true
    s.shrine.status = won ? 'won' : 'lost'
    if (won) s.shrinesHeld = (s.shrinesHeld ?? 0) + 1
    events.push({ type: 'shrine_resolved', won, gold })
  }
  if (!shrineDue(s)) return
  const map = getRunMap(s)
  const path = pathFrom(map, distanceField(map, blockedGrid(map, s.towers)), map.spawn)
  s.shrine = {
    cell: path[Math.floor((path.length * 65) / 100)] ?? { cx: 16, cy: map.spire.cy },
    status: 'offered',
    wave: s.wave + 1,
    guardTicks: 0,
  }
  if (!rules11(s)) return
  const gifts = Object.keys(SHRINE_GIFTS) as ShrineGift[]
  s.shrine.gift = gifts[nextInt(deriveStream(`${s.seed}:${s.wave}`, 'shrine'), 0, gifts.length - 1).value]!
  events.push({ type: 'shrine_offered', gift: s.shrine.gift })
}

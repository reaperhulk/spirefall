import { relicSkipGold, RELICS, TOWERS } from '../data/content'
import { COMMAND_CHARGES } from '../data/doctrines'
import { relicPool } from './campaign'
import { blockedGrid, canPlaceTower, cellCenter, distanceField, pathFrom } from './grid'
import { decreed } from './decrees'
import { getRunMap } from './mapgen'
import { deriveStream, nextInt } from './rng'
import type { CellPos, GameEvent, RelicId, RunState, Tower, WareId } from './types'

// Rules 17: after some waves a peddler draws up beside the road with three
// wares, and is gone when the next wave is sent. Everything on the cart lasts
// the run and nothing on it is cheap: it is gold that is not in towers.

export interface WareDef {
  name: string
  effect: string
  pricePct: number // of what passing on a relic would pay at this depth
}

export const WARE_HP = 4
export const WARE_CRIT_PCT = 4
export const WARE_COOLDOWN_PCT = 10
export const WARE_GOLD_PCT = 8

export const WARES: Record<WareId, WareDef> = {
  relic: { name: 'Something Wrapped in Cloth', effect: '', pricePct: 230 },
  blessed_oil: { name: 'Blessed Oil', effect: 'The tower that has dealt the most damage deals +20% more, for good.', pricePct: 130 },
  mortar: { name: 'Quicklime and Mortar', effect: `The Spire gains ${WARE_HP} HP, now and at most.`, pricePct: 170 },
  hourglass: { name: 'Cracked Hourglass', effect: `Abilities recharge in ${WARE_COOLDOWN_PCT}% less time.`, pricePct: 120 },
  loaded_dice: { name: 'Loaded Dice', effect: `Towers gain +${WARE_CRIT_PCT}% critical hit chance.`, pricePct: 170 },
  weighted_scales: { name: 'Weighted Scales', effect: `Kills, waves and mints pay ${WARE_GOLD_PCT}% more gold.`, pricePct: 150 },
  signal_horn: { name: 'Signal Horn', effect: 'You can hold one more command charge.', pricePct: 130 },
}
const PLAIN_WARES = (Object.keys(WARES) as WareId[]).filter((id) => id !== 'relic')

const FIRST_WAVE = 8
const EVERY = 5
const CROWDED_WAVE = 18 // a guardian, an assault and a shrine already

export const rules17 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 17
export const peddlerDue = (s: RunState): boolean =>
  rules17(s) && decreed(s, 'market_day') ? s.wave >= 3 : rules17(s) && s.wave >= FIRST_WAVE && s.wave !== CROWDED_WAVE && (s.wave - FIRST_WAVE) % EVERY === 0

/** The tower the oil goes on: the hardest worker not already sworn. */
export function oilTarget(s: RunState): Tower | null {
  let best: Tower | null = null
  for (const t of s.towers) if (!TOWERS[t.type].support && !t.sworn && (!best || t.damageDealt > best.damageDealt)) best = t
  return best
}

/** Off the road but beside it, as near the Spire as there is room. */
function pitch(s: RunState): CellPos {
  const map = getRunMap(s)
  const path = pathFrom(map, distanceField(map, blockedGrid(map, s.towers)), map.spawn)
  const onPath = new Set(path.map((c) => c.cy * map.width + c.cx))
  for (let i = path.length - 3; i >= 0; i--) {
    const { cx, cy } = path[i]!
    for (const [dx, dy] of [[0, -1], [-1, 0], [0, 1], [1, 0]] as const) {
      const cell = { cx: cx + dx, cy: cy + dy }
      if (!onPath.has(cell.cy * map.width + cell.cx) && canPlaceTower(s, map, cell).ok) return cell
    }
  }
  return path[0] ?? map.spawn
}

/** Called on a cleared wave, after anything else that offers a relic. */
export function peddlerArrives(s: RunState, events: GameEvent[]): void {
  if (!peddlerDue(s)) return
  let rng = deriveStream(`${s.seed}:${s.wave}`, 'peddler')
  const draw = <T>(from: T[]): T => {
    const roll = nextInt(rng, 0, from.length - 1)
    rng = roll.rng
    return from.splice(roll.value, 1)[0]!
  }
  const price = (id: WareId): number => Math.floor((relicSkipGold(s.wave) * WARES[id].pricePct) / (decreed(s, 'market_day') ? 150 : 100))
  const relics = relicPool(s).filter((r) => !s.relicOffer?.includes(r) && RELICS[r].rarity !== 'legendary')
  const left = PLAIN_WARES.filter((id) => id !== 'blessed_oil' || oilTarget(s))
  const wares: { ware: WareId; price: number; relic?: RelicId }[] = []
  if (relics.length > 0) wares.push({ ware: 'relic', price: price('relic'), relic: draw(relics) })
  while (wares.length < 3) {
    const ware = draw(left)
    wares.push({ ware, price: price(ware) })
  }
  s.peddler = { cell: pitch(s), wares }
  events.push({ type: 'peddler_arrived', at: cellCenter(s.peddler.cell) })
}

/** Everything but the relic, which the caller gives the way any relic is given. */
export function applyWare(s: RunState, id: WareId): void {
  switch (id) {
    case 'blessed_oil': {
      const tower = oilTarget(s)
      if (tower) tower.sworn = true
      return
    }
    case 'mortar':
      s.spireMaxHp += WARE_HP
      s.spireHp += WARE_HP
      return
    case 'hourglass':
      s.mods.abilityCdPct += WARE_COOLDOWN_PCT
      return
    case 'loaded_dice':
      s.mods.critChancePct += WARE_CRIT_PCT
      return
    case 'weighted_scales':
      s.mods.goldPct += WARE_GOLD_PCT
      return
    case 'signal_horn':
      s.mods.bonusCharges = (s.mods.bonusCharges ?? 0) + 1
      s.commandCharges = (s.commandCharges ?? COMMAND_CHARGES) + 1
      return
    case 'relic':
  }
}

import { enhanceCost, relicSkipGold, repairCostPerHp, TOWERS, towerTier } from '../data/content'
import { specializationCost } from '../engine/campaign'
import { clearCost } from '../engine/clearing'
import { moveCost } from '../engine/step'
import type { Command, RunState } from '../engine/types'

// What an action would have cost, so a refusal can say how much is missing.
function priceOf(s: RunState, c: Command): number | null {
  switch (c.type) {
    case 'place_tower':
      return Object.hasOwn(TOWERS, c.tower) ? towerTier(c.tower, 1).cost : null
    case 'upgrade_tower': {
      const tower = s.towers.find((t) => t.id === c.id)
      if (!tower) return null
      return tower.tier < 3 ? towerTier(tower.type, (tower.tier + 1) as 2 | 3).cost : enhanceCost(tower.type, tower.enhance)
    }
    case 'specialize_tower': {
      const tower = s.towers.find((t) => t.id === c.id)
      return tower ? specializationCost(s, tower, c.spec) : null
    }
    case 'move_tower': {
      const tower = s.towers.find((t) => t.id === c.id)
      return tower ? moveCost(s, tower) : null
    }
    case 'clear_rock':
      return clearCost(s)
    case 'repair_spire':
      return repairCostPerHp(s.wave)
    case 'buy_ware':
      return s.peddler?.wares[c.index]?.price ?? null
    case 'reroll_relic':
      return c.focus ? Math.ceil((relicSkipGold(s.wave) * 3) / 2) : relicSkipGold(s.wave)
    default:
      return null
  }
}

// The engine's reasons are terse and meant for logs; these are for players.
const PLAIN: Record<string, string> = {
  'blocked by rock': 'Rock — put the tower down, then pick the rock to clear it',
  'the bridge will not bear a tower': 'Bridge — it will not bear a tower',
  'too soft to build on': 'Marsh — too soft to build on',
  'cannot build on gate or Spire': 'The gate and the Spire must stay clear',
  'cell occupied by tower': 'A tower already stands here',
  'cell occupied by enemy': 'An enemy is standing here',
  'would block the path': 'That would seal the path — leave the horde a way through',
  'would trap an enemy': 'That would trap an enemy — leave it a way out',
  'tower not unlocked': 'Unlock this tower in the Spire Tree',
  'a rampart needs open ground': 'A Rampart needs open ground: the road, or clear grass',
  'would block the second gate': 'That would wall in the second gate',
  'no ground for a second gate': 'There is no open ground left for a second gate',
  'the vow allows no more towers': 'The Chosen Few — no more combat towers may stand',
  'towers move between waves': 'A tower can only be moved between waves',
  'ability on cooldown': 'Still recharging',
  'can only cast during a wave': 'Spells need a live wave',
  'command charges recharging': 'No command charges — one recovers every few seconds',
  'overcharge recharging': 'This tower is still recharging',
  'already overcharged': 'Already overcharged',
  'the blade is not ready': 'The blade is still recovering',
  'not wounded enough': 'Not wounded enough to execute',
  'spire is at full health': 'The Spire is at full health',
  'repair crews exhausted until the wave clears': 'Repair crews are spent until the wave clears',
  'No Mercy — the Spire cannot be repaired': 'No Mercy — the Spire cannot be repaired',
}

// The sentence to show when the engine refuses a player's command, or null
// for refusals that need no explanation (double-taps, stale targets).
export function explainRejection(s: RunState, command: Command, reason: string): string | null {
  if (reason === 'not enough gold') {
    const price = priceOf(s, command)
    return price !== null && price > s.gold ? `Not enough gold — ⛀${price - s.gold} short` : 'Not enough gold'
  }
  return PLAIN[reason] ?? null
}

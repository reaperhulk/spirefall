import { AA_TOWER_LIST, CARAPACE_BREAK_DAMAGE, ENEMIES, TOWERS, towerTier } from '../data/content'
import { damageBreakdown } from '../engine/combat'
import type { EnemyType, RunState } from '../engine/types'

// Does the defense on the board answer what an enemy brings? Judged from the
// same tables and damage math the engine uses, so a green line is a promise.
export interface Threat {
  trait: string
  answer: string
  met: boolean
}

export function threatsOf(state: RunState, type: EnemyType): Threat[] {
  const def = ENEMIES[type]
  const fighters = state.towers.filter((t) => !TOWERS[t.type].support)
  // A tower only answers a flier's other tricks if it can reach it at all.
  const able = def.flying ? fighters.filter((t) => TOWERS[t.type].hitsAir) : fighters
  const threats: Threat[] = []
  if (def.flying) {
    threats.push({
      trait: 'Flies over the maze',
      met: able.length > 0,
      answer: able.length > 0 ? `${able.length} tower${able.length === 1 ? '' : 's'} can hit air` : `needs ${AA_TOWER_LIST}`,
    })
  }
  if (def.shield > 0) {
    const heavy = able.filter((t) => t.type === 'sniper' || t.type === 'cannon' || t.spec === 'longbow' || t.spec === 'skewer').length
    threats.push({ trait: 'Shield blocks light hits', met: heavy > 0, answer: heavy > 0 ? `${heavy} heavy or piercing` : def.flying ? 'needs Sniper or Longbow' : 'needs Cannon or Sniper' })
  }
  if (def.mech?.kind === 'carapace') {
    const breakers = able.filter((t) => damageBreakdown(state, t).effective >= CARAPACE_BREAK_DAMAGE).length
    threats.push({ trait: 'Raises a carapace', met: breakers > 0, answer: breakers > 0 ? `${breakers} can crack it` : `needs a ${CARAPACE_BREAK_DAMAGE}-damage hit` })
  }
  if (def.mech?.kind === 'gale' || def.rally) {
    const frost = fighters.filter((t) => t.type === 'frost').length
    threats.push({ trait: 'Hastens the horde', met: frost > 0, answer: frost > 0 ? `${frost} Frost to calm it` : 'needs Frost' })
  }
  if (def.jam) {
    const reach = fighters.filter((t) => towerTier(t.type, t.tier).range > def.jam!.radius).length
    threats.push({ trait: 'Jams the nearest tower', met: reach >= 2, answer: reach >= 2 ? `${reach} outrange it` : 'needs two towers that outrange it' })
  }
  return threats
}

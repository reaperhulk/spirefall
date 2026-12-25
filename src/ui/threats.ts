import { AA_TOWER_LIST, CARAPACE_BREAK_DAMAGE, ENEMIES, TOWERS, towerTier } from '../data/content'
import { damageBreakdown, effectiveTowerCooldown, towerRangeOnBoard } from '../engine/combat'
import { cellCenter, distSq } from '../engine/grid'
import { getRunMap } from '../engine/mapgen'
import { SHELL_PLATES } from '../engine/natives'
import type { EnemyType, RunState, Tower } from '../engine/types'

// Does the defense on the board answer what an enemy brings? Judged from the
// same tables and damage math the engine uses, so a green line is a promise.
export interface Threat {
  trait: string
  answer: string
  met: boolean
}

function nativeThreat(state: RunState, type: EnemyType, fighters: Tower[]): Threat | null {
  const frost = fighters.filter((t) => t.type === 'frost').length
  if (type === 'thornhog') return { trait: 'Rolls when half dead', met: frost > 0, answer: frost > 0 ? `${frost} Frost to stop it` : 'needs Frost' }
  if (type === 'cliff_ram') return { trait: 'Charges down straights', met: frost > 0, answer: frost > 0 ? `${frost} Frost to check it` : 'needs Frost, or more corners' }
  if (type === 'rimestrider') {
    const guns = fighters.length - frost
    return { trait: 'Cannot be slowed', met: guns >= 4, answer: guns >= 4 ? `${guns} guns besides Frost` : 'needs more guns than Frost' }
  }
  if (type === 'shellback') {
    const quick = fighters.filter((t) => effectiveTowerCooldown(state, t.type, t.tier, t.spec) <= 25).length
    return { trait: `Shell stops ${SHELL_PLATES} hits`, met: quick >= 2, answer: quick >= 2 ? `${quick} quick guns to strip it` : 'needs quick guns: Arrow or Tesla' }
  }
  const map = getRunMap(state)
  const covers = (t: Tower, cell: number): boolean =>
    distSq(cellCenter(t.cell), cellCenter({ cx: cell % map.width, cy: Math.floor(cell / map.width) })) <= towerRangeOnBoard(state, map, t) ** 2
  if (type === 'riftshade') {
    const bridges = (map.bridge ?? []).flatMap((b, i) => (b ? [i] : []))
    const n = fighters.filter((t) => bridges.some((cell) => covers(t, cell))).length
    return { trait: 'Veiled until it crosses', met: n >= 2, answer: n >= 2 ? `${n} cover a bridge` : 'needs guns on a bridge' }
  }
  if (type === 'wight') {
    const n = fighters.filter((t) => map.cairns?.some((cell) => covers(t, cell))).length
    return { trait: 'Gets up once, except by a cairn', met: n >= 2, answer: n >= 2 ? `${n} reach a cairn` : 'needs guns beside a cairn' }
  }
  if (type === 'slagback') {
    const clear = fighters.filter((t) => !map.vents.some((cell) => covers(t, cell))).length
    return { trait: 'Fissures mend it', met: clear >= 2, answer: clear >= 2 ? `${clear} fire on open ground` : 'needs guns away from fissures' }
  }
  return null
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
  const native = nativeThreat(state, type, fighters)
  if (native) threats.push(native)
  return threats
}

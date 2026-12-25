import { ENEMIES } from '../data/content'
import type { EnemyType } from '../engine/types'

// What to do about the creature that did the most harm.
const ADVICE: Partial<Record<EnemyType, string>> = {
  runner: 'Early speed beats thin cover. Put an Arrow and a Cannon where the road bends, and Frost behind them.',
  swarmling: 'Crowds want splash. Cannons where they bunch clear them faster than single shots.',
  brute: 'Armor shrugs off small hits. Cannons and Snipers get through it.',
  healer: 'Target healers before they restore the front line.',
  sapper: 'Overcharge a jammed tower to free it, and reach Sappers with towers that outrange their throw.',
  herald: 'Fell the Hornbearer first: its followers slow to a crawl when it drops. Frost silences the horn.',
  splitter: 'Break Amalgams early, so their shards still have a road to walk under your guns.',
  splitling: 'Shards come from Amalgams. Break those early, and keep splash near the Spire for what is left.',
  wraith: 'Wraiths slip out of reach in turns. Spread towers along the road so something is ready when they return.',
  carrier: 'A Broodmother keeps hatching while it lives. Snipers and the beam end it sooner.',
  thornhog: 'Thornhogs roll once half dead. Have Frost cover the spot where your guns wound them.',
  rimestrider: 'No cold slows a Rimestrider. Trade some Frost for guns, or give it a longer road.',
  slagback: 'Fissures mend Slagbacks. Build your heaviest fire on ground the fissures do not reach.',
  cliff_ram: 'Rams gather speed on straight road. Add corners to the maze, and Frost on what straights remain.',
  riftshade: 'Riftshades keep their veil until a bridge. Hold your best guns for the crossings and the far side.',
  wight: 'A Barrow Wight gets up once. Wound it on the way and finish it beside a cairn, where it stays down.',
  shellback: 'A Shellback sheds six hits of any size. Quick towers strip it; let the big guns fire second.',
  boss_final: 'Save command charges for the Sovereign’s exposed core; Frost and splash contain its escort.',
}

// Towers that answer it best but have to be unlocked first.
const BETTER: Partial<Record<EnemyType, ['tesla' | 'lance', string]>> = {
  swarmling: ['tesla', 'Tesla chains through a whole pack'],
  brute: ['lance', 'Lances were made for armor'],
  carrier: ['lance', 'Lances build up on a single big target'],
  flier: ['tesla', 'Tesla reaches the air as well'],
}

export function adviceFor(type: EnemyType, owns: (tower: 'tesla' | 'lance') => boolean): string {
  const better = BETTER[type]
  const more = better ? ` ${better[1]}${owns(better[0]) ? '.' : '; unlock it in the Spire Tree.'}` : ''
  return baseAdvice(type) + more
}

function baseAdvice(type: EnemyType): string {
  const def = ENEMIES[type]
  return ADVICE[type]
    ?? (type.startsWith('boss') ? 'Hold the guardian in overlapping Frost and heavy-fire lanes; use its scouting report to prepare for the signature attack.'
      : def.flying ? 'Extend Arrow and Sniper coverage along the direct air route.'
      : def.shield > 0 ? 'Bring heavier hits or shield-piercing Snipers; rapid chip damage is blocked.'
      : 'Cover the late route and overlap Frost with damage towers; check the next-wave report before sending.')
}

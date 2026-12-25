import { RAM_START_PCT, RAM_STRIDE_PCT, RAM_STRIDES, SHELL_PLATES } from '../engine/natives'
import type { EnemyType } from '../engine/types'

// What each battlefield's own creature does, and what answers it.
export const NATIVE_TRICKS: Partial<Record<EnemyType, string>> = {
  thornhog: 'At half health it curls up and rolls 75% faster. Any slow stops the roll',
  rimestrider: 'Neither frost nor the pools can slow it. Only damage will do',
  slagback: 'Fissures mend it when they erupt. Break it on open ground',
  cliff_ram: `Gathers speed with every cell it runs straight, up to ${RAM_START_PCT + RAM_STRIDES * RAM_STRIDE_PCT}% of its pace, and loses it at a corner. Give it corners`,
  riftshade: 'Its veil halves all damage until it sets foot on a bridge. Aim your guns at the crossings and beyond',
  wight: 'Falls, then gets up once at half health. Fell it beside a cairn and it stays down',
  shellback: `Its shell stops the first ${SHELL_PLATES} hits, whatever their size. Many light hits strip it; one great shot is wasted`,
}

/** The same in a breath, for the banner when the first of a run walks in. */
export const NATIVE_TELLS: Partial<Record<EnemyType, string>> = {
  thornhog: 'It rolls once half dead: slow it',
  rimestrider: 'No cold will slow it',
  slagback: 'The fissures mend it',
  cliff_ram: 'It charges down straight road',
  riftshade: 'Veiled until it sets foot on a bridge',
  wight: 'It gets up once, except beside a cairn',
  shellback: 'Its shell stops the first six hits',
}

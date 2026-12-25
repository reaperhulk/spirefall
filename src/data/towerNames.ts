import { mintStars, veterancyStars } from './content'
import { deriveStream } from '../engine/rng'
import type { Tower, TowerType } from '../engine/types'

// A tower that reaches its third veterancy star has earned a name. The name is
// a pure function of the run's seed and the tower, so a replay, a reload and
// the results screen all call it the same thing. It changes nothing else.

const STYLES = ['Old', 'Grim', 'Patient', 'Merry', 'Black', 'Gilded', 'Quiet', 'Last']
const NAMES: Partial<Record<TowerType, string[]>> = {
  arrow: ['Hornet', 'Nettle', 'Sparrow', 'Thistle', 'Needle', 'Magpie', 'Bramble', 'Whisper'],
  cannon: ['Thunder', 'Bellow', 'Hammer', 'Bertha', 'Boulder', 'Rumble', 'Anvil', 'Doorknock'],
  frost: ['Winter', 'Icicle', 'Hush', 'Rime', 'Snowdrift', 'Shiver', 'Glass', 'Solstice'],
  tesla: ['Spark', 'Tangle', 'Crackle', 'Fork', 'Static', 'Halo', 'Fidget', 'Flicker'],
  sniper: ['Heron', 'Verdict', 'Wink', 'Ledger', 'Distance', 'Farewell', 'Answer', 'Owl'],
  lance: ['Candle', 'Noon', 'Ember', 'Stare', 'Lantern', 'Comet', 'Furnace', 'Dawn'],
  spikes: ['Bedfellow', 'Hedgehog', 'Teeth', 'Welcome', 'Doormat', 'Briar', 'Cobble', 'Toll'],
  mint: ['Penny', 'Purse', 'Miser', 'Harvest', 'Dowry', 'Ducat', 'Tithe', 'Jingle'],
}

export function towerName(seed: string, tower: Pick<Tower, 'id' | 'type' | 'kills' | 'earned'>): string | null {
  const names = NAMES[tower.type]
  if (!names || (tower.type === 'mint' ? mintStars(tower.earned ?? 0) : veterancyStars(tower.kills)) < 3) return null
  // 64 names a kind. An odd stride visits every one before repeating, so two
  // neighbours never share.
  const pick = (deriveStream(seed, `name-${tower.type}`).a + tower.id * 11) & 63
  return `${STYLES[pick >> 3]!} ${names[pick & 7]!}`
}

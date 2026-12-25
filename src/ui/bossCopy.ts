import type { EnemyType } from '../engine/types'

// One line under a boss's name as it steps through the gate: what it does,
// phrased as what to do about it.
export const BOSS_TELLS: Partial<Record<EnemyType, string>> = {
  boss: 'Heavy hits crack its carapace',
  boss2: 'It breeds shards, and splits when it falls',
  boss3: 'Airborne, and it hastens the horde — frost breaks the gale',
  boss4: 'It fades out of reach — save your burst for when it returns',
  boss5: 'It mends everything near it — focus it down',
  boss6: 'Airborne, and it brings a flight of imps',
  boss_final: 'Strike hardest while its core lies open',
}

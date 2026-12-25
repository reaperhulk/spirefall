import { TOWER_SPECS, type TowerSpecDef, type TowerSpecId } from '../data/content'
import type { MetaState, RunState, TowerType } from './types'

// Rules 18: a third path for every fighting tower, opened for good once an
// account has cleared enough waves with that kind of tower standing. A run carries the list it
// started with, so what is on offer never changes under a replay.

/** Waves cleared with one standing. */
export const MASTERY_WAVES = 60
export const MASTERY_TOWERS: readonly TowerType[] = ['arrow', 'cannon', 'frost', 'tesla', 'sniper', 'spikes', 'lance']

export const rules18 = (s: RunState): boolean => (s.rulesVersion ?? 4) >= 18

export const mastered = (meta: MetaState): TowerType[] => MASTERY_TOWERS.filter((t) => (meta.towerWaves?.[t] ?? 0) >= MASTERY_WAVES)

/** Is this path open to towers in this run? The first two always are. */
export function pathOpen(s: RunState, type: TowerType, spec: TowerSpecId): boolean {
  const def = TOWER_SPECS[type]?.find((sp) => sp.id === spec)
  return def !== undefined && (!def.mastery || (rules18(s) && (s.masteries ?? []).includes(type)))
}

export const openPaths = (s: RunState, type: TowerType): TowerSpecDef[] => (TOWER_SPECS[type] ?? []).filter((sp) => pathOpen(s, type, sp.id))

/** A cleared wave counts for every kind of fighting tower that saw it out. */
export function countWave(s: RunState): void {
  if (!rules18(s)) return
  const seen = (s.wavesByTower ??= {})
  for (const t of MASTERY_TOWERS) if (s.towers.some((tower) => tower.type === t)) seen[t] = (seen[t] ?? 0) + 1
}

/** The lifetime tally after a run. */
export function countTowerWaves(meta: MetaState, run: RunState): Partial<Record<TowerType, number>> {
  const total = { ...meta.towerWaves }
  for (const t of MASTERY_TOWERS) if (run.wavesByTower?.[t]) total[t] = (total[t] ?? 0) + run.wavesByTower[t]
  return total
}

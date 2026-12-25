import { TOWERS, towerTier } from '../data/content'
import type { CellPos, RunState, TowerType } from '../engine/types'

// The layout a battlefield was last held with, kept for the next try at the
// same one: a rematch, a last stand, the day's siege. Browser-side only.

export interface PlannedTower { type: TowerType; cell: CellPos }
interface Blueprint { seed: string; biome: string; towers: PlannedTower[] }

const KEY = 'spirefall-blueprints'
const KEEP = 8

function load(): Blueprint[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return (raw as Partial<Blueprint>[]).filter((b): b is Blueprint =>
      typeof b?.seed === 'string' && typeof b.biome === 'string' && Array.isArray(b.towers) &&
      b.towers.every((t) => Object.hasOwn(TOWERS, t?.type) && Number.isInteger(t.cell?.cx) && Number.isInteger(t.cell?.cy)))
  } catch {
    return []
  }
}

function store(all: Blueprint[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all.slice(0, KEEP)))
  } catch {
    // a full or blocked store only costs the convenience
  }
}

const isFor = (b: Blueprint, s: RunState): boolean => b.seed === s.seed && b.biome === s.biome

/** Called as a run ends. */
export function keepBlueprint(s: RunState): void {
  const towers = s.towers
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((t) => ({ type: t.type, cell: { ...t.cell } }))
  const others = load().filter((b) => !isFor(b, s))
  store(towers.length > 0 ? [{ seed: s.seed, biome: s.biome, towers }, ...others] : others)
}

export const blueprintFor = (s: RunState): PlannedTower[] => load().find((b) => isFor(b, s))?.towers ?? []

export function forgetBlueprint(s: RunState): void {
  store(load().filter((b) => !isFor(b, s)))
}

/** What is still to be built, in the order it was built. */
export function stillPlanned(plan: readonly PlannedTower[], s: RunState): PlannedTower[] {
  if (plan.length === 0) return []
  return plan.filter((p) => s.availableTowers.includes(p.type) && !s.towers.some((t) => t.cell.cx === p.cell.cx && t.cell.cy === p.cell.cy))
}

/** As much of it as the gold allows, without skipping ahead. */
export function affordablePlan(left: readonly PlannedTower[], gold: number): PlannedTower[] {
  const out: PlannedTower[] = []
  for (const p of left) {
    gold -= towerTier(p.type, 1).cost
    if (gold < 0) break
    out.push(p)
  }
  return out
}

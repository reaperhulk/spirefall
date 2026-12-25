import { CONTRACTS, type ContractDef } from '../data/contracts'
import { deriveStream, nextInt } from './rng'
import type { Contract, MetaState, RunState } from './types'

// The contract board. Pure over the account: the draw is seeded by the
// account's own record, so a reload can never reroll it.

export const CONTRACT_SLOTS = 3
/** Contracts kept, over the account's life, that earn the Battle Standard. */
export const STANDARD_CONTRACTS = 8

export function contractDef(id: string): ContractDef | undefined {
  return CONTRACTS.find((c) => c.id === id)
}

// Sparks for one contract: grows with how deep the account can go, so the
// board stays worth reading without ever out-earning the run itself.
function pay(meta: MetaState, def: ContractDef): number {
  return Math.floor(((10 + 2 * Math.min(24, meta.bestWave)) * def.payPct) / 100)
}

function fill(meta: MetaState, standing: Contract[], barred: readonly string[], salt: string): Contract[] {
  const board = [...standing]
  let rng = deriveStream(`${meta.runs}:${meta.totalSparks}:${salt}`, 'contracts')
  while (board.length < CONTRACT_SLOTS) {
    const taken = [...barred, ...board.map((c) => c.id)]
    const pool = CONTRACTS.filter((c) => !taken.includes(c.id) && c.available(meta))
    if (pool.length === 0) break
    const roll = nextInt(rng, 0, pool.length - 1)
    rng = roll.rng
    const def = pool[roll.value]!
    board.push({ id: def.id, target: def.target(meta), sparks: pay(meta, def) })
  }
  return board
}

/** The board this account is playing for. Empty until its first run is over. */
export function standingContracts(meta: MetaState): Contract[] {
  if (meta.runs === 0) return []
  return meta.contracts ?? fill(meta, [], [], 'first')
}

export function contractProgress(contract: Contract, run: RunState): { now: number; met: boolean } {
  const now = Math.max(0, contractDef(contract.id)?.progress(run) ?? 0)
  return { now: Math.min(now, contract.target), met: now >= contract.target }
}

// Dailies play a boosted preset account, so they cannot pay contracts.
export function fulfilledContracts(meta: MetaState, run: RunState): Contract[] {
  if (run.stand || run.seed.startsWith('daily-')) return []
  return standingContracts(meta).filter((c) => contractProgress(c, run).met)
}

/** After a settled run: fulfilled contracts leave, new ones take their place. */
export function refreshContracts(settled: MetaState, before: Contract[], fulfilled: Contract[]): MetaState {
  const done = fulfilled.map((c) => c.id)
  const kept = before.filter((c) => !done.includes(c.id))
  return { ...settled, contractsKept: (settled.contractsKept ?? 0) + done.length, contracts: fill(settled, kept, done, 'settle'), contractSwapped: false }
}

/** Trade one standing contract for another. Once per run. */
export function swapContract(meta: MetaState, id: string): { meta: MetaState; ok: boolean } {
  const board = standingContracts(meta)
  if (meta.contractSwapped || !board.some((c) => c.id === id)) return { meta, ok: false }
  const kept = board.filter((c) => c.id !== id)
  const drawn = fill(meta, kept, [id], `swap:${id}`).slice(kept.length)
  if (drawn.length === 0) return { meta, ok: false }
  return { meta: { ...meta, contracts: board.flatMap((c) => (c.id === id ? drawn : [c])), contractSwapped: true }, ok: true }
}

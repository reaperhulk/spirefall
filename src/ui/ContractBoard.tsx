import { contractDef, contractProgress, standingContracts } from '../engine/contracts'
import type { MetaState, RunState } from '../engine/types'

// The three standing contracts. With a run, each shows how far this run has
// carried it; with onSwap, one may be traded before the next run begins.
export function ContractBoard({ meta, run, onSwap }: { meta: MetaState; run?: RunState; onSwap?: (id: string) => void }) {
  const board = standingContracts(meta)
  if (board.length === 0 || run?.seed.startsWith('daily-')) return null
  return (
    <section className="contracts" aria-label="Contracts" data-testid="contracts">
      <h3>
        Contracts <small>{run ? 'paid when the run ends' : 'meet one in a run to be paid'}</small>
      </h3>
      <ul>
        {board.map((contract) => {
          const def = contractDef(contract.id)
          if (!def) return null
          const progress = run ? contractProgress(contract, run) : null
          return (
            <li key={contract.id} className={progress?.met ? 'met' : ''} data-testid={`contract-${contract.id}`}>
              <b>{def.name}</b>
              <em>✦{contract.sparks}</em>
              <span className="contract-goal">{def.goal(contract.target)}</span>
              {progress && (
                <span className="contract-bar" role="img" aria-label={progress.met ? 'Met' : `${progress.now} of ${contract.target}`}>
                  <i style={{ width: `${(progress.now * 100) / contract.target}%` }} />
                  <small>{progress.met ? '✓ met' : `${progress.now}/${contract.target}`}</small>
                </span>
              )}
              {onSwap && (
                <button className="ghost-btn" data-testid={`swap-${contract.id}`} disabled={meta.contractSwapped} title={meta.contractSwapped ? 'One swap between runs' : 'Trade this contract for another'} onClick={() => onSwap(contract.id)}>
                  {meta.contractSwapped ? 'Swap used' : '↻ Swap'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

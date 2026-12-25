import type { RunState } from '../engine/types'

// Under the board between waves: how the last one went, and any choice that is
// waiting. The choices live in Plan; this is where a player finds out.
export function BoardStrip({ state, vow, watching, planned, canBuildPlan, onBuildPlan, onDropPlan, onPlan, onPeddler, onReview }: {
  planned: number // towers of the last layout here that are still to be built
  canBuildPlan: boolean
  onBuildPlan: () => void
  onDropPlan: () => void
  state: RunState
  vow: boolean
  watching: boolean
  onPlan: () => void
  onPeddler: () => void
  onReview: () => void
}) {
  if (state.phase !== 'build') return null
  const doctrine = !watching && !state.doctrine && state.wave >= 2
  const assault = !watching && state.assaultOffer === true
  const stats = state.waveStats
  const wares = state.peddler?.wares.filter((w) => !w.sold).length ?? 0
  if (!vow && !doctrine && !assault && !stats && !wares && !planned) return null
  return (
    <div className="board-strip">
      {planned > 0 && (
        <span className="plan-offer">
          <button className="wave-summary" data-testid="build-plan" disabled={!canBuildPlan} onClick={onBuildPlan}>
            Rebuild last layout<span className="strip-extra">: {planned} tower{planned === 1 ? '' : 's'} left, as gold allows</span> →
          </button>
          <button className="wave-summary" data-testid="drop-plan" aria-label="Forget the last layout" onClick={onDropPlan}>✕</button>
        </span>
      )}
      {stats && (
        <button className="wave-summary" data-testid="wave-debrief" onClick={onReview}>
          Wave {state.wave}: {stats.damageTaken ? `${stats.damageTaken} HP lost` : 'Spire held'}
          <span className="strip-extra"> · {stats.bankedGold} bounty banked · Review</span> →
        </button>
      )}
      {wares > 0 && !watching && (
        <button className="wave-summary peddler-here" data-testid="peddler-here" onClick={onPeddler}>
          A peddler<span className="strip-extra"> waits by the road</span> →
        </button>
      )}
      {assault && (
        <button className="wave-summary assault-offer" data-testid="assault-offer" onClick={onPlan}>
          Raise the stakes<span className="strip-extra"> for three waves, for a reward</span> →
        </button>
      )}
      {!assault && doctrine && (
        <button className="wave-summary doctrine-offer" data-testid="doctrine-offer" onClick={onPlan}>
          Choose a doctrine<span className="strip-extra"> to shape this run</span> →
        </button>
      )}
      {vow && (
        <button className="wave-summary vow-offer" data-testid="vow-offer" onClick={onPlan}>
          Take a vow for this run? A lasting gain, at a price →
        </button>
      )}
    </div>
  )
}

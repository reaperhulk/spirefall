import { useEffect, useRef } from 'react'
import { SHRINE_GIFTS, shrineGuards } from '../engine/shrine'
import { ASSAULTS, assaultOptions, type AssaultId } from '../engine/campaign'
import { getRunMap } from '../engine/mapgen'
import type { DoctrineId } from '../data/doctrines'
import { VOWS, vowOf, vowOpen, vowOptions } from '../engine/vows'
import type { MetaState, RunState, VowId } from '../engine/types'
import { ContractBoard } from './ContractBoard'
import { BuildDoctrine } from './BuildDoctrine'
import { RELICS } from '../data/content'
import { ChoiceSigil } from './ChoiceSigil'
import { BondsHeld } from './RelicBond'
import { RelicSigil } from './RelicSigil'

export function RunPlanning({state, meta, watching, atShrine, onChoose, onShrine, onAssault, onVow, onClose}: {
  state: RunState
  meta: MetaState
  watching: boolean
  atShrine: boolean // opened from the field: bring its terms into view
  onChoose: (doctrine: DoctrineId) => void
  onShrine: () => void
  onAssault: (id: AssaultId) => void
  onVow: (id: VowId) => void
  onClose: () => void
}) {
  const vow = vowOf(state)
  const shrine = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!atShrine) return
    // After the dialog takes focus, which scrolls to its first control.
    const timer = setTimeout(() => shrine.current?.scrollIntoView({ block: 'center' }), 0)
    return () => clearTimeout(timer)
  }, [atShrine])
  return <div className="modal-backdrop" onClick={onClose}>
    <div className="modal planning-modal" role="dialog" aria-modal="true" aria-label="Build and objectives" onClick={event => event.stopPropagation()}>
      <h2>Build & objectives</h2>
      <p><strong>{getRunMap(state).situation ?? 'Battlefield'}</strong> · {getRunMap(state).tactic}</p>
      {vowOpen(state) && meta.runs > 0 && !watching && <section className="doctrine-panel" aria-label="Take a vow">
        <h3>Take a vow</h3><p>One trade that lasts the whole run, made before the first wave. You may also take none.</p>
        <div className="doctrine-choices assault-choices">{vowOptions(state).map((id) =>
          <button key={id} className="ghost-btn" data-testid={`vow-${id}`} onClick={() => onVow(id)}><b><ChoiceSigil kind="vow" id={id} />{VOWS[id].name}</b><span>{VOWS[id].gain}</span><small className="price">The price: {VOWS[id].price}</small></button>)}</div>
      </section>}
      {vow && <p data-testid="vow-held"><strong>Your vow: {vow.name}.</strong> {vow.gain} {vow.price}</p>}
      {state.assaultOffer && !watching && <section className="doctrine-panel" aria-label="Choose the next assault">
        <h3>Choose the next assault</h3><p>Raise the stakes for three waves, or close this panel and send the standard waves.</p>
        <div className="doctrine-choices assault-choices">{assaultOptions(state).map((id) => ({ id, a: ASSAULTS[id] })).map(({ id, a }) =>
          <button key={id} className="ghost-btn" data-testid={`assault-${id}`} onClick={() => onAssault(id)}><b><ChoiceSigil kind="assault" id={id} />{a.name}</b><span>{a.danger}</span><small>Outlast it: {a.reward}</small></button>)}</div>
      </section>}
      {state.assault && <p><strong>{ASSAULTS[state.assault.id].name}</strong> through wave {state.assault.untilWave}. {ASSAULTS[state.assault.id].danger} Reward: {ASSAULTS[state.assault.id].reward}</p>}
      {(state.rulesVersion ?? 4) >= 5 && state.wave >= 2 && !state.commissionUsed && <p className="doctrine-panel">Opening commission available: specialize one tier-2 combat tower for 20 gold. Select a tower to choose its path.</p>}
      {!watching && <BuildDoctrine state={state} choose={onChoose} />}
      {!state.doctrine && (state.wave < 2 || state.phase !== 'build') && <p>Choose a permanent doctrine between waves after clearing wave 2.</p>}
      {state.shrine && <section className="doctrine-panel" aria-label="Relic shrine" ref={shrine}>
        <h3>{SHRINE_GIFTS[state.shrine.gift ?? 'coffer'].name}</h3>
        <p>Hold it for one wave: no enemy inside its ring, and two combat towers within three cells for at least three seconds. {shrineGuards(state).length} in reach now.</p>
        <p>It grants <b>{SHRINE_GIFTS[state.shrine.gift ?? 'coffer'].gift(state.shrine.status === 'offered' ? state.wave + 1 : state.shrine.wave)}</b>. Losing it costs nothing.</p>
        {state.shrine.status === 'offered' && !watching && state.phase === 'build' ? <button className="primary-btn" data-testid="accept-shrine" onClick={onShrine}>Accept shrine defense</button> : <b>{state.shrine.status === 'offered' ? (state.phase === 'build' ? 'Shrine available' : 'Accept it between waves') : state.shrine.status === 'active' ? 'Defending this wave' : state.shrine.status === 'won' ? 'Shrine secured' : 'Shrine lost'}</b>}
      </section>}
      {state.relics.length > 0 && <section className="doctrine-panel" aria-label="Relics held" data-testid="held-relics">
        <h3>Relics held</h3>
        <ul className="held-relics">{state.relics.map((id) => <li key={id}><RelicSigil id={id} /><span><b>{RELICS[id].name}</b><br />{RELICS[id].description}</span></li>)}</ul>
        <BondsHeld state={state} />
      </section>}
      {!watching && <ContractBoard meta={meta} run={state} />}
      <button className="ghost-btn" onClick={onClose}>Close</button>
    </div>
  </div>
}

import { RELICS } from '../data/content'
import { BOND_DAMAGE_PCT, BOND_IDS, BONDS, bondsCompletedBy, bondsHeld, partnerIn, rules16 } from '../engine/bonds'
import type { BondId, RelicId, RunState } from '../engine/types'
import { RelicSigil } from './RelicSigil'

/** On a relic card: the bonds it would complete, and the ones it would start. */
export function BondLines({ id, state }: { id: RelicId; state: RunState }) {
  if (!rules16(state)) return null
  const completes = bondsCompletedBy(state, id)
  const half = BOND_IDS.filter((bond) => BONDS[bond].relics.includes(id) && !completes.includes(bond))
  return (
    <>
      {completes.map((bond) => (
        <span key={bond} className="bond-line completes" data-testid={`completes-${bond}`}>
          <b>Completes {BONDS[bond].name}</b> {BONDS[bond].effect} Every tower +{BOND_DAMAGE_PCT}% damage.
        </span>
      ))}
      {half.map((bond) => (
        <span key={bond} className="bond-line">With {RELICS[partnerIn(bond, id)].name}: {BONDS[bond].effect}</span>
      ))}
    </>
  )
}

/** Two sigils tied together, with what the pair does. */
export function BondEntry({ bond, held }: { bond: BondId; held: readonly RelicId[] }) {
  const { name, relics, effect } = BONDS[bond]
  const formed = relics.every((r) => held.includes(r))
  return (
    <li className={`bond${formed ? ' formed' : ''}`} data-testid={`bond-${bond}`}>
      <span className="bond-pair">{relics.map((r) => <span key={r} className={held.includes(r) ? 'held' : ''}><RelicSigil id={r} /></span>)}</span>
      <span>
        <b>{name}{formed ? ' ✦' : ''}</b>
        <br />
        {effect}
        <br />
        <small>{relics.map((r) => RELICS[r].name).join(' + ')}</small>
      </span>
    </li>
  )
}

export function BondsHeld({ state }: { state: RunState }) {
  const bonds = bondsHeld(state)
  if (bonds.length === 0) return null
  return <ul className="bonds" data-testid="held-bonds">{bonds.map((bond) => <BondEntry key={bond} bond={bond} held={state.relics} />)}</ul>
}

import { RELICS, TOWERS } from '../data/content'
import { towerName } from '../data/towerNames'
import { oilTarget, WARES } from '../engine/peddler'
import type { RunState, WareId } from '../engine/types'
import { BondLines } from './RelicBond'
import { RelicSigil } from './RelicSigil'
import { rewardFit } from './rewardFit'

const WARE_MARKS: Record<Exclude<WareId, 'relic'>, string> = {
  blessed_oil: 'M9 9h6l3 5v6a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-6z M10 9V4h4v5 M9 4h6 M12 13v4 M10 15h4',
  mortar: 'M3 20h18v-5H3z M12 20v-5 M6 15v-4h12v4 M9 11V6l3-3 3 3v5',
  hourglass: 'M6 3h12 M6 21h12 M7 3c0 6 10 6 10 18 M17 3c0 6-10 6-10 18 M10 18h4',
  loaded_dice: 'M4 10l8-4 8 4v8l-8 4-8-4z M4 10l8 4 8-4 M12 14v8 M12 10h.01 M8 16h.01 M16 15h.01 M16 18h.01',
  weighted_scales: 'M12 3v17 M7 21h10 M4 7l16-2 M4 7l-3 7h6z M20 5l-3 7h6z',
  signal_horn: 'M3 13c8 0 11-2 17-8v13c-5-4-9-5-13-4 M8 14l2 6h3l-2-6 M3 10v6',
}

/** The cart's goods, opened from the field or the strip under the board. */
export function Peddler({ state, watching, onBuy, onClose }: { state: RunState; watching: boolean; onBuy: (index: number) => void; onClose: () => void }) {
  const wares = state.peddler?.wares ?? []
  const oiled = oilTarget(state)
  return (
    <div className="modal-backdrop" data-testid="peddler-modal" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="The peddler’s cart" onClick={(event) => event.stopPropagation()}>
        <h2>The peddler’s cart</h2>
        <p className="run-flavor">“All of it honestly come by.” Everything here lasts the run. The cart leaves when you send the next wave.</p>
        <p className="peddler-purse" data-testid="peddler-gold">You have ⛀ {state.gold}</p>
        <div className="relic-cards">
          {wares.map(({ ware, price, relic, sold }, i) => (
            <button key={i} className={`relic-card ware rarity-${relic ? RELICS[relic].rarity : 'common'}`} disabled={sold || watching || state.gold < price} onClick={() => onBuy(i)} data-testid={`ware-${i}`}>
              {relic ? <RelicSigil id={relic} /> : ware !== 'relic' && (
                <svg className="relic-sigil ware-sigil" viewBox="0 0 48 48" aria-hidden="true">
                  <path className="medal" d="M10 14h28l4 26H6z M17 14c0-12 14-12 14 0" />
                  <path className="engraving" d={WARE_MARKS[ware]} transform="translate(13.5 16.5) scale(0.88)" />
                </svg>
              )}
              <strong>{relic ? RELICS[relic].name : WARES[ware].name}</strong>
              {relic && <em className="relic-rarity">{RELICS[relic].rarity} relic</em>}
              <span>{relic ? RELICS[relic].description : WARES[ware].effect}</span>
              {relic && !sold && <BondLines id={relic} state={state} />}
              {relic && <span className="reward-fit">{rewardFit(relic, state)}</span>}
              {ware === 'blessed_oil' && !sold && oiled && <span className="reward-fit">Now: {towerName(state.seed, oiled) ?? `your ${TOWERS[oiled.type].name}`}</span>}
              <span className="ware-price">{sold ? 'Sold' : <>⛀ {price}{state.gold < price && <small> · {price - state.gold} short</small>}</>}</span>
            </button>
          ))}
        </div>
        <div className="relic-actions"><button className="ghost-btn" data-testid="peddler-close" onClick={onClose}>Back to the field</button></div>
      </div>
    </div>
  )
}

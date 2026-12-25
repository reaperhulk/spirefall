import { BIOME_IDS, BIOMES, biomeUnlocked } from '../data/biomes'
import type { MetaState } from '../engine/types'
import { FieldPortrait } from './FieldPortrait'

// Where the next run is fought: a picture of each battlefield, how far you
// have held it, and for a closed one, what opens it.
export function BattlefieldPicker({ meta, value, onPick }: { meta: MetaState; value: string; onPick: (v: string) => void }) {
  const chosen = BIOME_IDS.find((b) => b === value && biomeUnlocked(meta, b)) ?? null
  return (
    <fieldset className="field-picks" data-testid="map-select">
      <legend>Battlefield</legend>
      <div className="field-grid">
        <button type="button" className={`field-pick random${chosen ? '' : ' on'}`} data-testid="map-random" aria-pressed={!chosen} onClick={() => onPick('random')}>
          <span className="field-die" aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <b>Surprise me</b>
          <small>Any open battlefield</small>
        </button>
        {BIOME_IDS.map((b) => {
          const open = biomeUnlocked(meta, b)
          const best = meta.bestWaveByMap[b] ?? 0
          return (
            <button key={b} type="button" className={`field-pick${chosen === b ? ' on' : ''}`} data-testid={`map-${b}`} aria-pressed={chosen === b} disabled={!open} title={BIOMES[b].description} onClick={() => onPick(b)}>
              <FieldPortrait biome={b} />
              <b>{BIOMES[b].name}</b>
              <small>{open ? (best > 0 ? `Best: wave ${best}` : 'Not yet fought') : `Locked. ${BIOMES[b].unlockHint}`}</small>
            </button>
          )
        })}
      </div>
      <p>{chosen ? BIOMES[chosen].description : 'The battlefield sets the rules of the ground. Every run draws a fresh layout inside them.'}</p>
    </fieldset>
  )
}

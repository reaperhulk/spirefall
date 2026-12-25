import { useEffect, useMemo, useRef, useState } from 'react'
import { ABILITIES, RELICS, TOWERS } from '../data/content'
import { getRunMap } from '../engine/mapgen'
import { createMeta, createRun } from '../engine/meta'
import { STANDS, STAND_IDS, STAR_CLEAN, STAR_HELD, STAR_SPARE, STAR_SPARKS, STARS, standOpen, standSeed, starCount, starsHeld, type StandPay } from '../engine/stands'
import type { MetaState, StandId } from '../engine/types'
import { runPortrait } from './render'
import { TowerPortrait } from './TowerPortrait'

const goals = (id: StandId): [number, string][] => [
  [STAR_HELD, STANDS[id].waves.length === 1 ? 'Hold the Spire' : `Hold the Spire through all ${STANDS[id].waves.length} waves`],
  [STAR_CLEAN, 'Let nothing reach it'],
  [STAR_SPARE, `End with ${STANDS[id].most} towers or fewer`],
]

export function StandStars({ stars, fresh = 0 }: { stars: number; fresh?: number }) {
  return (
    <span className="stand-stars" role="img" aria-label={`${starCount(stars)} of 3 stars`}>
      {STARS.map((bit) => <i key={bit} className={stars & bit ? (fresh & bit ? 'lit fresh' : 'lit') : ''} aria-hidden="true">★</i>)}
    </span>
  )
}

export function StandGoals({ id, stars, fresh = 0 }: { id: StandId; stars: number; fresh?: number }) {
  return (
    <ul className="stand-goals">
      {goals(id).map(([bit, text]) => (
        <li key={bit} className={stars & bit ? 'met' : ''}>
          <i aria-hidden="true">★</i> {text}{fresh & bit ? <b> +✦{STAR_SPARKS}</b> : null}
          <span className="sr-only">{stars & bit ? ' (earned)' : ' (not yet)'}</span>
        </li>
      ))}
    </ul>
  )
}

/** The first stand not yet held, or the first with a star to find. */
const nextUp = (meta: MetaState): StandId =>
  STAND_IDS.find((id) => !meta.stands?.[id] && standOpen(meta, id)) ?? STAND_IDS.find((id) => starCount(meta.stands?.[id] ?? 0) < 3 && standOpen(meta, id)) ?? STAND_IDS[0]!

// Battles set by hand, with a picture of the ground each is fought on.
export function StandsPanel({ meta, waits, start, onStart, onClose }: {
  meta: MetaState
  waits: boolean // a run will be set aside
  start?: StandId | undefined // the one to open on
  onStart: (id: StandId) => void
  onClose: () => void
}) {
  const [id, setId] = useState<StandId>(() => start ?? nextUp(meta))
  const def = STANDS[id]
  const open = standOpen(meta, id)
  const run = useMemo(() => createRun(createMeta(), standSeed(id)), [id])
  const ground = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    canvas.current?.getContext('2d')!.drawImage(runPortrait(run, 768, 448, 1), 0, 0)
  }, [run])
  const total = starsHeld(meta)
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal daily stands" role="dialog" aria-modal="true" aria-label="Last stands" data-testid="stands-panel" onClick={(e) => e.stopPropagation()}>
        <h2>Last stands</h2>
        <p className="daily-date">Short battles with fixed gold, towers and enemies. {total} of {STAND_IDS.length * 3} stars found.</p>
        <div className="stand-list" role="group" aria-label="Stands">
          {STAND_IDS.map((each) => (
            <button key={each} className={`stand-pick${standOpen(meta, each) ? '' : ' shut'}`} aria-pressed={each === id} data-testid={`stand-${each}`} onClick={() => { setId(each); ground.current?.scrollIntoView({ block: 'nearest' }) }}>
              {STANDS[each].name}{standOpen(meta, each) ? <StandStars stars={meta.stands?.[each] ?? 0} /> : <small>{STANDS[each].needs} stars to open</small>}
            </button>
          ))}
        </div>
        <figure ref={ground}>
          <canvas ref={canvas} width={768} height={448} role="img" aria-label={`The ground of ${def.name}`} />
          <figcaption><b>{def.name}</b><span>{getRunMap(run).situation}</span></figcaption>
        </figure>
        <p>{def.brief}</p>
        <p className="stand-kit">
          <b>{def.gold} gold</b><b>{def.spireHp} health</b>
          <span role="img" aria-label={`Towers: ${def.towers.map((t) => TOWERS[t].name).join(', ')}`}>{def.towers.map((t) => <TowerPortrait key={t} type={t} />)}</span>
          {[...(def.relics ?? []).map((r) => RELICS[r].name), ...(def.abilities ?? []).map((a) => ABILITIES[a].name)].map((name) => <em key={name}>{name}</em>)}
        </p>
        <StandGoals id={id} stars={meta.stands?.[id] ?? 0} />
        <div className="daily-actions">
          <button className="primary-btn" data-testid="stand-begin" disabled={!open} onClick={() => onStart(id)}>{open ? 'Take the stand' : `Opens at ${def.needs} stars`}</button>
          <button className="ghost-btn" onClick={onClose}>Close</button>
        </div>
        {waits && <p className="daily-ends">Your run will wait exactly as it is until you come back.</p>}
      </section>
    </div>
  )
}

export interface StandOutcome extends StandPay { id: StandId; waves: number }

export function StandResult({ meta, result, waits, onAgain, onMore, onLeave }: {
  meta: MetaState
  result: StandOutcome
  waits: boolean
  onAgain: () => void
  onMore: (id: StandId) => void
  onLeave: () => void
}) {
  const def = STANDS[result.id]
  const held = result.stars > 0
  const after = STAND_IDS[STAND_IDS.indexOf(result.id) + 1]
  const next = after && standOpen(meta, after) ? after : undefined
  return (
    <div className="modal-backdrop" data-testid="stand-result">
      <section className={`modal daily stands${held ? ' victory' : ''}`} role="dialog" aria-modal="true" aria-label={held ? 'Stand held' : 'Stand lost'}>
        <h2>{held ? `${def.name}: held` : `${def.name}: lost`}</h2>
        <div className="stand-verdict"><StandStars stars={result.stars} fresh={result.fresh} /></div>
        {held
          ? <StandGoals id={result.id} stars={result.stars} fresh={result.fresh} />
          : <p>The Spire fell in wave {result.waves + 1} of {def.waves.length}. {def.hint}</p>}
        {result.sparks > 0 && <p className="stand-pay" data-testid="stand-pay">✦ {result.sparks} Sparks for new stars{result.earned.length > 0 && `, with ${result.earned.join(' and ')}`}.</p>}
        <div className="daily-actions">
          <button className={result.stars === 7 ? 'ghost-btn' : 'primary-btn'} data-testid="stand-again" onClick={onAgain}>Try again</button>
          <button className={result.stars === 7 ? 'primary-btn' : 'ghost-btn'} data-testid="stand-more" onClick={() => onMore(held && next ? next : result.id)}>{held && next ? 'Next stand' : 'All stands'}</button>
          <button className="ghost-btn" data-testid="stand-leave" onClick={onLeave}>{waits ? 'Return to your run' : 'Begin a run'}</button>
        </div>
      </section>
    </div>
  )
}

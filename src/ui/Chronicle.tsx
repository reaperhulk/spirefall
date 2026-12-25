import { useEffect, useRef, useState } from 'react'
import { ACHIEVEMENTS } from '../data/achievements'
import { BIOME_IDS, BIOMES, biomeUnlocked } from '../data/biomes'
import { TOWERS, VICTORY_WAVE } from '../data/content'
import type { MetaState } from '../engine/types'
import { BANNERS, bannerOf, bannerOpen, drawPennant, type Banner } from './banners'
import { settings, updateSettings } from './settings'
import { FieldPortrait } from './FieldPortrait'
import { TowerPortrait } from './TowerPortrait'

const RUNS_SHOWN = 20

type PastRun = MetaState['history'][number]
const tellRun = (r: PastRun): string =>
  `${r.outcome === 'victory' ? 'Won' : 'Fell'}, wave ${r.wavesCleared}${r.biome ? `, ${BIOMES[r.biome].name}` : ''}${(r.crucible ?? 0) > 0 ? `, Crucible ${r.crucible}` : ''}. ${r.kills.toLocaleString()} kills, ✦${r.sparks}`

// How far along a goal is, where the account already records it.
function progressOf(id: string, meta: MetaState): { now: number; of: number } | null {
  const wave = /^wave_(\d+)$/.exec(id)
  if (wave) return { now: Math.min(meta.bestWave, Number(wave[1])), of: Number(wave[1]) }
  if (id === 'worldwalker') return { now: BIOME_IDS.filter((b) => (meta.bestWaveByMap[b] ?? 0) >= VICTORY_WAVE).length, of: BIOME_IDS.length }
  return null
}

function Fields({ meta }: { meta: MetaState }) {
  return (
    <ul className="chronicle-fields" data-testid="map-records">
      {BIOME_IDS.map((b) => {
        const best = meta.bestWaveByMap[b] ?? 0
        const open = biomeUnlocked(meta, b)
        const held = best >= VICTORY_WAVE
        return (
          <li key={b} className={held ? 'held' : open ? '' : 'shut'}>
            <FieldPortrait biome={b} />
            <b>{BIOMES[b].name}</b>
            <span className="chronicle-depth" aria-hidden="true"><i style={{ width: `${Math.min(100, (best / VICTORY_WAVE) * 100)}%` }} /></span>
            <small>{held ? `Held. Best: wave ${best}` : best > 0 ? `Best: wave ${best} of ${VICTORY_WAVE}` : open ? 'Not yet fought' : `Locked. ${BIOMES[b].unlockHint}`}</small>
          </li>
        )
      })}
    </ul>
  )
}

function Runs({ history }: { history: PastRun[] }) {
  const runs = history.slice(0, RUNS_SHOWN).reverse() // stored newest first
  const tallest = Math.max(VICTORY_WAVE, ...runs.map((r) => r.wavesCleared))
  return (
    <>
      <h3>{runs.length === 1 ? 'Your last run' : `Your last ${runs.length} runs`}</h3>
      <ol className="chronicle-runs" data-testid="history-spark">
        {runs.map((r, i) => (
          <li key={i} title={tellRun(r)} aria-label={tellRun(r)}>
            <span><i className={r.outcome === 'victory' ? 'won' : undefined} style={{ height: `${Math.max(4, (r.wavesCleared / tallest) * 100)}%` }} /></span>
            <small>{r.wavesCleared}</small>
          </li>
        ))}
      </ol>
      <p className="chronicle-key">Waves cleared, oldest to newest. Gold is a victory.</p>
    </>
  )
}

function Swatch({ banner }: { banner: Banner }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current!.getContext('2d')!
    g.setTransform(2, 0, 0, 2, 0, 0)
    g.clearRect(0, 0, 80, 48)
    g.fillStyle = '#d0b66e'
    g.fillRect(6, 3, 3, 44)
    drawPennant(g, banner, 9, 6, 62, 34, 2)
  }, [banner])
  return <canvas ref={ref} width={160} height={96} aria-hidden="true" />
}

function Banners({ meta }: { meta: MetaState }) {
  const [worn, setWorn] = useState(bannerOf(settings.banner).id)
  return (
    <>
      <h3>The Spire’s banner</h3>
      <div className="banner-grid" data-testid="banners">
        {BANNERS.map((b) => {
          const open = bannerOpen(b, meta.achievements)
          return (
            <button key={b.id} className={`banner-pick${worn === b.id ? ' on' : ''}`} data-testid={`banner-${b.id}`} aria-pressed={worn === b.id} disabled={!open}
              onClick={() => { updateSettings({ banner: b.id }); setWorn(b.id) }}>
              <Swatch banner={b} />
              <b>{b.name}</b>
              <small>{open ? (worn === b.id ? 'Flying' : 'Raise it') : ACHIEVEMENTS.find((a) => a.id === b.earnedBy)?.description}</small>
            </button>
          )
        })}
      </div>
    </>
  )
}

function Achievements({ meta }: { meta: MetaState }) {
  const earned = (id: string) => meta.achievements.includes(id)
  const ordered = [...ACHIEVEMENTS].sort((a, b) => Number(earned(a.id)) - Number(earned(b.id)))
  return (
    <>
      <h3>Achievements · {ACHIEVEMENTS.filter((a) => earned(a.id)).length} of {ACHIEVEMENTS.length}</h3>
      <ul className="achievement-list" data-testid="achievements">
        {ordered.map((a) => {
          const progress = earned(a.id) ? null : progressOf(a.id, meta)
          return (
            <li key={a.id} className={earned(a.id) ? 'earned' : ''}>
              <strong>{a.name}</strong>
              <span className="achievement-bounty">{earned(a.id) ? '✓ earned' : a.sparks > 0 ? `✦${a.sparks}` : ''}</span>
              <span className="achievement-how">{a.description}</span>
              {progress !== null && (
                <span className="achievement-progress">
                  <i style={{ width: `${(progress.now / progress.of) * 100}%` }} />
                  <b>{progress.now}/{progress.of}</b>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

// Everything the account remembers across runs, on one page.
export function Chronicle({ meta, onClose }: { meta: MetaState; onClose: () => void }) {
  const marks: [string, number][] = [
    ['Runs', meta.runs],
    ['Victories', meta.victories],
    ['Deepest wave', meta.bestWave],
    ['Foes felled', meta.lifetimeKills],
    ['Sparks earned', meta.totalSparks],
    ['Contracts kept', meta.contractsKept ?? 0],
    ['Ascensions', meta.ascensions],
  ]
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal chronicle" role="dialog" aria-modal="true" aria-label="Chronicle" data-testid="chronicle" onClick={(e) => e.stopPropagation()}>
        <div className="chronicle-head">
          <h2>Chronicle</h2>
          <button className="ghost-btn" data-testid="chronicle-close" onClick={onClose}>Close</button>
        </div>
        <dl className="chronicle-marks" data-testid="records">
          {marks.map(([name, n]) => <div key={name}><dt>{name}</dt><dd>{n.toLocaleString()}</dd></div>)}
        </dl>
        {meta.finestTower && (
          <p className="finest-tower" data-testid="finest-tower">
            <TowerPortrait type={meta.finestTower.type} tier={3} />
            <span><b>{meta.finestTower.name}</b> · {TOWERS[meta.finestTower.type].name}, {BIOMES[meta.finestTower.biome].name}</span>
            <em>{meta.finestTower.kills.toLocaleString()} kills, the most of any tower</em>
          </p>
        )}
        <Fields meta={meta} />
        {meta.history.length > 0 && <Runs history={meta.history} />}
        <Banners meta={meta} />
        <Achievements meta={meta} />
      </section>
    </div>
  )
}

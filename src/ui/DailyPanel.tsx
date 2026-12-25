import { useEffect, useMemo, useRef, useState } from 'react'
import { BIOMES } from '../data/biomes'
import { RELICS } from '../data/content'
import { DECREES } from '../engine/decrees'
import { getRunMap } from '../engine/mapgen'
import { createMeta, createRun } from '../engine/meta'
import { lastDays, liveStreak, loadDailyLog, shareText, today, untilNext } from './daily'
import { dailySeed, loadDailyRaw } from './prefs'
import { runPortrait } from './render'

const WAVES = 24
const weekday = (date: string, form: 'narrow' | 'long') => new Date(`${date}T00:00:00Z`).toLocaleDateString('en', { weekday: form, timeZone: 'UTC' })
const longDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

// One field a day, the same for everyone: what it is, and how you have done.
export function DailyPanel({ waits, playing, onStart, onClose }: {
  waits: boolean // starting sets a run in progress aside
  playing: boolean // that run is today's
  onStart: () => void
  onClose: () => void
}) {
  const [note, setNote] = useState('')
  const day = today()
  const run = useMemo(() => createRun(createMeta(), dailySeed()), [])
  const map = getRunMap(run)
  const [log] = useState(loadDailyLog)
  const [left] = useState(() => untilNext(Date.now()))
  const streak = liveStreak(loadDailyRaw(), day)
  const mine = log[day]
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const picture = runPortrait(run, 768, 448, 1)
    canvas.current?.getContext('2d')!.drawImage(picture, 0, 0)
  }, [run])

  const share = () => {
    const clipboard = navigator.clipboard as Clipboard | undefined
    const failed = () => setNote('This browser would not copy it.')
    if (!clipboard || !mine) { failed(); return }
    void clipboard.writeText(shareText(day, mine, streak, `${window.location.origin}${window.location.pathname}?daily=1`)).then(() => setNote('Copied. It carries a link to the same field.'), failed)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal daily" role="dialog" aria-modal="true" aria-label="Daily siege" data-testid="daily-panel" onClick={(e) => e.stopPropagation()}>
        <h2>Daily siege</h2>
        <p className="daily-date">{longDate(day)}. The next one comes in {left}.</p>
        <figure>
          <canvas ref={canvas} width={768} height={448} role="img" aria-label={`Today's battlefield: ${BIOMES[run.biome].name}`} />
          <figcaption><b>{BIOMES[run.biome].name}</b>{map.situation && <span>{map.situation}</span>}</figcaption>
        </figure>
        {run.decree && <p className="daily-decree" data-testid="daily-decree"><b>{DECREES[run.decree].name}</b>{DECREES[run.decree].rule}{run.relics.length > 0 && ` Today: ${run.relics.map((r) => RELICS[r].name).join(', ')}.`}</p>}
        <p>{BIOMES[run.biome].description} Everyone fights the same waves on the same ground with the same upgrades, so your own Spire Tree gives no edge here.</p>
        <dl className="daily-marks">
          <div><dt>Today</dt><dd data-testid="daily-today">{mine ? (mine.won ? 'Won' : `Wave ${mine.waves}`) : 'Not yet'}</dd></div>
          <div><dt>Streak</dt><dd data-testid="daily-streak">{streak === 0 ? 'None' : `${streak} day${streak > 1 ? 's' : ''}`}</dd></div>
          <div><dt>Fortnight best</dt><dd>{Object.keys(log).length ? `Wave ${Math.max(...Object.values(log).map((e) => e.waves))}` : 'None'}</dd></div>
        </dl>
        <ol className="daily-days" aria-label="The last fourteen days">
          {lastDays(log, day).map(({ date, entry }) => (
            <li key={date} className={date === day ? 'today' : undefined} aria-label={`${weekday(date, 'long')} ${date}: ${entry ? (entry.won ? 'won' : `wave ${entry.waves}`) : 'not played'}`}>
              <span>{entry && <i className={entry.won ? 'won' : undefined} style={{ height: `${Math.max(6, Math.min(100, (entry.waves * 100) / WAVES))}%` }} />}</span>
              <small>{weekday(date, 'narrow')}</small>
            </li>
          ))}
        </ol>
        {streak > 0 && !mine && <p className="daily-keep">Finish today&rsquo;s to keep your streak.</p>}
        {(playing || waits) && <p className="daily-ends">{playing ? 'You are playing it now. Starting over ends this attempt.' : 'Your run will wait exactly as it is until you come back.'}</p>}
        <div className="daily-actions">
          <button className="primary-btn" data-testid="daily-start" onClick={onStart}>{mine || playing ? 'Try again' : 'Start the siege'}</button>
          {mine && <button className="ghost-btn" data-testid="daily-share" onClick={share}>Copy result</button>}
          <button className="ghost-btn" onClick={onClose}>Close</button>
        </div>
        <p className="daily-note" role="status">{note}</p>
      </section>
    </div>
  )
}

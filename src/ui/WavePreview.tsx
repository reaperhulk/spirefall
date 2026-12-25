import { highTide, TIDE_WAVES } from '../data/biomes'
import { EnemyPortrait } from './EnemyPortrait'
import { AA_TOWER_LIST, AFFIXES, CARAPACE_BREAK_DAMAGE, ENEMIES, TRIALS } from '../data/content'
import { NATIVE_TRICKS } from './nativeTricks'
import { CHAMPION_TRAITS } from '../engine/champions'
import { FORMATIONS } from '../engine/formations'
import type { previewNextWave } from '../engine/step'
import type { EnemyType, RunState } from '../engine/types'

// The scouting report strip. Extracted from App.tsx once the mechanic-mark
// sweep (air/armor/phase/heal/split/brood/mech) grew it into a subsystem.
// Every enemy mechanic MUST have a visible tell here — that's the contract
// the marks e2e enforces.
export function WavePreview({
  state,
  preview,
  blackout,
  unmet,
  onFocusEnemy,
}: {
  state: RunState
  preview: ReturnType<typeof previewNextWave>
  blackout: boolean
  unmet: (type: EnemyType) => boolean
  onFocusEnemy: (type: EnemyType) => void
}) {
  // Late waves field more kinds than the strip has room to name; the portraits
  // carry it, and each still names itself to touch and screen readers.
  const crowded = preview !== null && Object.keys(preview.counts).length > 5
  const left = state.enemies.length + state.pendingSpawns.length
  const felled = state.waveStats?.kills ?? 0
  return (
    <div className={`wave-preview${crowded ? ' crowded' : ''}`} data-testid="wave-preview">
      {/* Ashen Road's IOU, and it goes FIRST. The node pays back the relic
          offers its skipped waves swallowed, one per build phase, but nothing
          said so — an offer arriving off-cadence reads as a bug rather than a
          debt being settled. This strip is fixed-height with overflow scroll,
          so a chip here can never move the playfield; appended at the END,
          though, it sat past the right edge behind a scroll on every viewport
          (in the DOM, `toBeVisible` green, and unread by the player). The
          count is in the TEXT, not a tooltip — touch has no hover. */}
      {(state.relicDebt ?? 0) > 0 && (
        <span
          className="preview-debt"
          data-testid="relic-debt"
          title="Ashen Road: the waves you skipped owed you relic picks. One arrives each build phase until the debt is paid."
        >
          ⚜ {state.relicDebt} relic pick{state.relicDebt === 1 ? '' : 's'} owed
        </span>
      )}
      {state.biome === 'shore' && <TideMark wave={state.wave + (state.phase === 'build' ? 1 : 0)} />}
      {preview ? (
        <>
          <span className="preview-label">Next wave:</span>
          <span className="preview-threat" title="Total effective enemy HP this wave will field">
            ≈{preview.totalHp.toLocaleString()} HP
          </span>
          {preview.elites > 0 && (
            <span className="preview-elites" title="Elite units — snipers deal bonus damage to these">
              ⚔ {preview.elites} elite{preview.elites > 1 ? 's' : ''}
            </span>
          )}
          {preview.formation && (
            <span className="formation-badge" data-testid="preview-formation" title={`${FORMATIONS[preview.formation].tell}.`}>
              {FORMATIONS[preview.formation].name}
            </span>
          )}
          {preview.champion && (
            <button
              className="preview-unit champion"
              data-testid="preview-champion"
              title={`${ENEMIES[preview.champion.enemy].name} champion. ${CHAMPION_TRAITS[preview.champion.trait].tell} Felling it readies every ability and command charge.`}
              onClick={() => onFocusEnemy(preview.champion!.enemy)}
            >
              ♛ {preview.champion.name}
            </button>
          )}
          {(Object.entries(preview.counts) as [keyof typeof ENEMIES, number][])
            .sort(([ta, a], [tb, b]) =>
              ta.startsWith('boss') ? -1 : tb.startsWith('boss') ? 1 : b - a || ta.localeCompare(tb),
            )
            .map(([type, n]) => (
              <button
                key={type}
                className={`preview-unit${type.startsWith('boss') ? ' boss' : ''}`}
                data-testid={`preview-unit-${type}`}
                aria-label={`${n} ${ENEMIES[type].name}`}
                title={`${ENEMIES[type].name} — tap for the Codex entry`}
                onClick={() => onFocusEnemy(type as EnemyType)}
              >
                <EnemyPortrait type={type} />
                <span>
                  {n}×<span className="unit-name"> {ENEMIES[type].name}</span>
                </span>
                {unmet(type) && <span className="new-mark">New</span>}
                {ENEMIES[type].flying && (
                  <span className="air-mark" title={`Flying — only ${AA_TOWER_LIST} can hit it`}>
                    ✈
                  </span>
                )}
                {(ENEMIES[type].armor ?? 0) > 0 && (
                  <span
                    className="armor-mark"
                    title="Armored — every hit loses flat damage. Rapid fire suffers; heavy shells barely notice."
                  >
                    ▣
                  </span>
                )}
                {ENEMIES[type].phasing && (
                  <span
                    className="phase-mark"
                    data-testid={`phase-mark-${type}`}
                    title={`Phasing — flickers untargetable for ${Math.round(ENEMIES[type].phasing.hiddenTicks / 30)}s stretches. Sustained fire beats burst; nothing hits what isn't there.`}
                  >
                    ◌
                  </span>
                )}
                {ENEMIES[type].heal && (
                  <span
                    className="brood-mark"
                    data-testid={`heal-mark-${type}`}
                    title={`Healer — mends nearby wounded allies every ${Math.round(ENEMIES[type].heal.everyTicks / 30)}s. Focus it down or your damage leaks away.`}
                  >
                    ✚
                  </span>
                )}
                {type === 'goldback' && (
                  <span className="mech-mark" title="Treasure. Harmless, quick, and worth a purse if it falls before it gets away.">
                    ⛀
                  </span>
                )}
                {NATIVE_TRICKS[type] && (
                  <span className="mech-mark" data-testid={`native-mark-${type}`} title={`Native to this battlefield. ${NATIVE_TRICKS[type]}.`}>
                    ⌂
                  </span>
                )}
                {ENEMIES[type].jam && (
                  <span className="mech-mark" data-testid={`jam-mark-${type}`} title="Jams the nearest tower. Overcharge the tower to free it.">
                    ⚡
                  </span>
                )}
                {ENEMIES[type].rally && (
                  <span className="mech-mark" data-testid={`rally-mark-${type}`} title="Hurries ground allies near it. Slows cancel the horn, and its followers rout when it falls.">
                    ⚑
                  </span>
                )}
                {ENEMIES[type].splitInto && (
                  <span
                    className="brood-mark"
                    data-testid={`split-mark-${type}`}
                    title={`Splits on death into ${ENEMIES[type].splitInto.count} ${ENEMIES[ENEMIES[type].splitInto.type].name}s — the kill is not the end of it.`}
                  >
                    ✂
                  </span>
                )}
                {ENEMIES[type].brood && (
                  <span
                    className="brood-mark"
                    data-testid={`brood-mark-${type}`}
                    title={`Spawner — births ${ENEMIES[type].brood.count} ${ENEMIES[ENEMIES[type].brood.type].name}s every ${Math.round(ENEMIES[type].brood.everyTicks / 30)}s while alive. Kill it first or drown in its children.`}
                  >
                    🐣
                  </span>
                )}
                {ENEMIES[type].mech && (
                  <span
                    className="mech-mark"
                    data-testid={`mech-mark-${type}`}
                    title={
                      ENEMIES[type].mech.kind === 'carapace'
                        ? `Carapace — periodically shells up: every hit is capped at 1 damage unless a single hit deals ${CARAPACE_BREAK_DAMAGE}+, which shatters the shell. Bring heavy shots.`
                        : 'Gale — periodically hastens the whole horde. Any slow cancels the haste; bring frost.'
                    }
                  >
                    {ENEMIES[type].mech.kind === 'carapace' ? '🛡' : '🌀'}
                  </span>
                )}
              </button>
            ))}
          {preview.affix && (
            <span className="affix-badge" title={AFFIXES[preview.affix].description}>
              {AFFIXES[preview.affix].name}
            </span>
          )}
        </>
      ) : blackout && state.phase === 'build' ? (
        <span className="preview-label" data-testid="blackout-report" title={TRIALS.blackout.description}>
          🕶 Blackout — the scouting report is dark
        </span>
      ) : (
        <>
          <span className="preview-label">Wave {state.wave}:</span>
          <span className="preview-threat">{left} remaining</span>
          {state.phase === 'wave' && felled + left > 0 && (
            <span className="wave-progress" role="progressbar" aria-label="Wave felled" aria-valuemin={0} aria-valuemax={felled + left} aria-valuenow={felled} data-testid="wave-progress">
              <i style={{ width: `${(felled * 100) / (felled + left)}%` }} />
            </span>
          )}
        </>
      )}
    </div>
  )
}

// The Drowned Shore: which road the horde takes, and for how much longer.
function TideMark({ wave }: { wave: number }) {
  const high = highTide(wave)
  const last = Math.ceil(wave / TIDE_WAVES) * TIDE_WAVES
  return (
    <span className={`preview-tide${high ? ' high' : ''}`} data-testid="tide-mark"
      title={high ? 'The sand is under water: the horde takes a causeway.' : 'The sand is bare: the horde wades straight across at 80% speed.'}>
      {high ? 'High water' : 'Low water'}{last === wave ? ' · turns next' : ` until wave ${last}`}
    </span>
  )
}

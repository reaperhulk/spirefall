import { TOWER_SPECS } from '../data/content'
import { DefenseCoverage } from './DefenseCoverage'
import { RunLessons } from './RunLessons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { drawRunCard, challengeLink } from './runCard'
import { DoomSigil } from './DoomSigil'
import { RelicSigil } from './RelicSigil'
import { CATACLYSMS, CRUCIBLE_HP_PCT_PER_RANK, CRUCIBLE_SPARK_PCT_PER_RANK, crucibleTiersAt, ENEMIES, RELIC_SEALS, RELICS, SPARKS_FRONTIER_BONUS, TOWERS, TRIAL_IDS, TRIALS } from '../data/content'
import { BIOMES, type BiomeId } from '../data/biomes'
import { ASCEND_KEEP_PCT, EMBER_LEGACY_KEEP_PCT_PER_LEVEL, EMBER_SPARKS_PER_ASH, EMBER_TREE, EMBERS_PER_VICTORY, type EmberUpgradeId } from '../data/emberTree'
import {
  branchNodes,
  BRANCH_BLURBS,
  BRANCH_GATES,
  BRANCH_NAMES,
  META_BRANCHES,
  META_TREE,
  metaNode,
  metaNodeEffect,
} from '../data/metaTree'
import {
  ascensionSparksKept,
  branchSpend,
  canAscend,
  chosenCrucible,
  crucibleUnlocked,
  emberGainOnAscend,
  emberLevel,
  emberUpgradeCost,
  isNodeUnlocked,
  keystoneConflict,
  metaLevel,
  metaUpgradeCost,
} from '../engine/meta'
import { computeSparks } from '../engine/step'
import type { CataclysmId, EnemyType, MetaState, RelicId, RunState, RunSummary, Tower, TowerType, VowId } from '../engine/types'
import type { MetaUpgradeId } from '../data/metaTree'
import { EnemyPortrait } from './EnemyPortrait'
import { BANNERS } from './banners'
import { TowerPortrait } from './TowerPortrait'
import { enemyColor } from './render'
import { DECREES } from '../engine/decrees'
import { RAMPART_CONTRACTS } from '../engine/rampart'
import { VOWS } from '../engine/vows'
import { BattlefieldPicker } from './BattlefieldPicker'
import { ContractBoard } from './ContractBoard'
import { STANDARD_CONTRACTS, contractDef } from '../engine/contracts'
import { SpireTreeGraph } from './SpireTreeGraph'
import { brokenSeals, sealedRelics } from '../engine/campaign'

export { RelicModal } from './RelicModal'

// The ascension panel: visible once the player has ever won (or already
// ascended). Ascending burns the Spire Tree for Embers; the Ember Tree
// persists forever.
function AscensionPanel({
  meta,
  onBuyEmber,
  onAscend,
}: {
  meta: MetaState
  onBuyEmber: (id: EmberUpgradeId) => void
  onAscend: () => void
}) {
  const visible = meta.victories > 0 || meta.ascensions > 0 || meta.embers > 0
  if (!visible) return null
  return (
    <div className="ascension" data-testid="ascension">
      <h3>
        Ascension — <span className="ember-count">❖ {meta.embers} embers</span>
        {meta.ascensions > 0 && <span className="ascension-count"> · cycle {meta.ascensions + 1}</span>}
      </h3>
      <div className="spire-tree">
        {EMBER_TREE.map((node) => {
          const level = emberLevel(meta, node.id)
          const cost = emberUpgradeCost(meta, node.id)
          const maxed = cost === null
          return (
            <div key={node.id} className={`tree-node ember-node${maxed ? ' maxed' : ''}`}>
              <div className="tree-node-info">
                <strong>{node.name}</strong>
                <span>{node.description}</span>
                <span className="tree-level">
                  Level {level}/{node.maxLevel}
                </span>
              </div>
              <button
                className="buy-btn ember-buy"
                disabled={maxed || meta.embers < (cost ?? 0)}
                onClick={() => onBuyEmber(node.id)}
                data-testid={`buy-ember-${node.id}`}
              >
                {maxed ? 'MAX' : `❖ ${cost}`}
              </button>
            </div>
          )
        })}
      </div>
      <p className="run-flavor" data-testid="ascend-terms">
        Ascending burns stat upgrades and banked Sparks, keeps{' '}
        {ASCEND_KEEP_PCT + emberLevel(meta, 'ashen_legacy') * EMBER_LEGACY_KEEP_PCT_PER_LEVEL}% of them as a head start,
        and pays 1 Ember, plus 1 per victory this cycle (+1 per Crucible rank it was won at), plus 1 per{' '}
        {EMBER_SPARKS_PER_ASH.toLocaleString()} Sparks this cycle earned
        {meta.cycleSparks !== undefined ? ` (✦${meta.cycleSparks.toLocaleString()} so far)` : ''}. Unlocks and the Crucible ladder stay.
      </p>
      <button
        className="ghost-btn danger"
        data-testid="ascend"
        disabled={!canAscend(meta)}
        title={
          canAscend(meta)
            ? 'Reset stat upgrades and banked Sparks for Embers and a head start; keep tower and ability unlocks'
            : 'Win a run this cycle to unlock Ascension'
        }
        onClick={onAscend}
      >
        Ascend (+❖ {emberGainOnAscend(meta)}, keep ✦{ascensionSparksKept(meta)}) — burns the Spire Tree
      </button>
    </div>
  )
}

// Phase 1 of the skill-tree restructure keeps this list rendering (the graph
// view is phase 2) but it must not LIE: nodes are grouped by branch and tier,
// and a locked tier says what it wants instead of offering a button that
// silently refuses.
export function SpireTree({ meta, onBuy }: { meta: MetaState; onBuy: (id: MetaUpgradeId) => void }) {
  return (
    <div className="spire-tree" data-testid="spire-tree">
      {META_BRANCHES.map((branch) => (
        <div key={branch} className="tree-branch" data-testid={`branch-${branch}`}>
          <h4 className="tree-branch-head">
            {BRANCH_NAMES[branch]} <span className="tree-branch-blurb">{BRANCH_BLURBS[branch]}</span>
            <span className="tree-branch-spend">✦ {branchSpend(meta, branch)} spent</span>
          </h4>
          {branchNodes(branch).map((node) => {
        const level = metaLevel(meta, node.id)
        const cost = metaUpgradeCost(meta, node.id)
        const maxed = cost === null
        const unlocked = isNodeUnlocked(meta, node.id)
        const rival = keystoneConflict(meta, node.id)
        const affordable = cost !== null && meta.sparks >= cost && unlocked && rival === null
        const now = metaNodeEffect(node.id, level)
        const next = maxed ? null : metaNodeEffect(node.id, level + 1)
        return (
          <div
            key={node.id}
            className={`tree-node${maxed ? ' maxed' : ''}${unlocked ? '' : ' locked'}${node.keystone === true ? ' keystone' : ''}`}
            data-testid={`node-${node.id}`}
          >
            <div className="tree-node-info">
              <strong>{node.name}</strong>
              <span>{node.description}</span>
              {!unlocked && (
                <span className="tree-gate" data-testid={`gate-${node.id}`}>
                  Locked — spend ✦{BRANCH_GATES[node.tier] - branchSpend(meta, branch)} more in {BRANCH_NAMES[branch]}
                </span>
              )}
              {rival !== null && (
                <span className="tree-gate">{metaNode(rival).name} is taken — respec it to switch</span>
              )}
              {now && (
                <span className="tree-effect" data-testid={`effect-${node.id}`}>
                  Now: {now}
                  {next && (
                    <>
                      {' '}
                      → <em>next: {next}</em>
                    </>
                  )}
                </span>
              )}
              <span className="tree-level">
                Level {level}/{node.maxLevel}
              </span>
            </div>
            <button
              className="buy-btn"
              disabled={!affordable}
              onClick={() => onBuy(node.id)}
              data-testid={`buy-${node.id}`}
            >
              {maxed ? 'MAX' : unlocked ? `✦ ${cost}` : '🔒'}
            </button>
          </div>
        )
          })}
        </div>
      ))}
    </div>
  )
}

const TOWER_BAR_COLORS: Record<string, string> = {
  arrow: '#9ece6a',
  cannon: '#e0af68',
  frost: '#7dcfff',
  tesla: '#bb9af7',
  sniper: '#73daca',
  mint: '#e5c07b',
  beacon: '#ff9e64',
  lance: '#f7768e',
  spikes: '#c3ccd9',
}

// Compact share bars: who did the work this run, and what died.
function ShareBars({ title, entries, name, color, icon }: { icon: (key: string) => ReactNode; title: string; entries: [string, number][]; name: (key: string) => string; color: (key: string) => string }) {
  const total = entries.reduce((sum, [, v]) => sum + v, 0)
  if (total <= 0) return null
  const sorted = [...entries].sort((a, b) => b[1] - a[1]).slice(0, 6)
  return (
    <div className="share-bars">
      <h4>{title}</h4>
      {sorted.map(([key, value]) => (
        <div key={key} className="share-row">
          <span className="share-label" title={name(key)}>{icon(key)} {name(key)}</span>
          <div className="share-track">
            <div className="share-fill" style={{ width: `${Math.max(2, Math.round((value / total) * 100))}%`, background: color(key) }} />
          </div>
          <span className="share-value">{value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  )
}

// Endless agency: every 5th cleared wave past victory offers two dooms and
// the player picks the poison. The next wave is gated until they do.
export function CataclysmModal({
  options,
  endured,
  onChoose,
}: {
  options: CataclysmId[]
  endured: CataclysmId[]
  onChoose: (cataclysm: CataclysmId) => void
}) {
  return (
    <div className="modal-backdrop" data-testid="cataclysm-modal">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Cataclysm">
        <h2>The world hardens</h2>
        <p className="run-flavor">A cataclysm strikes. Choose which one: it lasts for the rest of the run, and the same one can strike twice.</p>
        <div className="relic-cards">
          {options.map((id) => (
            <button key={id} className="relic-card cataclysm-card" onClick={() => onChoose(id)} data-testid={`cataclysm-${id}`}>
              <DoomSigil id={id} />
              <strong>{CATACLYSMS[id].name}</strong>
              <span>{CATACLYSMS[id].description}{endured.includes(id) && <><br />You already bear this one.</>}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// In-app confirmation — window.confirm freezes the tab, looks foreign in the
// PWA, and can't be styled or announced. One shared modal replaces it.
export function ConfirmModal({
  message,
  onConfirm,
  onCancel,
}: {
  message: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="modal-backdrop" onClick={onCancel} data-testid="confirm-modal">
      <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="Confirm">
        <p className="run-summary">{message}</p>
        <div className="confirm-row">
          {/* Focus lands on Confirm: Enter accepts, Escape cancels — the
              keyboard flow window.confirm used to give for free. */}
          <button className="primary-btn" data-testid="confirm-yes" autoFocus onClick={onConfirm}>
            Confirm
          </button>
          <button className="ghost-btn" data-testid="confirm-no" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

// The run's loadout, shared by the mid-run stats modal and the run-over
// Result tab: relics in pick order, cataclysms aggregated (×n on repeats).
function LoadoutChips({ vow, relics, cataclysms }: { vow: VowId | undefined; relics: RelicId[]; cataclysms: RunState['cataclysms'] }) {
  return (
    <>
      {vow && (
        <div className="loadout-row" data-testid="summary-vow">
          <span className="loadout-chip vow" title={`${VOWS[vow].gain} ${VOWS[vow].price}`}>Vow: {VOWS[vow].name}</span>
        </div>
      )}
      {relics.length > 0 && (
        <div className="loadout-row" data-testid="summary-relics">
          {relics.map((r) => (
            <span key={r} className={`loadout-chip rarity-${RELICS[r].rarity}`} title={RELICS[r].description}>
              <RelicSigil id={r} />
              {RELICS[r].name}
            </span>
          ))}
        </div>
      )}
      {cataclysms.length > 0 && (
        <div className="loadout-row" data-testid="summary-cataclysms">
          {[...new Set(cataclysms)].map((c) => {
            const n = cataclysms.filter((x) => x === c).length
            return (
              <span key={c} className="loadout-chip cataclysm" title={CATACLYSMS[c].description}>
                <DoomSigil id={c} />
                {CATACLYSMS[c].name}
                {n > 1 ? ` ×${n}` : ''}
              </span>
            )
          })}
        </div>
      )}
    </>
  )
}

// Live mid-run analytics: the run-over screen's numbers, available while the
// run still breathes. Read-only view over the live state — no dispatch.
export function RunStatsModal({ state, onClose }: { state: RunState; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Run stats" data-testid="run-stats">
        <h2>This run so far</h2>
        <p className="run-summary">
          {Math.max(0, state.wavesCleared - state.startWave)} {state.wavesCleared - state.startWave === 1 ? 'wave' : 'waves'} cleared · {state.kills} kills ·{' '}
          {state.bestCombo >= 10 && <span>⚡ {state.bestCombo} best streak · </span>}
          <strong data-testid="stats-sparks">✦ {computeSparks(state)}</strong> sparks banked if it ended now
        </p>
        {state.frontierWave !== undefined && (
          <p className="run-summary" data-testid="stats-frontier">
            {state.wavesCleared > state.frontierWave
              ? `Past your frontier (wave ${state.frontierWave}): every new wave pays +${SPARKS_FRONTIER_BONUS} ✦ extra.`
              : `Frontier: wave ${state.frontierWave}. Waves past it pay +${SPARKS_FRONTIER_BONUS} ✦ extra.`}
          </p>
        )}
        {state.decree && <p className="run-summary">☀ {DECREES[state.decree].name}: {DECREES[state.decree].rule}</p>}
        {state.trials.length > 0 && (
          <p className="run-summary">{state.trials.map((t) => `⚔ ${TRIALS[t].name} (+${TRIALS[t].sparkBonusPct}% ✦)`).join(' · ')}</p>
        )}
        <LoadoutChips vow={state.vow} relics={state.relics} cataclysms={state.cataclysms} />
        {state.hpByWave.length >= 2 && <HpSparkline hp={state.hpByWave} />}
        <div className="run-analytics">
          <ShareBars
            title="Damage by tower"
            entries={Object.entries(state.damageByTower) as [string, number][]}
            name={(k) => TOWERS[k as TowerType].name}
            color={(k) => TOWER_BAR_COLORS[k] ?? '#8a93ad'}
            icon={(k) => <TowerPortrait type={k as TowerType} />}
          />
          <ShareBars
            title="Kills by enemy"
            entries={Object.entries(state.killsByEnemy) as [string, number][]}
            name={(k) => ENEMIES[k as EnemyType].name}
            color={enemyColor}
            icon={(k) => <EnemyPortrait type={k as EnemyType} />}
          />
        </div>
        <DefenseCoverage towers={state.towers} />
        <button className="ghost-btn" onClick={onClose} data-testid="close-stats">
          Close
        </button>
      </div>
    </div>
  )
}

export function RunOverOverlay({
  towers,
  board,
  summary,
  meta,
  replay,
  replayLink,
  onWatchReplay,
  onTryAgain,
  mapPref,
  onMapPref,
  trialPref,
  onTrialPref,
  onCrucibleRank,
  onBuy,
  onRespec,
  onBuyEmber,
  onAscend,
  onNextRun,
  waits,
  onDaily,
  onChronicle,
  onRematch,
  onSwapContract,
  reducedMotion,
}: {
  towers: Tower[]
  board: () => HTMLCanvasElement // the finished defence, for the card
  summary: RunSummary
  meta: MetaState
  replay: () => string
  replayLink: () => Promise<string | null>
  onWatchReplay: () => void
  onTryAgain?: (() => void) | undefined
  mapPref: string
  onMapPref: (v: string) => void
  trialPref: string
  onTrialPref: (v: string) => void
  onCrucibleRank: (rank: number) => void
  onBuy: (id: MetaUpgradeId) => void
  onRespec?: ((id: MetaUpgradeId) => void) | undefined
  onBuyEmber: (id: EmberUpgradeId) => void
  onAscend: () => void
  onNextRun: () => void
  waits: boolean // a run was set aside for this one
  onDaily: () => void
  onChronicle: () => void
  onRematch: () => void
  onSwapContract: (id: string) => void
  reducedMotion: boolean
}) {
  const victory = summary.outcome === 'victory'
  // The record holds cleared waves; a Spire that fell in the next one ends at nothing.
  const fell = !victory && (summary.leaks?.at(-1)?.wave ?? 0) > summary.wavesCleared
  const chosenTrials = TRIAL_IDS.filter((t) => trialPref.split(',').includes(t))
  const buyable = META_TREE.filter((node) => {
    const cost = metaUpgradeCost(meta, node.id)
    return cost !== null && meta.sparks >= cost && isNodeUnlocked(meta, node.id) && keystoneConflict(meta, node.id) === null
  }).length
  // The screen carries three jobs — reading the result, spending sparks,
  // configuring the next run — each gets a tab instead of one long scroll.
  const kept = meta.contractsKept ?? 0
  const justEarned = (at: number) => kept >= at && kept - (summary.contracts?.length ?? 0) < at
  const [tab, setTab] = useState<'result' | 'tree' | 'next'>('result')
  const [replayText, setReplayText] = useState<string | null>(null)
  // What the last copy attempt did — only a resolved clipboard write shows ✓.
  const [copyNote, setCopyNote] = useState<string | null>(null)
  const copy = (text: string, done: string) => {
    setReplayText(text)
    setCopyNote(null)
    const clipboard = navigator.clipboard as Clipboard | undefined
    if (!clipboard) { setCopyNote('Clipboard unavailable — select the text below and copy it.'); return }
    void clipboard.writeText(text).then(() => setCopyNote(done), () => setCopyNote('Copy failed — select the text below and copy it.'))
  }
  const [shared, setShared] = useState<'' | 'card' | 'link'>('')
  const copied = (what: 'card' | 'link') => { setShared(what); setCopyNote(null) }
  const cardHost = useRef<HTMLDivElement | null>(null)
  const boardRef = useRef(board)
  useEffect(() => {
    // The run card doubles as the run-over hero visual.
    const canvas = drawRunCard(summary, boardRef.current())
    canvas.style.width = '100%'
    canvas.style.height = 'auto'
    canvas.setAttribute('data-testid', 'run-card')
    cardHost.current?.replaceChildren(canvas)
  }, [summary])
  // Both buttons claim ✓ only once the clipboard has accepted the copy.
  const copyCard = () => {
    const failed = () => setCopyNote('Could not copy the image — press and hold (or right-click) the card to save it.')
    drawRunCard(summary, board()).toBlob((blob) => {
      const clipboard = navigator.clipboard as Clipboard | undefined
      if (!blob || !clipboard || typeof ClipboardItem === 'undefined') { failed(); return }
      void clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => copied('card'), failed)
    })
  }
  const copyLink = () => {
    const link = challengeLink(summary)
    const failed = () => setCopyNote(`Could not copy — the challenge is: ${link}`)
    const clipboard = navigator.clipboard as Clipboard | undefined
    if (!clipboard) { failed(); return }
    void clipboard.writeText(link).then(() => copied('link'), failed)
  }
  return (
    <div className="modal-backdrop" data-testid="run-over">
      {victory && !reducedMotion && (
        // Rising embers behind the modal — a win must LOOK different from a
        // loss, not just read different. Deterministic stagger (golden-ratio
        // spread), no randomness; suppressed by the reduced-motion setting
        // here and by prefers-reduced-motion in CSS.
        <div className="victory-embers" aria-hidden="true" data-testid="victory-embers">
          {Array.from({ length: 18 }, (_, i) => (
            <span
              key={i}
              className={`vember ${i % 3 === 0 ? 'big' : ''}`}
              style={{
                left: `${(i * 61.8) % 100}%`,
                animationDelay: `${((i * 53) % 400) / 100}s`,
                animationDuration: `${5 + (i % 5) * 0.9}s`,
              }}
            />
          ))}
        </div>
      )}
      <div className={`modal run-over${victory ? ' victory' : ''}`} role="dialog" aria-modal="true" aria-label="Run over">
        <h2>{victory ? 'THE SPIRE STANDS' : 'THE SPIRE FALLS'}</h2>
        {victory && meta.victories === 1 && (
          <p className="first-victory" data-testid="first-victory">
            🏆 First victory. Every collapse before this one was practice.
          </p>
        )}
        <p className="run-summary">
          {summary.wavesCleared} {summary.wavesCleared === 1 ? 'wave' : 'waves'} cleared · {summary.kills} kills ·{' '}
          {summary.bestCombo >= 10 && (
            <span data-testid="best-combo">⚡ {summary.bestCombo} best streak · </span>
          )}
          <strong data-testid="sparks-earned">✦ {summary.sparks} sparks</strong> earned
          {summary.wavesCleared > 0 && summary.wavesCleared >= meta.bestWave && (
            <span className="new-record" data-testid="new-record">
              {' '}
              ★ personal best
            </span>
          )}
        </p>
        <div className="tab-bar" role="tablist" aria-label="Run over sections">
          {(
            [
              ['result', 'Result'],
              ['tree', `Spire Tree · ✦${meta.sparks}`],
              ['next', 'Next Run'],
            ] as const
          ).map(([id, label], index, tabs) => (
            <button
              key={id}
              id={`runover-tab-${id}`}
              role="tab"
              aria-selected={tab === id}
              aria-controls="runover-panel"
              tabIndex={tab === id ? 0 : -1}
              className={`tab${tab === id ? ' active' : ''}`}
              data-testid={`tab-${id}`}
              onClick={() => setTab(id)}
              onKeyDown={(e) => {
                // WAI-ARIA tabs: arrows (and Home/End) move between tabs.
                const to = e.key === 'ArrowRight' ? (index + 1) % tabs.length : e.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1
                if (to < 0) return
                e.preventDefault()
                e.stopPropagation()
                const next = tabs[to]![0]
                setTab(next)
                document.getElementById(`runover-tab-${next}`)?.focus()
              }}
            >
              {label}
              {id === 'tree' && buyable > 0 && <span className="tab-badge" data-testid="tree-buyable" title={`${buyable} upgrades you can afford`}>{buyable}</span>}
            </button>
          ))}
        </div>
        <div id="runover-panel" role="tabpanel" aria-labelledby={`runover-tab-${tab}`}>
        {tab === 'result' && (
          <>
        {summary.trials.length > 0 && (
          <p className="run-summary" data-testid="summary-trials">
            {summary.trials.map((t) => `⚔ ${TRIALS[t].name} (+${TRIALS[t].sparkBonusPct}% ✦)`).join(' · ')}
          </p>
        )}
        <LoadoutChips vow={summary.vow} relics={summary.relics} cataclysms={summary.cataclysms} />
        {(summary.unlocked.length > 0 || summary.mastered || summary.avenged) && (
          <div className="unlocks" data-testid="unlocks">
            {summary.avenged && <span className="unlock-chip" data-testid="avenged">♛ {summary.avenged.name} felled, the score settled +✦{summary.avenged.sparks}</span>}
            {summary.unlocked.map((a) => (
              <span key={a.id} className="unlock-chip">
                🏅 {a.name}
                {a.sparks > 0 && ` +✦${a.sparks}`}
              </span>
            ))}
            {(summary.mastered ?? []).map((t) => <span key={t} className="unlock-chip standard">★ {TOWERS[t].name} mastered: {TOWER_SPECS[t]?.find((sp) => sp.mastery)?.name} is open to your next run</span>)}
            {BANNERS.filter((b) => summary.unlocked.some((a) => a.id === b.earnedBy)).map((b) => (
              <span key={b.id} className="unlock-chip standard">⚑ Banner won: {b.name}. Raise it in the Chronicle</span>
            ))}
          </div>
        )}
        {(summary.contracts?.length ?? 0) > 0 && (
          <div className="unlocks" data-testid="contracts-paid">
            {justEarned(STANDARD_CONTRACTS) && (
              <span className="unlock-chip standard" data-testid="standard-earned">⚑ Battle Standard earned: your next run can plant it</span>
            )}
            {justEarned(RAMPART_CONTRACTS) && (
              <span className="unlock-chip standard" data-testid="rampart-earned">Rampart earned: your next run can raise it</span>
            )}
            {summary.contracts!.map((c) => (
              <span key={c.id} className="unlock-chip contract">
                ✓ Contract: {contractDef(c.id)?.name} +✦{c.sparks}
              </span>
            ))}
          </div>
        )}
        {/* Why it ended comes before the numbers. */}
        <RunLessons built={towers.some((t) => !TOWERS[t.type].support)} summary={summary} owns={(tower) => metaLevel(meta, `unlock_${tower}`) > 0} />
        {onTryAgain && (
          <p className="try-again">
            <button className="ghost-btn" data-testid="try-again" onClick={onTryAgain}>↺ Try that wave again</button>
            <small>Practice, from the lull before it. It pays nothing and changes nothing.</small>
          </p>
        )}
        {summary.hpByWave.length >= 2 && <HpSparkline hp={fell ? [...summary.hpByWave, 0] : summary.hpByWave} />}
        {summary.finest && (
          <p className="finest-tower" data-testid="finest-tower">
            <TowerPortrait type={summary.finest.type} tier={3} />
            <span><b>{summary.finest.name}</b>, your finest {TOWERS[summary.finest.type].name}: {summary.finest.kills.toLocaleString()} kills</span>
            {meta.finestTower?.kills === summary.finest.kills && <em>★ best of any run</em>}
          </p>
        )}
        <div className="run-analytics" data-testid="run-analytics">
          <ShareBars
            title="Damage by tower"
            entries={Object.entries(summary.damageByTower) as [string, number][]}
            name={(k) => TOWERS[k as TowerType].name}
            color={(k) => TOWER_BAR_COLORS[k] ?? '#8a93ad'}
            icon={(k) => <TowerPortrait type={k as TowerType} />}
          />
          <ShareBars
            title="Kills by enemy"
            entries={Object.entries(summary.killsByEnemy) as [string, number][]}
            name={(k) => ENEMIES[k as EnemyType].name}
            color={enemyColor}
            icon={(k) => <EnemyPortrait type={k as EnemyType} />}
          />
        </div>
        {(victory || summary.sparks > 0) && (
          <p className="run-flavor">
            {victory
              ? 'Against every prior collapse, this cycle holds.'
              : 'Its embers remember. Spend them, and reach further next time.'}
          </p>
        )}
        <DefenseCoverage towers={towers} />
        <div ref={cardHost} className="run-card-host" />
        <div className="replay-row">
          <button
            className="ghost-btn"
            data-testid="watch-replay"
            title="Re-watch this exact run — same seed, same commands, live."
            onClick={onWatchReplay}
          >
            ▶ Watch replay
          </button>
          <button className="ghost-btn" data-testid="copy-card" onClick={copyCard}>
            {shared === 'card' ? 'Card copied ✓' : '📸 Copy run card'}
          </button>
          <button
            className="ghost-btn"
            data-testid="copy-challenge"
            title="Copies a link that drops anyone onto this exact battlefield."
            onClick={copyLink}
          >
            {shared === 'link' ? 'Challenge copied ✓' : '⚔ Copy challenge link'}
          </button>
          <button
            className="ghost-btn"
            data-testid="copy-replay"
            title="Copies the run's seed and full command log — anyone can replay this exact run."
            onClick={() => copy(replay(), 'Replay copied ✓')}
          >
            🐞 Copy replay
          </button>
          <button
            className="ghost-btn"
            data-testid="copy-replay-link"
            title="Copies a link — anyone who opens it watches this exact run live."
            onClick={() => {
              void replayLink().then((link) => {
                if (!link) setCopyNote('This run is too long to share as a link — use Copy replay instead.')
                else copy(link, 'Replay link copied ✓')
              })
            }}
          >
            ⏯ Copy replay link
          </button>
          {copyNote !== null && <span className="replay-hint" role="status" data-testid="copy-note">{copyNote}</span>}
          {replayText !== null && (
            <span className="replay-hint">Paste it into a bug report — same seed, same commands, same run.</span>
          )}
        </div>
        {replayText !== null && (
          <textarea className="transfer-code" data-testid="replay-json" readOnly value={replayText} />
        )}
          </>
        )}
        {tab === 'tree' && (
          <>
        {canAscend(meta) && (
          <div className="ascend-callout" data-testid="runover-ascend-callout">
            <p>
              🔥 <strong>Ascension is ready</strong> — burn the Spire Tree below for{' '}
              <strong>{emberGainOnAscend(meta)} Embers</strong> and a <strong>✦{ascensionSparksKept(meta)}</strong> head
              start, or keep winning first: each victory adds <strong>1 Ember plus its Crucible rank</strong>. Raise the
              rank on the Next run tab (+{CRUCIBLE_HP_PCT_PER_RANK}% enemy HP, +{CRUCIBLE_SPARK_PCT_PER_RANK}% Sparks per rank).
            </p>
          </div>
        )}
        <h3>The Spire Tree — ✦ {meta.sparks} available</h3>
        <SpireTreeGraph meta={meta} onBuy={onBuy} onRespec={onRespec} />
        <AscensionPanel meta={meta} onBuyEmber={onBuyEmber} onAscend={onAscend} />
          </>
        )}
        {tab === 'next' && (
        <div className="next-run-row">
          <BattlefieldPicker meta={meta} value={mapPref} onPick={onMapPref} />
          <ContractBoard meta={meta} onSwap={onSwapContract} />
          <fieldset className="trial-picks" data-testid="trial-select">
            <legend>Trials — opt-in hardship for more Sparks; stack any (daily runs ignore them)</legend>
            {TRIAL_IDS.map((t) => {
              const on = chosenTrials.includes(t)
              return (
                <button
                  key={t}
                  type="button"
                  className={`trial-pick${on ? ' on' : ''}`}
                  data-testid={`trial-${t}`}
                  aria-pressed={on}
                  onClick={() => onTrialPref(TRIAL_IDS.filter((id) => (id === t ? !on : chosenTrials.includes(id))).join(','))}
                >
                  <b>{TRIALS[t].name}</b> <em>+{TRIALS[t].sparkBonusPct}% ✦</em>
                  <span>{TRIALS[t].description}</span>
                </button>
              )
            })}
          </fieldset>
          {crucibleUnlocked(meta) > 0 && (
            <label className="map-pick">
              Crucible rank — win at a rank to open the next
              <select
                data-testid="crucible-select"
                value={chosenCrucible(meta)}
                onChange={(e) => onCrucibleRank(Number(e.target.value))}
                title="Opt-in heat. Each rank: enemies +10% HP, Sparks +15%, and a victory pays one more Ember. Daily runs ignore it."
              >
                {Array.from({ length: crucibleUnlocked(meta) + 1 }, (_, rank) => (
                  <option key={rank} value={rank}>
                    {rank === 0
                      ? 'Rank 0 — the horde as it is'
                      : `Rank ${rank} — enemies +${CRUCIBLE_HP_PCT_PER_RANK * rank}% HP, Sparks +${CRUCIBLE_SPARK_PCT_PER_RANK * rank}%, win ❖${EMBERS_PER_VICTORY + rank}${crucibleTiersAt(rank)
                          .map((t) => ` · ${t.name}`)
                          .join('')}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {chosenCrucible(meta) > 0 && (
            <span
              className="trial-badge crucible-badge"
              data-testid="next-run-crucible"
              title="You chose this heat. Lower it any time; win at it to open the next rank."
            >
              🔥 Next run: Crucible {chosenCrucible(meta)} — enemies +{CRUCIBLE_HP_PCT_PER_RANK * chosenCrucible(meta)}%
              HP, Sparks +{CRUCIBLE_SPARK_PCT_PER_RANK * chosenCrucible(meta)}%
              {crucibleTiersAt(chosenCrucible(meta))
                .map((t) => ` · ${t.name} (${t.description})`)
                .join('')}
            </span>
          )}
          {sealedRelics(meta).length > 0 && (
            <details className="seal-list" data-testid="relic-seals">
              <summary>🔒 {sealedRelics(meta).length} relics still sealed — break a seal to add them to your offers</summary>
              <ul>
                {RELIC_SEALS.filter((seal) => !brokenSeals(meta).includes(seal.id)).map((seal) => (
                  <li key={seal.id}>
                    <b>{seal.hint}</b>
                    {seal.relics.map((r) => (
                      <span key={r}>
                        <em className={`rarity-${RELICS[r].rarity}`}>{RELICS[r].name}</em> — {RELICS[r].description}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        )}
        </div>
        {/* Always in reach: nobody should have to find a tab to play again. */}
        <div className="run-over-actions">
          <button className="primary-btn" onClick={onNextRun} data-testid="next-run">
            {waits ? 'Return to your run' : 'Begin next run'} <kbd className="key-hint">Space</kbd>
          </button>
          <button
            className="ghost-btn"
            onClick={onRematch}
            data-testid="rematch"
            title={`Refight the exact battlefield that ${
              victory ? 'you just conquered' : 'just beat you'
            } — same layout, same waves${summary.trials.length > 0 ? ', same trials' : ''}. Spire Tree purchases still apply: same wall, stronger you.`}
          >
            ⚔ Rematch
          </button>
          <button className="ghost-btn" onClick={onDaily} data-testid="run-over-daily">Daily siege</button>
          <button className="ghost-btn" onClick={onChronicle} data-testid="run-over-chronicle">Chronicle</button>
          <span className="run-over-setup" data-testid="next-run-setup">
            {[
              mapPref === 'random' || !(mapPref in BIOMES) ? 'Any battlefield' : BIOMES[mapPref as BiomeId].name,
              ...(chosenTrials.length > 0 ? [`${chosenTrials.length} trial${chosenTrials.length > 1 ? 's' : ''} (+${chosenTrials.reduce((sum, t) => sum + TRIALS[t].sparkBonusPct, 0)}% ✦)`] : []),
              ...(chosenCrucible(meta) > 0 ? [`Crucible ${chosenCrucible(meta)}`] : []),
            ].join(' · ')}
          </span>
        </div>
      </div>
    </div>
  )
}

// Career at a glance: one bar per recent run (chronological, newest right),
// height = waves cleared, gold = victory. The climb IS the progression.
function HpSparkline({ hp }: { hp: number[] }) {
  const w = 240
  const h = 44
  const max = Math.max(...hp, 1)
  const x = (i: number) => (i / (hp.length - 1)) * (w - 4) + 2
  const y = (v: number) => h - 3 - (v / max) * (h - 8)
  const line = hp.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const last = hp[hp.length - 1]!
  return (
    <div className="hp-spark" data-testid="hp-sparkline" title="Spire HP after each cleared wave">
      <h4>Spire HP by wave</h4>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Spire HP over the run">
        <path d={`${line} L${x(hp.length - 1).toFixed(1)},${h} L${x(0).toFixed(1)},${h} Z`} fill="rgba(158, 206, 106, 0.14)" />
        <path d={line} fill="none" stroke={last <= max / 3 ? '#f7768e' : '#9ece6a'} strokeWidth="2" />
      </svg>
      <span className="hp-spark-ends">
        {hp[0]} → {last} HP
      </span>
    </div>
  )
}

export { SettingsModal } from './SettingsModal'

export function SpireTreeModal({
  meta,
  onBuy,
  onRespec,
  onBuyEmber,
  onAscend,
  onClose,
}: {
  meta: MetaState
  onBuy: (id: MetaUpgradeId) => void
  onRespec?: ((id: MetaUpgradeId) => void) | undefined
  onBuyEmber: (id: EmberUpgradeId) => void
  onAscend: () => void
  onClose: () => void
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal tree-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Spire Tree">
        <h2>The Spire Tree — ✦ {meta.sparks}</h2>
        <p className="run-flavor">New purchases take effect next run. Spend within a branch to open its next tier; connecting lines show related upgrades, not prerequisites.</p>
        <SpireTreeGraph meta={meta} onBuy={onBuy} onRespec={onRespec} />
        <AscensionPanel meta={meta} onBuyEmber={onBuyEmber} onAscend={onAscend} />
        <button className="ghost-btn" onClick={onClose}>
          Close
        </button>

      </div>
    </div>
  )
}

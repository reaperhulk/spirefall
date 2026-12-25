import { useCompactLandscape, useTouch, useWideColumn } from './useMediaQuery'
import { WaveReview } from './WaveReview'
import { TOWER_ROLES, stormNetwork } from '../engine/campaign'
import { bankGuardianMilestones, warSupply } from '../engine/campaign'
import { TacticalControls } from './TacticalControls'
import { useGameKeyboard } from './useGameKeyboard'
import { useGamepad } from './useGamepad'
import { useRunCheckpoint } from './useRunCheckpoint'
import { Icon } from './Icon'
import { TowerCard } from './TowerCard'
import { TowerPortrait } from './TowerPortrait'
import { RunPlanning } from './RunPlanning'
import { ContractBoard } from './ContractBoard'
import { markNewsRead, newsUnread } from './news'
import { affordablePlan, blueprintFor, forgetBlueprint, keepBlueprint, stillPlanned } from './blueprint'
import { canOfferClearing, ClearRock } from './ClearRock'
import { DECREES } from '../engine/decrees'
import { canCallEarly, earlyGold } from '../engine/early'
import { settleStand, STANDS, standSeed } from '../engine/stands'
import { SHRINE_GIFTS } from '../engine/shrine'
import { vowOpen } from '../engine/vows'
import { contractDef, fulfilledContracts, swapContract } from '../engine/contracts'
import { commandChargeCap, DOCTRINES } from '../data/doctrines'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from 'react'
import {
  ABILITIES,
  AFFIXES,
  CATACLYSMS,
  ENHANCE_DAMAGE_PCT,
  enhanceCost,
  relicSkipGold,
  BOONS,
  COMBO_HASTE_THRESHOLD,
  EXECUTE_THRESHOLD_PCT,
  OVERCHARGE_DAMAGE_PCT,
  CRUCIBLE_HP_PCT_PER_RANK,
  CRUCIBLE_SPARK_PCT_PER_RANK,
  crucibleTiersAt,
  REPAIR_CASTS_PER_WAVE,
  REPAIR_MAX_PER_CAST,
  repairCostPerHp,
  SELL_REFUND_PCT,
  TOWERS,
  towerInvested,
  towerTier,
  TRIALS,
  VICTORY_WAVE,
} from '../data/content'
import {
  effectiveAbilityCooldown,
} from '../engine/combat'
import { getRunMap } from '../engine/mapgen'
import { SideBrief } from './SideBrief'
import { towerName } from '../data/towerNames'
import { TowerTooltip } from './TowerTooltip'
import { respecKeystone, ascend, ascensionSparksKept, buyEmberUpgrade, buyMetaUpgrade, canAscend, createMeta, createRun, emberGainAfterVictory, emberGainOnAscend, setCrucibleRank, settleRun } from '../engine/meta'
import type { EmberUpgradeId } from '../data/emberTree'
import { step, computeSparks, previewNextWave, wavesUntilCataclysm, moveCost, sellRefundPct } from '../engine/step'
import { cellCenter, sameCell } from '../engine/grid'
import { BIOME_IDS, BIOMES, type BiomeId } from '../data/biomes'
import type { MetaUpgradeId } from '../data/metaTree'
import type { AbilityId, CataclysmId, CellPos, Enemy, EnemyType, MetaState, RunState, RunSummary, StandId, Targeting, TowerType, TrialId } from '../engine/types'
import { Sfx } from './audio'
import { Music } from './music'
import { CodexModal } from './Codex'
import { handleHaptics } from './haptics'
import { GameCanvas } from './GameCanvas'
import { WavePreview } from './WavePreview'
import { installHarness } from './harness'
import { CataclysmModal, ConfirmModal, RelicModal, RunOverOverlay, RunStatsModal, SettingsModal, SpireTreeModal } from './Overlays'
import { gunzipBase64Url, gzipBase64Url } from './codec'
import { settings, updateSettings } from './settings'
import { StandResult, StandsPanel, type StandOutcome } from './StandsPanel'
import { DailyPanel } from './DailyPanel'
import { saveDailyResult } from './daily'
import { roadRunsLow } from './roadRunsLow'
import { isNew, loadMet, saveMet } from './firstSight'
import { NewFoe } from './NewFoe'
import { DoomSigil } from './DoomSigil'
import { Chronicle } from './Chronicle'
import { Peddler } from './Peddler'
import { HoldButton } from './HoldButton'
import { BoonMark } from './ChoiceSigil'
import { BoardStrip } from './BoardStrip'
import { lastWaveNext } from './lastWave'
import { firstSpots } from './firstSpots'
import { placementPreview } from './placementPreview'
import { boardPortrait, type RenderUiState } from './render'
import { trophyNames } from './render/trophies'
import { clearSave, forgetParked, loadSave, parkedRun, parkRun, persistSave, getSaveStatus, subscribeSaveStatus } from './save'
import { useDialogFocus } from './useDialogFocus'
import { parseRecording, type Recording } from './validation'
import { GameSession, TRIUMPH_MS } from './session'
import { explainRejection } from './rejections'
import { dailySeed, loadDailyBest, loadDailyRaw, loadMapPref, loadTrialPref, MAP_PREF_KEY, newSeed, TRIAL_PREF_KEY, type DailyBest } from './prefs'
import { ABILITY_HOTKEYS, ABILITY_KEYS, ABILITY_NOTES, SPEEDS, TARGETING_OPTIONS, TOWER_KEYS, upgradeDelta } from './towerCopy'

const MAX_REPLAY_LINK_CHARS = 32_000

// The closest live enemy to a point, within about a cell.
function enemyNear(state: RunState, at: { x: number; y: number }): Enemy | undefined {
  let best: Enemy | undefined
  let bestSq = 1100 ** 2
  for (const e of state.enemies) {
    const sq = (e.pos.x - at.x) ** 2 + (e.pos.y - at.y) ** 2
    if (e.hp > 0 && sq < bestSq) { best = e; bestSq = sq }
  }
  return best
}

// The events that can move a contract; checking on every shot would be waste.
const CONTRACT_EVENTS: ReadonlySet<string> = new Set(['enemy_killed', 'wave_cleared', 'shrine_resolved', 'tower_specialized', 'relic_chosen'])

// A run worth setting aside: begun, and one of your own.
const canWait = (run: RunState): boolean =>
  !run.stand && !run.seed.startsWith('daily-') && (run.wave > 0 || run.towers.length > 0) && run.phase !== 'defeat' && run.phase !== 'victory'

export default function App() {
  useDialogFocus()
  const [boot] = useState(() => {
    const save = loadSave()
    const meta = save?.meta ?? createMeta()
    // Deep links: ?seed=<x> starts a fresh run on that seed (shareable
    // challenges, bug repros); ?daily=1 jumps straight into today's shared
    // seed (PWA shortcut). Meta always carries over; the param is stripped
    // so a reload resumes normally.
    let linkSeed: string | null = null
    let linkReplay: string | null = null
    // Challenge links carry the full ruleset: without &biome= the seed roll
    // draws from the RECIPIENT'S unlocked pool (a different battlefield for
    // a different account), and without &trials= the hardship is dropped.
    let linkBiome: BiomeId | undefined
    let linkTrials: TrialId[] | undefined
    try {
      const params = new URLSearchParams(window.location.search)
      linkSeed = params.get('seed') ?? (params.get('daily') !== null ? dailySeed() : null)
      const biomeParam = params.get('biome')
      if (biomeParam !== null && (BIOME_IDS as string[]).includes(biomeParam)) linkBiome = biomeParam as BiomeId
      const trialsParam = params.get('trials')
      if (trialsParam !== null) {
        linkTrials = trialsParam.split(',').filter((t): t is TrialId => Object.prototype.hasOwnProperty.call(TRIALS, t))
      }
      // ?replay=<gzip blob>: spectate someone's exact run (decoded async
      // after mount — the boot run underneath stays the player's own).
      linkReplay = params.get('replay')
      if (linkSeed !== null || linkReplay !== null) window.history.replaceState(null, '', window.location.pathname)
    } catch {
      linkSeed = null
      linkReplay = null
    }
    // A link never costs a run in progress: it waits until the link's is over.
    if (linkSeed !== null && save?.run && canWait(save.run)) parkRun(meta, save.run, save.recording)
    const back = linkSeed === null && !save?.run ? parkedRun() : null
    const run =
      linkSeed !== null ? createRun(meta, linkSeed, linkBiome, linkTrials) : (save?.run ?? back?.run ?? createRun(meta, newSeed(meta.runs)))
    if (linkSeed !== null) delete run.nemesis // a challenge is the same battle for everyone
    return { meta, run, linkReplay, back: back !== null, recording: linkSeed === null ? (save?.recording ?? back?.recording) : undefined }
  })
  const [meta, setMeta] = useState(boot.meta)
  // Nothing is news to somebody who has just arrived.
  const [news, setNews] = useState(() => {
    if (boot.meta.runs === 0) markNewsRead()
    return newsUnread()
  })
  const [session, setSession] = useState(() => new GameSession(boot.run, boot.recording))
  const [lastSummary, setSummary] = useState<RunSummary | null>(null)
  // The results wait behind a wave being tried again.
  const summary = session.whatIf ? null : lastSummary
  // The Spire's collapse plays out before the results cover the board.
  const [collapsing, setCollapsing] = useState(false)
  useEffect(() => {
    if (!collapsing) return
    const timer = window.setTimeout(() => setCollapsing(false), 1500)
    return () => window.clearTimeout(timer)
  }, [collapsing])
  const [victoryPrompt, setVictoryPrompt] = useState(false)
  // A win watched live is seen on the board before anything is asked about it.
  const [triumph, setTriumph] = useState(false)
  useEffect(() => {
    if (!triumph) return
    const timer = setTimeout(() => setTriumph(false), settings.reducedMotion ? 900 : TRIUMPH_MS)
    return () => clearTimeout(timer)
  }, [triumph])
  const [showTree, setShowTree] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [showPlan, setShowPlan] = useState<boolean | 'shrine' | 'peddler'>(false)
  const compactLandscape = useCompactLandscape()
  const wideColumn = useWideColumn()
  const touch = useTouch()
  const [showMenu, setShowMenu] = useState(false)
  const [showReview, setShowReview] = useState(false)
  const [buildOpen, setBuildOpen] = useState(false)
  const [reviewFocus, setReviewFocus] = useState<CellPos | null>(null)
  const [showCodex, setShowCodex] = useState<boolean | 'news'>(false)
  const [showDaily, setShowDaily] = useState(false)
  const [showStands, setShowStands] = useState<boolean | StandId>(false)
  const [standResult, setStandResult] = useState<StandOutcome | null>(null)
  const [waiting, setWaiting] = useState(() => !boot.back && parkedRun() !== null)
  // The run picked up at boot is the live one again.
  useEffect(() => { if (boot.back) forgetParked() }, [boot])
  const [showChronicle, setShowChronicle] = useState(false)
  const [codexFocus, setCodexFocus] = useState<EnemyType | null>(null)
  const [uiSettings, setUiSettings] = useState(() => ({ ...settings }))
  const [shopSelection, setShop] = useState<TowerType | null>(null)
  const [moving, setMoving] = useState<number | null>(null) // the tower being carried to a new cell
  // One thing in hand at a time: picking up, or putting down, ends a move.
  const setShopSelection = useCallback((next: SetStateAction<TowerType | null>) => { setShop(next); setMoving(null) }, [])
  const [abilitySelection, setAbilitySelection] = useState<AbilityId | null>(null)
  const [rockCell, setRockCell] = useState<CellPos | null>(null) // a rock that might be cleared
  const [selectedTowerId, setSelectedTowerId] = useState<number | null>(null)
  // The creature under the pointer (or cycled to), and the shop card under it.
  const [focusedEnemyId, setFocusedEnemyId] = useState<number | null>(null)
  const [shopHover, setShopHover] = useState<TowerType | null>(null)
  const [hoveredTowerId, setHoveredTowerId] = useState<number | null>(null)
  const hoverRef = useRef<CellPos | null>(null)
  const cursorRef = useRef(false) // the hover cell was steered there, not pointed at
  const keyboardEnemyRef = useRef<number | null>(null)
  // Beam mode is a LATCH (B key or the Beam button), not a held chord —
  // the same control works identically with a mouse or a thumb.
  const beamModeRef = useRef(false)
  const beamAimedRef = useRef(false) // a set_beam went out since beam mode began
  const [beamMode, setBeamMode] = useState(false)
  // Screen-reader narration of major beats (aria-live, visually hidden).
  const [srMessage, setSrMessage] = useState('')
  // Why the last command was refused, shown over the board for a moment.
  const jamTaught = useRef('')
  // A resumed run has already been told about the ones it met.
  const contractsMet = useRef<{ seed: string; ids: string[] }>({ seed: boot.run.seed, ids: fulfilledContracts(boot.meta, boot.run).map((c) => c.id) })
  const namedTowers = useRef<{ seed: string; ids: number[] }>({ seed: '', ids: [] })
  const [metFoes, setMetFoes] = useState(() => loadMet(meta.runs))
  const metFoesRef = useRef(metFoes)
  const [newFoes, setNewFoes] = useState<EnemyType[]>([])
  const nextFoe = useCallback(() => setNewFoes((queue) => queue.slice(1)), [])
  const [notice, setNotice] = useState<{ id: number; text: string; good?: boolean } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 1400 + notice.text.length * 30)
    return () => window.clearTimeout(timer)
  }, [notice])
  // In-app confirmation (replaces window.confirm — see ConfirmModal).
  const [confirm, setConfirm] = useState<{ message: string; action: () => void } | null>(null)
  const askConfirm = (message: string, action: () => void) => { setShowMenu(false); setConfirm({ message, action }) }
  const [dailyBest, setDailyBest] = useState<DailyBest | null>(() => loadDailyBest())
  const [mapPref, setMapPref] = useState<string>(() => loadMapPref())
  const mapPrefRef = useRef(mapPref)
  useEffect(() => {
    mapPrefRef.current = mapPref
  }, [mapPref])
  const [trialPref, setTrialPref] = useState<string>(() => loadTrialPref())
  const trialPrefRef = useRef(trialPref)
  useEffect(() => {
    trialPrefRef.current = trialPref
  }, [trialPref])
  const [hintsDismissed, setHintsDismissed] = useState(() => {
    try {
      return localStorage.getItem('spirefall-hints-done') === '1'
    } catch {
      return true
    }
  })
  const [sfx] = useState(() => new Sfx())
  // Audio is never assumed working: browsers gate it behind a gesture (and
  // disagree on which), so the sound button renders from PROBED liveness.
  const audioLive = useSyncExternalStore(
    useCallback((cb: () => void) => sfx.onStatusChange(cb), [sfx]),
    () => sfx.live,
  )
  const [music] = useState(() => new Music(sfx))
  const [muted, setMuted] = useState(() => sfx.muted)

  const metaRef = useRef(meta)
  const sessionRef = useRef(session)
  const selectedTowerIdRef = useRef(selectedTowerId)
  useEffect(() => {
    metaRef.current = meta
  }, [meta])
  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useEffect(() => {
    selectedTowerIdRef.current = selectedTowerId
  }, [selectedTowerId])

  useSyncExternalStore(session.subscribe, session.getVersion)
  useEffect(() => {
    session.setSuspended(showTree || showSettings || showStats || showCodex !== false || showDaily || showStands !== false || showChronicle || showPlan !== false || showMenu || showReview || confirm !== null)
    return () => { session.setSuspended(false) }
  }, [session, showTree, showSettings, showStats, showCodex, showDaily, showStands, showChronicle, showPlan, showMenu, showReview, confirm, victoryPrompt])
  const state = session.state
  const saveStatus = useSyncExternalStore(subscribeSaveStatus, getSaveStatus)

  // The score reads the LIVE session each scheduler tick — sessionRef stays
  // current across newRun(), so the music follows every run seamlessly.
  useEffect(() => {
    music.attach(() => sessionRef.current.state)
    return () => { music.detach() }
  }, [music])
  useEffect(() => sfx.listen(), [sfx])

  useRunCheckpoint(sessionRef, metaRef)

  // Engine events drive meta settlement and saves.
  useEffect(() => {
    let routineSaveTimer: number | undefined
    session.setOnEvents((events, s) => {
      sfx.handleEvents(events, (id) => s.towers.find((t) => t.id === id)?.spec)
      music.handleEvents(events)
      handleHaptics(events)
      // Screen-reader narration: major beats only, one polite message per
      // batch — a per-kill feed would drown the reader in a horde game.
      for (const e of events) {
        if (e.type === 'wave_started') {
          setReviewFocus(null)
          setSrMessage(`Wave ${e.wave} started — ${e.spawnCount} enemies${e.affix ? `, ${AFFIXES[e.affix].name} affix` : ''}.`)
        } else if (e.type === 'wave_cleared') {
          // Retire the combat/build cursor so the debrief is discoverable
          // immediately, even after placing several towers during the wave.
          setShopSelection(null)
          setAbilitySelection(null)
          setBuildOpen(false)
          setSrMessage(`Wave cleared. Spire at ${s.spireHp} of ${s.spireMaxHp} HP, ${s.gold} gold.`)
        } else if (e.type === 'enemy_reached_spire') {
          setSrMessage(`The Spire takes ${e.damage} damage — ${e.spireHp} HP left.`)
        } else if (e.type === 'victory_achieved') {
          setSrMessage('Victory — the cycle breaks. The Spire stands.')
        } else if (e.type === 'cataclysm_offered') {
          setSrMessage(
            `A Cataclysm strikes — choose your doom: ${e.options.map((c) => CATACLYSMS[c].name).join(' or ')}.`,
          )
        } else if (e.type === 'cataclysm_struck') {
          setSrMessage(`The world hardens: ${CATACLYSMS[e.cataclysm].name}.`)
        } else if (e.type === 'tower_jammed' && jamTaught.current !== s.seed && !session.replaying) {
          // Once a run: the counter is a button players may not connect to it.
          jamTaught.current = s.seed
          setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: 'A Sapper jammed a tower. Select the tower and overcharge it.' }))
        } else if (e.type === 'shrine_offered' && !session.replaying) {
          setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: `${SHRINE_GIFTS[e.gift].name}: select it on the field to hear its terms.` }))
        } else if (e.type === 'wave_called' && !session.replaying) {
          setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: `Wave ${e.wave} called early: +⛀${e.gold}.`, good: true }))
        } else if (e.type === 'peddler_arrived' && !session.replaying) {
          setSrMessage('A peddler has drawn up beside the road.')
        } else if (e.type === 'shrine_resolved') {
          const shrine = s.shrine
          const terms = shrine ? SHRINE_GIFTS[shrine.gift ?? 'coffer'].gift(shrine.wave) : ''
          const text = e.won ? `The shrine holds: ${terms}.` : 'The shrine went dark. The Spire is no worse for it.'
          setNotice((last) => ({ id: (last?.id ?? 0) + 1, text }))
        } else if (e.type === 'command_rejected' && !session.replaying) {
          const text = explainRejection(s, e.command, e.reason)
          if (text !== null) setNotice((last) => ({ id: (last?.id ?? 0) + 1, text }))
        } else if (e.type === 'run_ended') {
          setSrMessage(
            e.outcome === 'victory'
              ? `Run over: victory at wave ${e.wavesCleared}, ${e.sparks} sparks earned.`
              : `Run over: the Spire falls after wave ${e.wavesCleared}, ${e.sparks} sparks earned.`,
          )
        }
      }
      // A replay is a spectator: it must never settle meta again, prompt
      // for victory, or touch the save — the run already happened.
      if (session.whatIf && events.some((e) => e.type === 'wave_cleared') && s.wave === session.whatIf.wave) {
        const text = `Wave ${s.wave} held. That is how it could have gone.`
        setNotice((last) => ({ id: (last?.id ?? 0) + 1, text, good: true }))
        setSrMessage(text)
        sfx.contractMet()
      }
      if (session.apart) return
      let saveNeeded = false
      let routineSave = false
      if (events.some(e => e.type === 'enemy_killed')) {
        const earned = bankGuardianMilestones(metaRef.current, s)
        if (earned !== metaRef.current) {
          metaRef.current = earned
          setMeta(earned)
          saveNeeded = true
          setSrMessage('Guardian milestone earned. A new biome is permanently unlocked.')
        }
      }
      // A creature never met before is introduced once, one card at a time.
      for (const e of events) {
        if (e.type !== 'enemy_spawned' || !isNew(metFoesRef.current, e.enemy)) continue
        metFoesRef.current = new Set([...metFoesRef.current, e.enemy])
        setMetFoes(metFoesRef.current)
        saveMet(metFoesRef.current)
        setNewFoes((queue) => [...queue, e.enemy])
      }
      // A tower's third star earns it a name, announced once.
      if (events.some(e => e.type === 'enemy_killed' || e.type === 'wave_cleared')) {
        const names = s.towers.flatMap(t => { const name = towerName(s.seed, t); return name ? [[t.id, `Your ${TOWERS[t.type].name} has earned a name: ${name}`] as const] : [] })
        const seen = namedTowers.current
        const fresh = seen.seed === s.seed ? names.find(([id]) => !seen.ids.includes(id)) : undefined
        namedTowers.current = { seed: s.seed, ids: names.map(([id]) => id) }
        if (fresh) {
          setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: fresh[1], good: true }))
          setSrMessage(fresh[1])
          sfx.contractMet()
        }
      }
      // A contract met mid-run is worth a word the moment it happens.
      if (!s.seed.startsWith('daily-') && events.some(e => CONTRACT_EVENTS.has(e.type))) {
        const met = fulfilledContracts(metaRef.current, s)
        const known = contractsMet.current.seed === s.seed ? contractsMet.current.ids : []
        const fresh = met.find(c => !known.includes(c.id))
        contractsMet.current = { seed: s.seed, ids: met.map(c => c.id) }
        if (fresh) {
          const text = `Contract met: ${contractDef(fresh.id)?.name}, +✦${fresh.sparks} when the run ends`
          setNotice((last) => ({ id: (last?.id ?? 0) + 1, text, good: true }))
          setSrMessage(text)
          sfx.contractMet()
        }
      }
      for (const e of events) {
        if (e.type === 'run_ended') {
          keepBlueprint(s)
          if (s.stand) {
            const { meta: next, ...result } = settleStand(metaRef.current, s)
            metaRef.current = next
            setMeta(next)
            setStandResult({ id: s.stand, waves: s.wavesCleared, ...result })
          }
          const settled = s.stand ? settleRun(metaRef.current, s) : bankRunRef.current(s)
          setSummary(settled.summary)
          // Only a real defeat, watched live, gets the moment: giving up is
          // a decision already made.
          if (e.outcome === 'defeat' && !session.instant && events.some((x) => x.type === 'enemy_reached_spire')) setCollapsing(true)
          saveNeeded = true
        } else if (e.type === 'victory_achieved') {
          setVictoryPrompt(true)
          if (!session.instant) setTriumph(true)
          saveNeeded = true
        } else if (
          e.type === 'wave_started' ||
          e.type === 'wave_cleared' ||
          e.type === 'relic_chosen' ||
          e.type === 'tower_placed' ||
          e.type === 'tower_sold' ||
          e.type === 'tower_moved' ||
          e.type === 'rock_cleared' ||
          e.type === 'tower_upgraded'
        ) {
          routineSave = true
        }
      }
      if (saveNeeded) {
        window.clearTimeout(routineSaveTimer)
        persistSave({ version: 1, meta: metaRef.current, run: session.terminal ? null : s })
      } else if (routineSave) {
        // Build-phase edits come in bursts; serialising the whole run and
        // its recording on every click is main-thread work the player feels.
        // One trailing save covers the burst (pagehide still saves at once).
        window.clearTimeout(routineSaveTimer)
        routineSaveTimer = window.setTimeout(() => {
          const live = sessionRef.current
          if (live === session && !live.apart) persistSave({ version: 1, meta: metaRef.current, run: live.terminal ? null : live.state })
        }, 750)
      }
    })
    return () => {
      session.setOnEvents(null)
      window.clearTimeout(routineSaveTimer)
    }
  }, [session, sfx, music, setShopSelection])

  // Watch the last run: determinism makes the recorded command log a full
  // replay. The live (ended) session is parked and restored on exit.
  const liveSessionRef = useRef<GameSession | null>(null)
  const [watching, setWatching] = useState(false)
  const watchReplay = () => {
    const replay = sessionRef.current.replaySession()
    replay.setSpeed(2) // comfortable spectator pace; speed controls still work
    liveSessionRef.current = sessionRef.current
    sessionRef.current = replay
    setSession(replay)
    setWatching(true)
  }
  // Play on from a moment of a run, for practice: the run itself, its
  // rewards and its save stay as they are behind it.
  const practise = (next: GameSession | null) => {
    if (!next) return
    if (!sessionRef.current.apart) liveSessionRef.current = sessionRef.current
    sessionRef.current = next
    setSession(next)
    setWatching(false)
    setNotice(null)
    setShopSelection(null)
    setAbilitySelection(null)
    setSelectedTowerId(null)
    setShowPlan(false)
    setBeamMode(false)
    beamModeRef.current = false
    beamAimedRef.current = false
  }
  const exitReplay = () => {
    const live = liveSessionRef.current
    if (!live) return
    liveSessionRef.current = null
    sessionRef.current = live
    setSession(live)
    setWatching(false)
  }
  // A pasted v2 replay (from anyone) carries its own tick-0 state, so it
  // spectates without touching this account's meta or save.
  const watchImported = (text: string): boolean => {
    try {
      const data = parseRecording(text)
      if (!data) return false
      const replay = new GameSession(data.initial)
      replay.replayScript = data.log.map((c) => ({ tick: c.tick, command: c.command }))
      replay.replayEndTick = data.endTick
      replay.setSpeed(2)
      if (!sessionRef.current.apart) liveSessionRef.current = sessionRef.current
      sessionRef.current = replay
      setSession(replay)
      setWatching(true)
      setShowSettings(false)
      return true
    } catch {
      return false
    }
  }

  // A ?replay= deep link spectates on arrival, once the app is mounted.
  const linkReplayDoneRef = useRef(false)
  useEffect(() => {
    if (linkReplayDoneRef.current || !boot.linkReplay) return
    linkReplayDoneRef.current = true
    void gunzipBase64Url(boot.linkReplay).then((text) => {
      if (text) watchImported(text)
    })
  })

  // A finished run pays out here, and only here: the day's record if it was a
  // daily, then Sparks, records and achievements.
  const bankRun = (s: RunState) => {
    const dailyDate = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(s.seed)?.[1]
    if (dailyDate) {
      // The daily's own date, not the clock's: a run started before
      // UTC midnight and finished after it still counts for its day.
      const today = dailyDate
      saveDailyResult(today, s.wavesCleared, s.victoryClaimed)
      const yesterday = new Date(Date.parse(dailyDate) - 86_400_000).toISOString().slice(0, 10)
      const raw = loadDailyRaw()
      // Streak: today extends yesterday's chain; a gap resets to 1.
      const streak =
        raw?.date === today ? (raw.streak ?? 1) : raw?.date === yesterday ? (raw.streak ?? 1) + 1 : 1
      const prior = loadDailyBest()
      if (!prior || s.wavesCleared > prior.waves) {
        const best = { date: today, waves: s.wavesCleared, streak }
        try {
          localStorage.setItem('spirefall-daily', JSON.stringify(best))
        } catch {
          // unsaved is fine
        }
        setDailyBest(best)
      }
    }
    const settled = settleRun(metaRef.current, s)
    metaRef.current = settled.meta
    setMeta(settled.meta)
    return settled
  }
  const bankRunRef = useRef(bankRun)

  // The daily and the stands are played while your own run waits. An earlier
  // attempt at the daily ends there and is paid.
  const setAside = () => {
    const live = liveSessionRef.current ?? sessionRef.current
    if (live.apart || live.terminal) return
    if (canWait(live.state)) setWaiting(parkRun(metaRef.current, live.state, live.recording()))
    else if (!live.state.stand && live.state.wave > 0) bankRun(step(live.state, [{ type: 'abandon_run' }]).state)
  }
  const startStand = (id: StandId) => {
    setAside()
    setShowStands(false)
    launchRun(createRun(metaRef.current, standSeed(id)))
  }
  const startDaily = () => {
    setAside()
    setShowDaily(false)
    beginNextRun(dailySeed())
  }

  const launchRun = (run: RunState, recording?: Recording) => {
    const next = new GameSession(run, recording)
    // Update the ref synchronously: the dev harness (window.__harness) reads
    // sessionRef and may be driven immediately after newRun() returns —
    // waiting for React's post-commit effect would race it onto the old session.
    sessionRef.current = next
    setSession(next)
    // Starting a run from a replay leaves the replay: the parked session is
    // finished, and the new run's dialogs must not stay hidden.
    liveSessionRef.current = null
    setWatching(false)
    setSummary(null)
    setStandResult(null)
    setCollapsing(false)
    setNewFoes([])
    setVictoryPrompt(false)
    setShopSelection(null)
    setAbilitySelection(null)
    setSelectedTowerId(null)
    setShowTree(false)
    setShowPlan(false)
    beamModeRef.current = false
    beamAimedRef.current = false
    setBeamMode(false)
    persistSave({ version: 1, meta: metaRef.current, run })
  }

  const beginNextRun = (seed?: string) => {
    // A run set aside is picked up before a new one is begun.
    const back = seed === undefined ? parkedRun() : null
    if (back) {
      launchRun(back.run, back.recording)
      forgetParked()
      setWaiting(false)
      return
    }
    // Daily runs always play the seed's rolled map — the whole point is that
    // everyone faces the same battlefield.
    const isDaily = seed === dailySeed()
    const pref = mapPrefRef.current
    const biomeOverride = !isDaily && pref !== 'random' ? (pref as BiomeId) : undefined
    const trials = !isDaily
      ? trialPrefRef.current.split(',').filter((t): t is TrialId => Object.prototype.hasOwnProperty.call(TRIALS, t))
      : []
    launchRun(createRun(metaRef.current, seed ?? newSeed(metaRef.current.runs), biomeOverride, trials))
  }

  // Rematch: the exact battlefield the ended run fought — same seed, same
  // biome, same trials — ignoring the Next Run pickers. Meta still applies,
  // so a rematch after spending sparks IS the rogue-lite promise: same
  // wall, stronger you.
  const beginRematch = (s: RunSummary) => {
    launchRun(createRun(metaRef.current, s.seed, s.biome, s.trials, s.crucible))
  }

  // Every meta change lands the same way: the ref (read by callbacks), the
  // React state (rendered), and the save — with the live run, if one is on.
  const commitMeta = (next: MetaState) => {
    metaRef.current = next
    setMeta(next)
    // While a replay plays, the run to keep is the one parked behind it.
    const live = liveSessionRef.current ?? sessionRef.current
    persistSave({ version: 1, meta: next, run: live.terminal ? null : live.state })
  }

  const chooseCrucible = (rank: number) => commitMeta(setCrucibleRank(metaRef.current, rank))

  const buyMeta = (id: MetaUpgradeId) => {
    const result = buyMetaUpgrade(metaRef.current, id)
    if (result.ok) commitMeta(result.meta)
  }

  const respec = (id: MetaUpgradeId) => {
    const live = sessionRef.current
    if (live.apart || (!live.terminal && (live.state.wave > 0 || live.state.towers.length > 0))) return
    const result = respecKeystone(metaRef.current, id)
    if (result.ok) commitMeta(result.meta)
  }

  const swapStandingContract = (id: string) => {
    const result = swapContract(metaRef.current, id)
    if (result.ok) commitMeta(result.meta)
  }

  const buyEmber = (id: EmberUpgradeId) => {
    const result = buyEmberUpgrade(metaRef.current, id)
    if (result.ok) commitMeta(result.meta)
  }

  const doAscend = () => {
    if (!canAscend(metaRef.current)) return
    const gain = emberGainOnAscend(metaRef.current)
    const kept = ascensionSparksKept(metaRef.current)
    askConfirm(`Ascend for ❖ ${gain}? Spark stat upgrades and banked Sparks burn; ✦${kept} of them return as a head start. Tower and ability unlocks, the Crucible ladder and Ember upgrades remain.`, () => {
      music.ascendMotif() // the burning of the tree deserves its six notes
      commitMeta(ascend(metaRef.current))
    })
  }

  const beginNextRunRef = useRef(beginNextRun)
  const buyMetaRef = useRef(buyMeta)
  useEffect(() => { beginNextRunRef.current = beginNextRun; buyMetaRef.current = buyMeta })

  // Dev/test harness on window.__game / window.__harness.
  useEffect(() => {
    installHarness({
      getSession: () => sessionRef.current,
      getMeta: () => metaRef.current,
      audioState: () => sfx.currentContext()?.state ?? 'none',
      audioLive: () => sfx.live,
      newRun: (seed) => beginNextRunRef.current(seed),
      buyMeta: (id) => buyMetaRef.current(id),
      reset: () => {
        clearSave()
        window.location.reload()
      },
    })

  }, [sfx])

  const toggleBeam = (on: boolean) => {
    beamModeRef.current = on
    beamAimedRef.current = false
    setBeamMode(on)
    if (on) {
      const st = sessionRef.current.state
      const map = getRunMap(st)
      const at = hoverRef.current ? cellCenter(hoverRef.current) : { x: (map.width * 1000) / 2, y: (map.height * 1000) / 2 }
      sessionRef.current.dispatch({ type: 'set_beam', target: at })
    } else {
      sessionRef.current.dispatch({ type: 'set_beam', target: null })
    }
  }

  // A tower that has earned a name does not go on a slip of the thumb: the
  // first press asks, a second within a few seconds sells.
  const [sellAsked, setSellAsked] = useState<number | null>(null)
  useEffect(() => {
    if (sellAsked === null) return
    const timer = window.setTimeout(() => setSellAsked(null), 4000)
    return () => window.clearTimeout(timer)
  }, [sellAsked])
  const sell = (id: number) => {
    const tower = state.towers.find((t) => t.id === id)
    const name = tower && towerName(state.seed, tower)
    if (name && sellAsked !== id && !session.replaying) {
      setSellAsked(id)
      setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: `${name} has ${tower.kills.toLocaleString()} kills. Sell again to part with it.` }))
      return
    }
    setSellAsked(null)
    session.dispatch({ type: 'sell_tower', id })
    setSelectedTowerId(null)
  }

  // The last layout on this same battlefield, offered between waves.
  const [planless, setPlanless] = useState<GameSession | null>(null) // the session whose plan was waved away
  const blueprint = useMemo(() => blueprintFor(session.state), [session])
  const planned = watching || summary || planless === session || state.phase !== 'build' ? [] : stillPlanned(blueprint, state)
  const buildPlan = () => {
    for (const p of affordablePlan(planned, state.gold)) session.dispatch({ type: 'place_tower', tower: p.type, cell: p.cell })
  }
  const carried = state.phase === 'build' && !watching && !summary ? state.towers.find((t) => t.id === moving) : undefined
  const inHand = shopSelection !== null || carried !== undefined
  const handleCellClick = (cell: CellPos) => {
    // Touch taps arrive with a synthetic hover that no mouseleave ever
    // clears — reset it on every tap so tooltips can't stick on mobile.
    setHoveredTowerId(null)
    if (abilitySelection) {
      session.dispatch({ type: 'cast_ability', ability: abilitySelection, cell })
      setAbilitySelection(null)
      return
    }
    const live = sessionRef.current.state
    const tower = live.towers.find((t) => sameCell(t.cell, cell))
    if (carried) {
      if (tower) {
        setMoving(null)
        setSelectedTowerId(tower.id)
        return
      }
      session.dispatch({ type: 'move_tower', id: carried.id, cell })
      const hold = placementPreview(live, carried.type, cell, carried)
      if (hold.ok && hold.affordable) setMoving(null)
      return
    }
    if (shopSelection) {
      // Clicking an existing tower while armed inspects it instead of
      // uselessly attempting a placement on an occupied cell.
      if (tower) {
        setShopSelection(null)
        setSelectedTowerId(tower.id)
        return
      }
      session.dispatch({ type: 'place_tower', tower: shopSelection, cell })
      return // stay armed for multi-placement
    }
    // Beam mode: every tap/click on the field aims the ray. Predictable on
    // touch — nothing underneath can steal the tap while the beam is yours.
    if (beamModeRef.current) {
      session.dispatch({ type: 'set_beam', target: cellCenter(cell) })
      return
    }
    // Execute window: mid-wave, unarmed, clicking a cell holding a wounded
    // enemy finishes it (the render marks them with a gold ring while the
    // blade is ready). Towers still win the click if one shares the cell.
    if (!tower && live.phase === 'wave' && live.executeCd === 0) {
      const wounded = live.enemies
        .filter(
          (e) =>
            e.hp > 0 &&
            !e.phased &&
            e.hp * 100 <= e.maxHp * EXECUTE_THRESHOLD_PCT &&
            (e.pos.x - (cell.cx * 1000 + 500)) ** 2 + (e.pos.y - (cell.cy * 1000 + 500)) ** 2 <= 1200 ** 2,
        )
        .sort((a, b) => a.hp - b.hp)[0]
      if (wounded) {
        session.dispatch({ type: 'execute_enemy', id: wounded.id })
        return
      }
    }
    // The shrine answers for itself: its terms are in the plan.
    if (!tower && live.phase === 'build' && live.shrine?.status === 'offered' && sameCell(live.shrine.cell, cell)) setShowPlan('shrine')
    if (!tower && live.peddler && sameCell(live.peddler.cell, cell)) setShowPlan('peddler')
    setSelectedTowerId(tower ? tower.id : null)
    // A faint tower from last time's layout is one click from standing again.
    const ghost = tower ? undefined : planned.find((p) => sameCell(p.cell, cell))
    if (ghost) session.dispatch({ type: 'place_tower', tower: ghost.type, cell })
    const loose = !tower && canOfferClearing(live, cell)
    // By key or controller, a second press on the same rock pays for it.
    if (loose && cursorRef.current && rockCell && sameCell(rockCell, cell)) clearRock()
    else setRockCell(loose ? cell : null)
  }
  const clearRock = () => {
    if (rockCell) session.dispatch({ type: 'clear_rock', cell: rockCell })
    setRockCell(null)
  }

  // Keyboard aiming reads live state through refs — the keydown listener's
  // closure would otherwise capture a stale first-render handler.
  const handleCellClickRef = useRef(handleCellClick)
  const toggleBeamRef = useRef(toggleBeam)
  useEffect(() => {
    handleCellClickRef.current = handleCellClick
    toggleBeamRef.current = toggleBeam
  })

  // Auto-advance: with the toggle on, the build phase sends the next wave
  // after a short beat — unless something needs the player (relic offer,
  // victory prompt, run over).
  const autoStart = uiSettings.autoStart
  useEffect(() => {
    if (!autoStart || summary || victoryPrompt || showTree || showSettings || showStats || showCodex !== false || showDaily || showStands !== false || showChronicle || showPlan || showMenu || showReview || confirm) return
    // A pending relic or cataclysm choice pauses the conveyor — firing
    // start_wave into the gate would just spam rejections into the log.
    if (state.phase !== 'build' || state.relicOffer !== null || state.cataclysmOffer !== null) return
    const timer = setTimeout(() => {
      const s = sessionRef.current.state
      if (s.phase === 'build' && s.relicOffer === null && s.cataclysmOffer === null)
        sessionRef.current.dispatch({ type: 'start_wave' })
    }, 1200)
    return () => clearTimeout(timer)
  }, [autoStart, state.phase, state.relicOffer, state.cataclysmOffer, state.wave, summary, victoryPrompt, showTree, showSettings, showStats, showCodex, showDaily, showStands, showChronicle, showPlan, showMenu, showReview, confirm])

  useGameKeyboard({setRockCell, sell, armed: inHand || abilitySelection !== null || rockCell !== null, summary: collapsing ? null : summary, sfx, sessionRef, beginNextRunRef, handleCellClickRef, hoverRef, cursorRef, keyboardEnemyRef, beamModeRef, toggleBeamRef, selectedTowerIdRef, setShopSelection, setAbilitySelection, setSelectedTowerId, setShowTree, setShowSettings, setShowStats, setShowCodex, setShowDaily, setShowChronicle, setShowPlan, setShowMenu, setShowReview, setCodexFocus, setConfirm, setSrMessage, setMuted, setFocusedEnemyId})

  useGamepad({
    sessionRef, hoverRef, shopSelection, setRockCell, setShopSelection, setAbilitySelection, setSelectedTowerId,
    onConnect: () => setNotice({ id: Date.now(), text: 'Controller ready: stick to move, RB to pick a tower, A to build, X to send the wave. All buttons are in Settings.', good: true }),
  })

  const offerRock = rockCell !== null && !inHand && !abilitySelection && !watching && !summary && canOfferClearing(state, rockCell)
  const renderUi: RenderUiState = {
    reviewCell: reviewFocus,
    markCell: offerRock ? rockCell : null,
    planned,
    get cursor() {
      return cursorRef.current
    },
    get hoverCell() {
      return hoverRef.current
    },
    selectedTowerId,
    shopSelection,
    moving: carried?.id ?? null,
    abilitySelection,
    focusedEnemyId,
    guideCells: !hintsDismissed && !state.stand && meta.runs === 0 && !summary && !abilitySelection && state.wave === 0 && state.towers.length < 2 ? firstSpots(state) : undefined,
  }

  const selectedTower = selectedTowerId !== null ? state.towers.find((t) => t.id === selectedTowerId) : undefined
  const hoveredTower = hoveredTowerId !== null ? state.towers.find((t) => t.id === hoveredTowerId) : undefined
  const focusedEnemy = state.enemies.find((e) => e.id === focusedEnemyId)
  const trophies = trophyNames(state)
  const hpPct = Math.round((state.spireHp / state.spireMaxHp) * 100)

  // Repair is a gold trade, not a freebie — surface exactly what a click buys.
  const repairPerHp = repairCostPerHp(state.wave)
  const repairHp = Math.min(REPAIR_MAX_PER_CAST, state.spireMaxHp - state.spireHp, Math.floor(state.gold / repairPerHp))
  // Emberbound Crews raises the mid-wave cap — the button must count the
  // run's REAL budget, not the base constant.
  const repairCap = REPAIR_CASTS_PER_WAVE + state.mods.repairCasts
  const repairsExhausted = state.phase === 'wave' && state.repairsThisWave >= repairCap

  const early = !watching && !summary && canCallEarly(state)
  // Scouting report: deterministic preview of what start_wave will field.
  // Blackout trial: the report exists (the engine still computes it — bots
  // and replays are unaffected) but the UI refuses to show it.
  const blackout = state.trials.includes('blackout')
  const preview = state.phase === 'build' && !summary && !blackout ? previewNextWave(state) : null
  const cataclysmIn = summary ? null : wavesUntilCataclysm(state)

  // First-run onboarding: three contextual hints, gone forever once a run
  // ends (or the player dismisses them).
  let hint: string | null = null
  if (!hintsDismissed && meta.runs === 0 && !summary) {
    if (state.wave === 0 && state.towers.length < 2) {
      hint = 'Build on the marked cells beside the road. Start with Arrow + Cannon, then add Frost.'
    } else if (state.wave === 1 && state.phase === 'wave' && state.towers.length === 0) {
      hint = 'Nothing guards the road. You can still build while they march: pick Arrow, then a cell beside the path.'
    } else if (state.wave === 0 && state.phase === 'build') {
      hint = `${touch ? 'Send the wave when you are ready.' : 'Send the wave with Space.'} Guard the final approach: leaks damage the Spire.`
    } else if (state.wave === 1 && state.phase === 'build') {
      hint = 'Check the wave report before spending gold. Upgrade coverage where enemies escaped.'
    } else if (state.wave === 2 && state.phase === 'wave') {
      // Meteor and Frost Nova sit charged from run one — the footer buttons
      // players most often never discover on their own.
      hint = `Meteor${touch ? '' : ' (Q)'} and Frost Nova${touch ? '' : ' (W)'} are ready. Aim them at the toughest pack.`
    }
  }
  const dismissHints = () => {
    setHintsDismissed(true)
    try {
      localStorage.setItem('spirefall-hints-done', '1')
    } catch {
      // fine unsaved
    }
  }

  // Wave boons: a decision every thirty seconds, never a gate. The strip
  // STAYS MOUNTED through build and wave at a fixed height, because appearing
  // and vanishing per phase would shift the playfield every single wave. Wide
  // screens keep it beside the board, whose height is the scarcer room.
  const blessing = (
    <div className={`boon-strip${wideColumn ? ' beside' : ''}${state.activeBoon !== null ? ' active' : ''}`}>
      {state.phase === 'build' && state.boonOffer !== null ? (
        <span className="boon-row" data-testid="boon-offer">
          <span className="boon-label">Blessing for wave {state.wave + 1}</span>
          {state.boonOffer.map((b) => (
            <button
              key={b}
              className="ghost-btn boon-btn"
              data-testid={`boon-${b}`}
              title={BOONS[b].description}
              onClick={() => session.dispatch({ type: 'choose_boon', boon: b })}
            >
              <BoonMark id={b} />
              {BOONS[b].name} <span className="boon-effect">{BOONS[b].effect}</span>
            </button>
          ))}
          <span className="boon-skip">or start the wave without one</span>
        </span>
      ) : state.activeBoon !== null ? (
        <span data-testid="boon-active" title={BOONS[state.activeBoon].description}>
          <BoonMark id={state.activeBoon} /> {BOONS[state.activeBoon].name} — {BOONS[state.activeBoon].description}
        </span>
      ) : (
        <span className="boon-skip">{state.phase === 'wave' && !state.stand ? 'no blessing this wave' : ' '}</span>
      )}
    </div>
  )

  const scouting = <>
      {!hintsDismissed && !state.stand && meta.runs === 0 && (
        <div className="hint-banner" data-testid="hint">
          <span>{hint ?? (`${(state.rulesVersion ?? 4) >= 5 ? 'Bounty banks automatically.' : 'Sweep coins for gold.'} ${touch ? 'Tap Beam, then the board, to aim it; tap a tower to overcharge it.' : 'B aims the beam; O overcharges a tower.'}`)}</span>
          <button className="panel-close hint-close" aria-label="Dismiss hints" onClick={dismissHints}>
            ✕
          </button>
        </div>
      )}
      {/* The strip stays mounted through the wave (as a live status line) and
          past the run's end — unmounting it moves the playfield. */}
      <WavePreview
        state={state}
        preview={preview}
        blackout={blackout}
        unmet={(type) => isNew(metFoes, type)}
        onFocusEnemy={(type) => {
          setCodexFocus(type)
          setShowCodex(true)
        }}
      />

      {!wideColumn && blessing}
  </>

  return (
    <div className={`app phase-${state.phase}${buildOpen ? ' build-open' : ''}${selectedTower ? ' inspecting' : ''}`}>
      {watching && (
        <div className="replay-banner" data-testid="replay-banner">
          <span>
            ▶ REPLAY · wave {state.wave}
            {session.terminal ? ` · over — ${state.phase === 'victory' ? 'the Spire stood' : 'the Spire fell'}` : ''} —
            speed controls work; inputs don't.
          </span>
          <label>Replay position <input aria-label="Replay position" type="range" min={session.initial.tick} max={Math.max(session.initial.tick + 1, Number.isFinite(session.replayEndTick) ? session.replayEndTick : state.tick)} value={state.tick} onChange={e => { void session.seek(Number(e.target.value)) }} /></label>
          <span>{session.seeking ? 'Seeking…' : `${Math.floor(state.tick / 30)}s`} {session.initial.tick > 0 && '(checkpoint recording)'}</span>
          <div className="replay-checkpoints">{session.checkpoints.filter(c => c.wave > 0).map(c => <button key={c.tick} className="ghost-btn" onClick={() => { void session.seek(c.tick) }}>Wave {c.wave}</button>)}</div>
          <button className="ghost-btn" data-testid="take-over" disabled={session.seeking || session.terminal} title="Play on from this moment yourself. Practice: it pays nothing and changes nothing." onClick={() => practise(session.takeOver())}>
            Take over here
          </button>
          <button className="ghost-btn" data-testid="exit-replay" onClick={exitReplay}>
            Exit replay
          </button>
        </div>
      )}
      {session.whatIf && (
        <div className="replay-banner" data-testid="what-if-banner">
          <span>
            {session.terminal
              ? `The Spire falls again, on wave ${state.wave}.`
              : `PRACTICE from wave ${session.whatIf.wave}. Nothing here is paid or kept.`}
          </span>
          <button className="ghost-btn" data-testid="what-if-again" onClick={() => practise(session.tryAgain())}>Start over</button>
          <button className="ghost-btn" data-testid="what-if-leave" onClick={exitReplay}>Leave practice</button>
        </div>
      )}
      <header className="hud">
        <div className="hud-title">
          SPIREFALL
          <span className="hud-wave" data-testid="wave-label">
            {state.victoryClaimed && !state.stand ? `Wave ${state.wave} · ENDLESS` : `Wave ${state.wave}/${state.stand ? STANDS[state.stand].waves.length : VICTORY_WAVE}`}
            {' · '}
            {state.stand ? STANDS[state.stand].name : BIOMES[state.biome].name}
            {state.decree && <span className="head-decree" title={DECREES[state.decree].rule}> · {DECREES[state.decree].name}</span>}
          </span>
        </div>
        <div className="hud-spire" title={`Spire ${state.spireHp}/${state.spireMaxHp}${trophies.length ? `. Felled this run, their shields on its walls: ${trophies.join(', ')}` : ''}`}>
          <div
            className="hp-bar"
            role="progressbar"
            aria-label="Spire health"
            aria-valuenow={state.spireHp}
            aria-valuemin={0}
            aria-valuemax={state.spireMaxHp}
          >
            <div className="hp-fill" style={{ width: `${hpPct}%` }} />
          </div>
          <span data-testid="spire-hp">
            {state.spireHp}/{state.spireMaxHp}
          </span>
          {/* Always mounted: an appearing/vanishing button re-wraps the
              header and shoves the playfield (visible on tablet portrait). */}
          
        </div>
        <span className="hud-gold" data-testid="gold">⛀ {state.gold}</span>
        <button className="ghost-btn" data-testid="open-menu" aria-haspopup="dialog" onClick={() => setShowMenu(true)}>Menu{news && <i className="news-dot" role="img" aria-label="Something new" />}</button>
      </header>

      {/* Invisible narrator: screen readers hear the run's major beats. */}
      <div className="sr-only" role="status" aria-live="polite" data-testid="sr-status">
        {srMessage}
      </div>
      {saveStatus && <p role="status" className="save-warning">{saveStatus}</p>}
      <div className="play-layout">
      <section className="battlefield-column" aria-label="Battlefield and wave planning">
      {!compactLandscape && scouting}
      {!selectedTower && <SideBrief place="board" state={state} tower={shopSelection ?? shopHover} enemy={focusedEnemy} preview={preview} />}
      {!wideColumn && !selectedTower && !session.apart && <ContractBoard meta={meta} run={state} />}
        <div className="battlefield-space">
      <main className={`board${inHand || abilitySelection ? ' placing' : ''}`}>
        <GameCanvas
          onObserve={(state, identity) => sfx.observe(state, identity)}
          session={session}
          ui={renderUi}
          armed={inHand || abilitySelection !== null}
          beamAim={beamMode}
          dragCollect={state.phase === 'wave' || state.coins.length > 0}
          onCellClick={handleCellClick}
          onHover={(c) => {
            const prev = hoverRef.current
            keyboardEnemyRef.current = null
            cursorRef.current = false
            hoverRef.current = c
            // In beam mode the ray follows the cursor (or a touch drag).
            // One command per cell entered: every command is logged and saved.
            if (beamModeRef.current && c && (!prev || !sameCell(c, prev) || !beamAimedRef.current)) {
              beamAimedRef.current = true
              sessionRef.current.dispatch({ type: 'set_beam', target: cellCenter(c) })
            }
            // The pointer IS the coin collector: entering a new cell moves
            // it, leaving the board parks it away (coins wait, then expire).
            if ((c === null) !== (prev === null) || (c && prev && !sameCell(c, prev))) {
              sessionRef.current.dispatch({ type: 'set_collect', at: c ? cellCenter(c) : null })
            }
            const tower = c ? sessionRef.current.state.towers.find((t) => sameCell(t.cell, c)) : undefined
            const near = c && !tower ? enemyNear(sessionRef.current.state, cellCenter(c)) : undefined
            setFocusedEnemyId(near?.id ?? null)
            setHoveredTowerId((cur) => (tower ? tower.id : null) === cur ? cur : (tower ? tower.id : null))
          }}
        />
        {newFoes[0] && !summary && !watching && <NewFoe key={newFoes[0]} type={newFoes[0]} low={!roadRunsLow(state)} onDone={nextFoe} />}
        {notice && !summary && <p key={notice.id} className={`board-notice${notice.good ? ' good' : ''}${roadRunsLow(state) ? ' high' : ''}`} role="status" data-testid="board-notice">{notice.text}</p>}
        {session.speed === 0 && !notice && !watching && !summary && <p className="paused-chip" data-testid="paused-chip">Paused. You can still build and give orders.</p>}
        {!inHand && !abilitySelection && <BoardStrip state={state} planned={planned.length} canBuildPlan={affordablePlan(planned, state.gold).length > 0} onBuildPlan={buildPlan} onDropPlan={() => { forgetBlueprint(state); setPlanless(session) }} vow={vowOpen(state) && meta.runs > 0 && !watching} watching={watching}
          onPlan={() => setShowPlan(true)} onPeddler={() => setShowPlan('peddler')} onReview={() => setShowReview(true)} />}
        {hoveredTower && !inHand && hoveredTower.id !== selectedTowerId && (
          <TowerTooltip state={state} tower={hoveredTower} />
        )}
        {offerRock && rockCell && <ClearRock state={state} cell={rockCell} onClear={clearRock} onClose={() => setRockCell(null)} />}
      </main>
      </div>

      <div className="run-context command-dock" aria-label="Run controls">
<button
            className={`primary-btn btn-wave${early ? ' call-early' : ''}`}
            onClick={() => session.dispatch({ type: early ? 'call_wave' : 'start_wave' })}
            data-testid="start-wave"
            disabled={state.phase !== 'build' && !early}
            title={
              state.phase === 'build'
                ? 'Start the next wave (Space)'
                : early
                  ? `Send wave ${state.wave + 1} now, onto the heels of this one, for ${earlyGold(state)} extra gold (N). You give up the pause to build.`
                  : 'The wave is live — the next one starts once it clears'
            }
          >
            {early ? <>Call wave {state.wave + 1} <small>+⛀{earlyGold(state)}</small></> : state.phase === 'wave' ? 'Wave live' : lastWaveNext(state) ? 'Send last wave' : `Send wave ${state.wave + 1}`}
          </button>        <button className="ghost-btn" data-testid="pause-game" aria-label={session.speed === 0 ? 'Resume' : 'Pause'} onClick={() => session.setSpeed(session.speed === 0 ? 1 : 0)}>{session.speed === 0 ? '▶' : 'Ⅱ'}</button>
        <select data-testid="game-speed" aria-label="Game speed" value={session.speed} onChange={e => session.setSpeed(Number(e.target.value))}>{SPEEDS.map(n => <option key={n} value={n}>{n ? `${n}×` : 'Paused'}</option>)}</select>
        <button className="ghost-btn build-toggle" data-testid="toggle-build" aria-expanded={buildOpen} onClick={() => { setBuildOpen(v => !v); setSelectedTowerId(null); setShopSelection(null) }}>Build</button>
        <button className={`ghost-btn${(state.phase === 'build' && !state.doctrine && !state.stand && state.wave >= 2) || state.assaultOffer ? ' primary-btn' : ''}`} data-testid="open-plan" onClick={() => { if (state.stand) setShowStands(true); else setShowPlan(true) }}
          aria-label={state.stand ? 'The stars of this stand' : state.assaultOffer ? 'Choose the next assault' : !state.doctrine && !state.stand && state.wave >= 2 && state.phase === 'build' ? 'Choose a build doctrine' : 'Build and objectives'}>{state.stand ? 'Stars' : 'Plan'}{state.assaultOffer || (!state.doctrine && !state.stand && state.wave >= 2 && state.phase === 'build') ? ' !' : ''}</button>
      </div>
      </section>
      <section className="control-column" aria-label="Defense controls">
      {compactLandscape && scouting}
      <div className="construction-panel">
        <button className="ghost-btn construction-close" data-testid="close-build" onClick={() => setBuildOpen(false)}>Close build ×</button>
        {selectedTower && (
          <aside className="tower-panel" data-testid="tower-panel">
            <button
              className="panel-close"
              data-testid="close-tower-panel"
              aria-label="Close tower details"
              onClick={() => setSelectedTowerId(null)}
            >
              ✕
            </button>
            <div className="tower-panel-info">
            <TowerCard state={state} tower={selectedTower} waves={(meta.towerWaves?.[selectedTower.type] ?? 0) + (state.wavesByTower?.[selectedTower.type] ?? 0)} onSpecialize={(spec) => session.dispatch({ type: 'specialize_tower', id: selectedTower.id, spec })} />
            {warSupply(state) > 0 && !TOWERS[selectedTower.type].support && <button className="ghost-btn" data-testid="requisition"
              disabled={state.phase !== 'wave' || selectedTower.overcharged}
              onClick={() => session.dispatch({ type: 'requisition', id: selectedTower.id })}>Requisition · {warSupply(state)} crates</button>}
            </div>
            {state.doctrine === 'storm' && selectedTower.type === 'tesla' && <p className="doctrine-meter">Network: {stormNetwork(state, selectedTower).length} Teslas · discharge {stormNetwork(state, selectedTower)[0]?.stormCharge ?? 0}/6</p>}
            {state.doctrine === 'siege' && ['sniper','lance'].includes(selectedTower.type) && <p className="doctrine-meter">Held aim: {Math.floor((selectedTower.siegeAim ?? 0) * 100 / 45)}% · next aimed hit +40%</p>}
            {state.doctrine === 'shatter' && <p className="doctrine-meter">Frost stores up to 3 crystals; heavy hits consume them.</p>}
            <div className="tower-panel-actions">
            <label>
              Target:{' '}
              <select
                value={selectedTower.targeting}
                onChange={(e) =>
                  session.dispatch({
                    type: 'set_targeting',
                    id: selectedTower.id,
                    targeting: e.target.value as Targeting,
                  })
                }
              >
                {TARGETING_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t[0]!.toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            {selectedTower.tier < 3 ? (
              <>
              <p className="upgrade-preview" data-testid="upgrade-preview">
                Next: {upgradeDelta(selectedTower.type, selectedTower.tier as 1 | 2)}
              </p>
              <button
                className="primary-btn"
                data-testid="upgrade-tower"
                disabled={state.gold < towerTier(selectedTower.type, (selectedTower.tier + 1) as 2 | 3).cost}
                onClick={() => session.dispatch({ type: 'upgrade_tower', id: selectedTower.id })}
              >
                Upgrade (⛀ {towerTier(selectedTower.type, (selectedTower.tier + 1) as 2 | 3).cost}){' '}
                <kbd className="key-hint">{(settings.keyBindings.u ?? 'u').toUpperCase()}</kbd>
              </button>
              </>
            ) : (
              <>

              <HoldButton
                className="primary-btn"
                data-testid="upgrade-tower"
                title={`+${ENHANCE_DAMAGE_PCT}% damage each time. Hold to keep going`}
                disabled={state.gold < enhanceCost(selectedTower.type, selectedTower.enhance)}
                onAct={() => session.dispatch({ type: 'upgrade_tower', id: selectedTower.id })}
              >
                Enhance (⛀ {enhanceCost(selectedTower.type, selectedTower.enhance)}) <kbd className="key-hint">{(settings.keyBindings.u ?? 'u').toUpperCase()}</kbd>
              </HoldButton>
              </>
            )}
            {!TOWERS[selectedTower.type].support && (
              <button
                className={`ghost-btn overcharge-btn${selectedTower.overcharged ? ' armed' : ''}`}
                data-testid="overcharge-tower"
                title={`Spend one shared command charge for a ×${OVERCHARGE_DAMAGE_PCT / 100} shot. Save charges for priority targets.`}
                disabled={selectedTower.overcharged === true || (selectedTower.overchargeCd ?? 0) > 0 || (state.commandCharges ?? 3) === 0}
                onClick={() => session.dispatch({ type: 'overcharge_tower', id: selectedTower.id })}
              >
                ⚡{' '}
                {selectedTower.overcharged
                  ? `Overcharged — next shot ×${OVERCHARGE_DAMAGE_PCT / 100}`
                  : (selectedTower.overchargeCd ?? 0) > 0
                    ? `Recharging ${Math.ceil((selectedTower.overchargeCd ?? 0) / 30)}s`
                    : 'Overcharge'}{' '}
                <kbd className="key-hint">{(settings.keyBindings.o ?? 'o').toUpperCase()}</kbd>
              </button>
            )}
            <button
              className="ghost-btn"
              data-testid="move-tower"
              title="Between waves: cart it to another cell as it is, with its path, enhancements, stars and name"
              disabled={state.phase !== 'build' || watching || state.gold < moveCost(state, selectedTower)}
              onClick={() => {
                setShopSelection(null)
                setAbilitySelection(null)
                setMoving(selectedTower.id)
                setSelectedTowerId(null)
              }}
            >
              {state.phase === 'build' ? `Move (${moveCost(state, selectedTower) > 0 ? `⛀ ${moveCost(state, selectedTower)}` : 'free'})` : 'Move between waves'}
            </button>
            <button
              className="ghost-btn"
              data-testid="sell-tower"
              title={
                sellRefundPct(state, selectedTower) === 100
                  ? 'Full refund of build and tier costs'
                  : `Towers that have acted refund ${SELL_REFUND_PCT}% of build and tier costs. Specialization and enhancement gold is not returned`
              }
              onClick={() => {
                sell(selectedTower.id)
              }}
            >
              {sellAsked === selectedTower.id ? 'Sell it?' : 'Sell'} (⛀{' '}
              {Math.floor(
                (towerInvested(selectedTower.type, selectedTower.tier) * sellRefundPct(state, selectedTower)) /
                  100,
              )}
              {sellRefundPct(state, selectedTower) === 100 && ' · full refund'}) <kbd className="key-hint">{(settings.keyBindings.x ?? 'x').toUpperCase()}</kbd>
            </button>
            </div>
          </aside>
        )}
      <footer className="shop">
        <div className="shop-towers">
          {TOWER_KEYS.map((type, i) => {
            const unlocked = state.availableTowers.includes(type)
            const cost = towerTier(type, 1).cost
            const affordable = state.gold >= cost
            return (
              <button
                key={type}
                className={`shop-card${shopSelection === type ? ' selected' : ''}${unlocked && !affordable ? ' unaffordable' : ''}`}
                data-testid={`shop-${type}`}
                data-tower={type}
                disabled={!unlocked}
                onPointerEnter={() => setShopHover(type)}
                onPointerLeave={() => setShopHover(null)}
                title={unlocked ? `Hotkey ${i + 1}` : type === 'spikes' ? 'Yours from the next run' : 'Unlock in the Spire Tree'}
                onClick={() => {
                  setShopSelection((cur) => (cur === type ? null : type))
                  setAbilitySelection(null)
                  setBuildOpen(false)
                }}
              >
                <span className="shop-card-top">
                  <span className={`tower-dot tower-${type}`} />
                  <TowerPortrait type={type} /><span className="shop-card-name">{TOWERS[type].name}<small>{TOWER_ROLES[type]}</small></span>
                  {TOWERS[type].hitsAir && (
                    <span className="air-mark" title="Can hit fliers">
                      ✈
                    </span>
                  )}
                </span>
                <span className="shop-card-bottom">
                  {unlocked && <kbd className="key-hint">{i + 1}</kbd>}
                  <span className="cost">{unlocked ? `⛀ ${cost}` : '🔒'}</span>
                </span>
              </button>
            )
          })}
        </div>
      </footer>
      {!selectedTower && <SideBrief state={state} tower={shopSelection ?? shopHover} enemy={focusedEnemy} preview={preview} />}
      {wideColumn && !selectedTower && !session.apart && <ContractBoard meta={meta} run={state} />}
      </div>
      {wideColumn && blessing}
      <div className={`combat-dock${Object.keys(state.abilities).length > 4 ? ' packed' : ''}`} aria-label="Combat action dock">
      <TacticalControls state={state} beamMode={beamMode} getTargetId={() => keyboardEnemyRef.current}
        onTarget={id => {
          const target = sessionRef.current.state.enemies.find(e => e.id === id)
          if (!target) return
          keyboardEnemyRef.current = id
          setFocusedEnemyId(id)
          hoverRef.current = {cx:Math.floor(target.pos.x / 1000),cy:Math.floor(target.pos.y / 1000)}
          setSrMessage(`${target.type}, ${target.hp} health`)
        }}
        onExecute={id => session.dispatch({type:'execute_enemy',id})}
        onBeam={() => toggleBeam(!beamModeRef.current)} />
<button
            className="ghost-btn btn-repair"
            data-testid="repair-spire"
            disabled={repairHp <= 0 || repairsExhausted}
            title={
              state.spireHp >= state.spireMaxHp
                ? 'The Spire is at full health'
                : repairsExhausted
                  ? `Repair crews are spent — ${repairCap} cast${repairCap > 1 ? 's' : ''} per wave under fire. They recover when the wave clears.`
                  : `Mends up to ${REPAIR_MAX_PER_CAST} HP per cast at ⛀${repairPerHp} per HP — the price climbs each wave; max ${repairCap} cast${repairCap > 1 ? 's' : ''} while a wave is live${state.phase === 'wave' ? ` (${repairCap - state.repairsThisWave} left)` : ''} (R)`
            }
            onClick={() => session.dispatch({ type: 'repair_spire' })}
          >
            {state.spireHp >= state.spireMaxHp
              ? 'Repair'
              : repairsExhausted
                ? 'Crews spent'
                : repairHp > 0
                  ? `+${repairHp} HP · ⛀${repairHp * repairPerHp}`
                  : `Repair · ⛀${repairPerHp}`}
          </button>        <div className="shop-abilities">
          {ABILITY_KEYS.filter((a) => a in state.abilities).map((ability) => {
            const cd = state.abilities[ability] ?? 0
            const ready = cd === 0 && state.phase === 'wave'
            const maxCd = effectiveAbilityCooldown(state, ability)
            const baseCd = ABILITIES[ability].cooldown
            const cdNote =
              (maxCd < baseCd
                ? `${Math.round(maxCd / 30)}s cooldown (base ${Math.round(baseCd / 30)}s — reduced by ${state.relics.includes('overclock') ? 'Overclock' : ''}${state.relics.includes('overclock') && state.mods.abilityCdPct > 0 ? ' + ' : ''}${state.mods.abilityCdPct > 0 ? 'Swift Sigils' : ''})`
                : `${Math.round(baseCd / 30)}s cooldown`) + ' · recovers during waves'
            return (
              <button
                key={ability}
                className={`ability-btn${abilitySelection === ability ? ' selected' : ''}`}
                data-testid={`ability-${ability}`}
                disabled={!ready}
                title={`${ABILITY_NOTES[ability] ?? ''}${cdNote} · Hotkey ${ABILITY_HOTKEYS[ability]}`}
                onClick={() => {
                  if (ability === 'gold_rush' || ability === 'bulwark')
                    session.dispatch({ type: 'cast_ability', ability, cell: { cx: 0, cy: 0 } })
                  else {
                    setAbilitySelection((cur) => (cur === ability ? null : ability))
                    setShopSelection(null)
                  }
                }}
              >
                {ABILITIES[ability].name}
                <kbd className="key-hint">{ABILITY_HOTKEYS[ability]}</kbd>
                <span className="cooldown">
                  {cd > 0
                    ? `${Math.ceil(cd / 30)}/${Math.round(maxCd / 30)}s${state.phase !== 'wave' ? ' ⏸' : ''}`
                    : `${Math.round(maxCd / 30)}s`}
                </span>
              </button>
            )
          })}

        </div>
      <p className="command-pool" role="status">⚡ <strong>{state.commandCharges ?? 3}/{commandChargeCap(state.mods)}</strong> charges{state.combo >= 5 && <span data-testid="combo"> · {state.combo} streak{state.combo >= COMBO_HASTE_THRESHOLD ? ' · 2× spell recovery' : ''}</span>}{state.doctrine === 'war_economy' ? ` · ${warSupply(state)} supply crates` : state.combo >= 5 ? '' : state.doctrine ? ` · ${DOCTRINES[state.doctrine].name}` : ' · Select a tower to overcharge'}</p>
      </div>
      </section>
      </div>

      {victoryPrompt && !triumph && !summary && (
        <div className="modal-backdrop" data-testid="victory-prompt">
          <div className="modal victory-modal" role="dialog" aria-modal="true" aria-label="Victory">
            <h2>THE CYCLE BREAKS</h2>
            <p className="run-summary">Wave {VICTORY_WAVE} cleared — the Spire stands where every cycle before it fell.</p>
            <p className="run-flavor">
              End the run now, or push on into the endless: a cataclysm of your choosing every five waves, the first
              one now, and Sparks for every wave you hold. The victory is yours either way.
            </p>
            <div className="ascend-callout" data-testid="victory-ascend-callout">
              <p>
                🔥 <strong>Ascension will be ready</strong> — once this run ends you can burn the Spire Tree for{' '}
                <strong>{emberGainAfterVictory(meta, state, computeSparks(state))} Embers</strong> (permanent Ember Tree
                power) and keep part of the tree as a head start.
              </p>
              <p>
                Or win again first: every victory pays <strong>1 Ember plus its Crucible rank</strong>, and this win
                opens <strong>Crucible {state.crucible + 1}</strong> (+{CRUCIBLE_HP_PCT_PER_RANK}% enemy HP,{' '}
                +{CRUCIBLE_SPARK_PCT_PER_RANK}% Sparks per rank) — choose your heat before each run.
              </p>
            </div>
            <button className="primary-btn" data-testid="claim-victory" onClick={() => { setVictoryPrompt(false); session.dispatch({ type: 'abandon_run' }) }}>
              Claim victory & end run
            </button>
            <button className="ghost-btn" data-testid="continue-endless" onClick={() => setVictoryPrompt(false)}>
              Push into the endless
            </button>
          </div>
        </div>
      )}
      {state.relicOffer && !watching && !summary && !victoryPrompt && (
        <RelicModal
          state={state}
          options={state.relicOffer}
          skipGold={relicSkipGold(state.wave)}
          canReroll={!state.relicRerolled && state.gold >= relicSkipGold(state.wave)}
          onChoose={(relic, replace) => session.dispatch(replace === undefined ? { type: 'choose_relic', relic } : { type: 'choose_relic', relic, replace })}
          onReroll={focus => session.dispatch(focus ? {type:'reroll_relic',focus} : {type:'reroll_relic'})}
        />
      )}
      {state.cataclysmOffer && !watching && !summary && !victoryPrompt && (
        <CataclysmModal
          options={state.cataclysmOffer}
          endured={state.cataclysms}
          onChoose={(cataclysm) => session.dispatch({ type: 'choose_cataclysm', cataclysm })}
        />
      )}
      {standResult && !collapsing && !watching && (
        <StandResult meta={meta} result={standResult} waits={waiting}
          onAgain={() => startStand(standResult.id)} onMore={(id) => setShowStands(id)} onLeave={() => beginNextRun()} />
      )}
      {summary && !standResult && !collapsing && !watching && (
        <RunOverOverlay
          waits={waiting}
          towers={state.towers}
          board={() => boardPortrait(session)}
          summary={summary}
          meta={meta}
          onWatchReplay={watchReplay}
          onTryAgain={session.canTryAgain ? () => practise(session.tryAgain()) : undefined}
          replay={() => JSON.stringify(session.recording())}
          replayLink={async () => {
            const blob = await gzipBase64Url(JSON.stringify(session.recording()))
            // Long links get truncated by browsers and chat apps; past this
            // the plain replay text is the reliable way to share.
            return blob && blob.length <= MAX_REPLAY_LINK_CHARS ? `${window.location.origin}${window.location.pathname}?replay=${blob}` : null
          }}
          onBuy={buyMeta}
          onSwapContract={swapStandingContract}
          onRespec={session.terminal || (state.wave === 0 && state.towers.length === 0) ? respec : undefined}
          onBuyEmber={buyEmber}
          onAscend={doAscend}
          onNextRun={() => beginNextRun()}
          onDaily={() => setShowDaily(true)}
          onChronicle={() => setShowChronicle(true)}
          onRematch={() => beginRematch(summary)}
          reducedMotion={uiSettings.reducedMotion}
          mapPref={mapPref}
          onMapPref={(v) => {
            setMapPref(v)
            mapPrefRef.current = v
            try {
              localStorage.setItem(MAP_PREF_KEY, v)
            } catch {
              // unsaved preference is fine
            }
          }}
          onCrucibleRank={chooseCrucible}
          trialPref={trialPref}
          onTrialPref={(v) => {
            setTrialPref(v)
            trialPrefRef.current = v
            try {
              localStorage.setItem(TRIAL_PREF_KEY, v)
            } catch {
              // unsaved preference is fine
            }
          }}
        />
      )}
      {showSettings && (
        <SettingsModal
          quietEffects={uiSettings.quietEffects}
          quietAudio={uiSettings.quietAudio}
          onQuietEffects={value => setUiSettings({ ...updateSettings({ quietEffects: value }) })}
          onQuietAudio={value => setUiSettings({ ...updateSettings({ quietAudio: value }) })}
          onHardReset={() => { clearSave(); window.location.reload() }}
          volume={uiSettings.volume}
          musicVolume={uiSettings.musicVolume}
          reducedMotion={uiSettings.reducedMotion}
          haptics={uiSettings.haptics}
          colorAssist={uiSettings.colorAssist}
          onVolume={(v) => setUiSettings({ ...updateSettings({ volume: v }) })}
          onMusicVolume={(v) => setUiSettings({ ...updateSettings({ musicVolume: v }) })}
          onReducedMotion={(v) => setUiSettings({ ...updateSettings({ reducedMotion: v }) })}
          onHaptics={(v) => setUiSettings({ ...updateSettings({ haptics: v }) })}
          onColorAssist={(v) => setUiSettings({ ...updateSettings({ colorAssist: v }) })}
          onWatchReplay={watchImported}
          askConfirm={askConfirm}
          onClose={() => setShowSettings(false)}
        />
      )}
      <div hidden={!showMenu} className="modal-backdrop" onClick={() => setShowMenu(false)}>
        <section className="modal run-menu" role="dialog" aria-modal={showMenu ? true : undefined} aria-label="Run menu" onClick={e => e.stopPropagation()}>
          <h2>Run menu</h2>
          <p>{state.stand ? `Last stand · ${STANDS[state.stand].name}` : state.seed.startsWith('daily-') ? `Daily siege${state.decree ? ` · ${DECREES[state.decree].name}: ${DECREES[state.decree].rule}` : ''}` : BIOMES[state.biome].name}</p>
          <button className="primary-btn" onClick={() => setShowMenu(false)}>Resume game</button>
          <div className="run-records"><span data-testid="meta-sparks">✦ {meta.sparks} Sparks</span><span data-testid="meta-embers">❖ {meta.embers} Embers</span>
        {state.phase === 'wave' && state.activeAffix && (
          <span className="affix-badge" data-testid="affix" title={AFFIXES[state.activeAffix].description}>
            {AFFIXES[state.activeAffix].name}
          </span>
        )}
        {cataclysmIn !== null && (
          <span
            className={`cataclysm-countdown${cataclysmIn === 1 ? ' imminent' : ''}`}
            data-testid="cataclysm-countdown"
            title="Every 5th endless wave ends in a Cataclysm: a permanent, stacking modifier for the rest of the run."
          >
            {cataclysmIn === 1 ? '⚠ Cataclysm this wave' : `⚠ Cataclysm in ${cataclysmIn} waves`}
          </span>
        )}
        {state.mapSeed !== '' &&
          state.wavesCleared > 0 &&
          state.wavesCleared > (meta.bestWaveByMap[state.biome] ?? 0) && (
            <span
              className="trial-badge depth-badge"
              data-testid="new-depth"
              title={`Deeper than any prior run in ${BIOMES[state.biome].name} — the record updates when this run ends.`}
            >
              ★ new depth
            </span>
          )}
        {state.crucible > 0 && (
          <span
            className="trial-badge crucible-badge"
            data-testid="crucible"
            title={`The Crucible, rank ${state.crucible} — enemies +${CRUCIBLE_HP_PCT_PER_RANK * state.crucible}% HP, Sparks +${CRUCIBLE_SPARK_PCT_PER_RANK * state.crucible}%${crucibleTiersAt(state.crucible)
              .map((t) => `; ${t.name}: ${t.description}`)
              .join('')}. Chosen before the run; win here to open the next rank.`}
          >
            🔥 Crucible {'I'.repeat(Math.min(state.crucible, 3))}{state.crucible > 3 ? `×${state.crucible}` : ''}
            {crucibleTiersAt(state.crucible).length > 0 &&
              ` · ${crucibleTiersAt(state.crucible)[crucibleTiersAt(state.crucible).length - 1]!.name}`}
          </span>
        )}
        {state.decree && (
          <span className="decree-badge" data-testid="decree" title={DECREES[state.decree].rule}>☀ {DECREES[state.decree].name}</span>
        )}
        {state.trials.length > 0 && (
          <span className="cataclysm-badges" data-testid="trials">
            {state.trials.map((t) => (
              <span key={t} className="trial-badge" title={`${TRIALS[t].description} +${TRIALS[t].sparkBonusPct}% sparks.`}>
                ⚔ {TRIALS[t].name}
              </span>
            ))}
          </span>
        )}
        {state.cataclysms.length > 0 && (
          <span className="cataclysm-badges" data-testid="cataclysms">
            {Object.entries(
              state.cataclysms.reduce<Record<string, number>>((acc, c) => {
                acc[c] = (acc[c] ?? 0) + 1
                return acc
              }, {}),
            ).map(([id, n]) => (
              <span key={id} className="cataclysm-badge" title={CATACLYSMS[id as CataclysmId].description}>
                <DoomSigil id={id as CataclysmId} />
                {CATACLYSMS[id as CataclysmId].name}
                {n > 1 && ` ×${n}`}
              </span>
            ))}
          </span>
        )}
          </div>
          <div className="menu-actions">
{state.stand && !summary && (
            <button className="ghost-btn" data-testid="leave-stand" onClick={() => { setShowMenu(false); beginNextRun() }}>
              <Icon name="flag" /> {waiting ? 'Return to your run' : 'Leave the stand'}
            </button>
          )}
<button
            className="ghost-btn"
            data-testid="open-stands"
            title="Short hand-made battles, three stars each"
            onClick={() => { setShowMenu(false); setShowStands(true) }}
          >
            <Icon name="star" /> Last stands
          </button>
<button
            className="ghost-btn"
            data-testid="daily-run"
            aria-label="Daily siege"
            title={
              dailyBest
                ? `Today's shared seed — your best: wave ${dailyBest.waves}${(dailyBest.streak ?? 1) > 1 ? ` · ${dailyBest.streak}-day streak` : ''}`
                : "Play today's shared seed — same map and waves for everyone"
            }
            onClick={() => { setShowMenu(false); setShowDaily(true) }}
          >
            <Icon name="calendar" /> Daily{dailyBest ? ` ${dailyBest.waves}` : ''}
            {(dailyBest?.streak ?? 1) > 1 && <span className="streak-mark">🔥{dailyBest!.streak}</span>}
          </button>
          <button
            className="ghost-btn"
            onClick={() => { setShowMenu(false); setShowStats(true) }}
            data-testid="open-stats"
            aria-label="Run stats"
            title="This run's stats so far (S)"
          >
            <Icon name="stats" /> Run stats
          </button>
          <button
            className="ghost-btn"
            onClick={() => {
              setShowMenu(false)
              setCodexFocus(null)
              setShowCodex(true)
            }}
            data-testid="open-codex"
            aria-label="Codex — enemies, towers, and mechanics"
            title="Codex — enemies, towers & mechanics (C)"
          >
            <Icon name="book" /> Codex
          </button>
          {news && <button className="ghost-btn news-btn" data-testid="open-news" onClick={() => { setShowMenu(false); setCodexFocus(null); setShowCodex('news') }}>
            <Icon name="star" /> What’s new
          </button>}
          <button
            className="ghost-btn"
            onClick={() => { setShowMenu(false); setShowChronicle(true) }}
            data-testid="open-chronicle"
            title="Your record across all runs (H)"
          >
            <Icon name="chronicle" /> Chronicle
          </button>
          <button
            className="ghost-btn"
            onClick={() => { setShowMenu(false); setShowTree(true) }}
            data-testid="open-tree"
            title={canAscend(meta) ? 'Spire Tree (T) — Ascension is ready 🔥' : 'Spire Tree (T)'}
          >
            <Icon name="tree" /> Spire Tree{canAscend(meta) ? ' 🔥' : ''}
          </button>
          <button
            className="ghost-btn"
            onClick={() => { setShowMenu(false); setShowSettings(true) }}
            data-testid="open-settings"
            aria-label="Settings and shortcuts"
            title="Settings & shortcuts (?)"
          >
            <Icon name="settings" /> Settings
          </button>
<button
            className={`ghost-btn${!muted && !audioLive ? ' sound-pending' : ''}`}
            data-testid="mute"
            aria-label={muted ? 'Unmute sound' : audioLive ? 'Mute sound' : 'Enable sound'}
            aria-pressed={muted}
            title={
              muted
                ? 'Unmute sound (M)'
                : audioLive
                  ? 'Mute sound (M)'
                  : 'Sound starts with your first tap or key press'
            }
            onClick={() => {
              // Pending + click = "I want sound": the click itself unlocks
              // the context (the probe flips the icon) — don't mute instead.
              if (!muted && !audioLive) return
              setMuted(sfx.toggleMute())
            }}
          >
            <Icon name={muted ? "muted" : "sound"} /> Sound
          </button><button
            className={`ghost-btn${autoStart ? ' auto-on' : ''}`}
            data-testid="auto-start"
            aria-label="Auto-advance waves"
            aria-pressed={autoStart}
            title={autoStart ? 'Auto-advance is ON — waves send themselves' : 'Auto-advance waves'}
            onClick={() => setUiSettings({ ...updateSettings({ autoStart: !autoStart }) })}
          >
            <Icon name="advance" /> Auto waves{autoStart ? ' ✓' : ''}
          </button>
          {!summary && !state.stand && (
            <button
              className="ghost-btn danger btn-abandon"
              data-testid="abandon-run"
              title="End this run now — you keep the Sparks earned so far"
              onClick={() =>
                askConfirm(
                  state.victoryClaimed ? 'End the run and bank your victory?' : 'Abandon this run? You keep the Sparks earned so far.',
                  () => session.dispatch({ type: 'abandon_run' }),
                )
              }
            >
              <Icon name="flag" /> {state.victoryClaimed ? 'End run' : 'Give up'}
            </button>
          )}
          </div>
          <p>Guardian milestones: {(meta.guardianMilestones ?? []).length}/3 · biome unlocks survive defeat and ascension.</p>
        </section>
      </div>
      {showReview && <WaveReview state={state} onClose={() => setShowReview(false)} onFocus={finding => {
        setShowReview(false); setReviewFocus(finding.cell); hoverRef.current = finding.cell
        setSelectedTowerId(finding.towerId ?? null); setShopSelection(null)
      }} />}
      {showPlan === 'peddler' && !summary && <Peddler state={state} watching={watching} onBuy={(index) => session.dispatch({ type: 'buy_ware', index })} onClose={() => setShowPlan(false)} />}
      {showPlan && showPlan !== 'peddler' && !summary && <RunPlanning state={state} meta={meta} atShrine={showPlan === 'shrine'} watching={watching}
        onChoose={doctrine => { session.dispatch({type:'choose_doctrine', doctrine}); setShowPlan(false) }}
        onAssault={assault => { session.dispatch({type:'choose_assault', assault}); setShowPlan(false) }}
        onVow={vow => { session.dispatch({type:'take_vow', vow}); setShowPlan(false) }}
        onShrine={() => { session.dispatch({type:'defend_shrine'}); setShowPlan(false) }}
        onClose={() => setShowPlan(false)} />}
      {showStats && !summary && <RunStatsModal state={state} onClose={() => setShowStats(false)} />}
      {showChronicle && <Chronicle meta={meta} onClose={() => setShowChronicle(false)} />}
      {showStands !== false && (
        <StandsPanel meta={meta} waits={!summary && canWait(state)} start={showStands === true ? state.stand : showStands} onStart={startStand} onClose={() => setShowStands(false)} />
      )}
      {showDaily && (
        <DailyPanel
          waits={!summary && canWait(state)}
          playing={!summary && state.seed === dailySeed() && (state.wave > 0 || state.towers.length > 0)}
          onStart={startDaily}
          onClose={() => setShowDaily(false)}
        />
      )}
      {showCodex && !summary && (
        <CodexModal
          state={state}
          meta={meta}
          focusEnemy={codexFocus}
          open={showCodex === 'news' ? 'news' : 'enemies'}
          onClose={() => {
            setNews(newsUnread())
            setShowCodex(false)
            setCodexFocus(null)
          }}
        />
      )}
      {showTree && !summary && (
        <SpireTreeModal
          meta={meta}
          onBuy={buyMeta}
          onRespec={session.terminal || (state.wave === 0 && state.towers.length === 0) ? respec : undefined}
          onBuyEmber={buyEmber}
          onAscend={doAscend}
          onClose={() => setShowTree(false)}
        />
      )}
      {/* Rendered last: the confirm dialog must stack over every other modal. */}
      {confirm && (
        <ConfirmModal
          message={confirm.message}
          onConfirm={() => {
            const act = confirm.action
            setConfirm(null)
            act()
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  )
}

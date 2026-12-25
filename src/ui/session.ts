import { BONDS } from '../engine/bonds'
import { cairnNear } from '../engine/cairns'
import { graphicsState } from './graphics'
import { measure } from './performance'
import { settings } from './settings'
import { CHAMPION_TRAITS } from '../engine/champions'
import { CHAMPION_COLORS } from './render/theme'
import { RULES_VERSION, type Recording } from './validation'
import { BIOMES, highTide } from '../data/biomes'
import { AFFIXES, CATACLYSMS, ENEMIES, RELICS, specForTower, type TowerSpecId } from '../data/content'
import { ASSAULTS } from '../engine/campaign'
import { NATIVE_TELLS } from './nativeTricks'
import { DAY_WAVES } from './daylight'
import { onLastWave } from './lastWave'
import { FORMATIONS } from '../engine/formations'
import { VOWS } from '../engine/vows'
import { cellCenter } from '../engine/grid'
import { DECREES } from '../engine/decrees'
import { STANDS } from '../engine/stands'
import { getRunMap } from '../engine/mapgen'
import { enemyColor, stampDecal } from './render'
import { COLORS, towerBeamColor } from './render/theme'
import { BOSS_TELLS } from './bossCopy'
import { step, TICKS_PER_SECOND } from '../engine/step'
import type { Command, GameEvent, RunState, Vec } from '../engine/types'

// GameSession is the bridge between browser time and simulation time. All it
// does is accumulate real milliseconds into fixed engine ticks — the engine
// cannot tell 1× from 100× speed, by construction. It also turns engine
// events into short-lived visual effects for the renderer and keeps a
// replayable log of every command it feeds to the sim.

export interface VisualEffect {
  kind:
    | 'special' // specialization impact engraving
    | 'beam'
    | 'splash'
    | 'meteor'
    | 'nova'
    | 'death'
    | 'spire_hit'
    | 'gold_rush'
    | 'heal'
    | 'float'
    | 'shell' // cannon: arcing projectile from→to
    | 'tracer' // sniper: bright line with a leading slug
    | 'bolt' // arrow: fast small projectile
    | 'arc' // tesla: jagged lightning
    | 'flash' // muzzle flash at the firing tower
    | 'burst' // death particles
    | 'banner' // centred title card: waves, bosses, cataclysms
    | 'ring' // construction: a ring settles around the tower
    | 'rise' // investment: sparks climb off the tower
    | 'gravefire' // a cairn wakes
    | 'soul' // what fell, on its way to a cairn
    | 'dust' // a sale leaves a puff behind
    | 'collapse' // the Spire comes down
    | 'triumph' // the Spire stands
    | 'coin' // gold: arcs from a mint payout / glints where an elite fell
  spec?: TowerSpecId
  from?: Vec
  to?: Vec
  at?: Vec
  color?: string
  text?: string
  sub?: string // banner: the line under the title
  crit?: boolean
  weight?: number // how big a death: 1 small, 2 elite, 3 boss
  element?: 'ice' | 'fire' | 'air' // how it died, for the shards
  leak?: number // Spire damage summed into this float so far
  t0: number // performance.now() timestamp
  dur: number // ms
}

export interface LoggedCommand {
  tick: number
  command: Command
}

/** How long a win plays out on the board before the prompt. */
export const TRIUMPH_MS = 2800

const LINGER_SPEED = 0.25
const TICK_MS = 1000 / TICKS_PER_SECOND
const MAX_STEPS_PER_FRAME = 24

let nextRenderId = 1

export class GameSession {
  renderId = nextRenderId++ // rematches and spectators own fresh visual caches
  private greeted = -1 // the run that has already been told about its native
  state: RunState
  prev: RunState // one tick behind, for render interpolation
  // The run's tick-0 state, kept so the run can be REPLAYED: determinism
  // means initial state + command log reproduces every moment exactly.
  initial: RunState
  // Non-null = this session is a spectator: commands come from the script,
  // player dispatches are ignored, and App suppresses meta/save effects.
  replayScript: LoggedCommand[] | null = null
  private scriptIndex = 0
  replayEndTick = Number.POSITIVE_INFINITY
  // Non-null = practice: a moment of some run played over by hand. It takes
  // orders like any run, but App settles and saves nothing of it.
  whatIf: { wave: number; from: RunState } | null = null
  // The last quiet moment, where a lost wave can be taken again.
  private lull: RunState | null = null
  seeking = false
  private seekToken = 0
  checkpoints: { tick: number; wave: number; state: RunState }[] = []
  suspended = false
  instant = false // inside fastForward: no one is watching, skip ceremony
  speed = 1
  effects: VisualEffect[] = []
  commandLog: LoggedCommand[] = []
  version = 0
  // Render-only: last firing angle per tower id, so turrets visibly track
  // their targets. Never read by the sim.
  aim: Record<number, number> = {}
  // Render-only: enemy id → time it was last struck, for hit flashes.
  hits: Map<number, number> = new Map()
  // Render-only: tower id → time it last fired, for recoil animation.
  firedAt: Map<number, number> = new Map()

  private onEvents: ((events: GameEvent[], state: RunState) => void) | null = null
  // Events raised before a handler attaches (e.g. the harness drives a brand
  // new session before React's effect wires it up) are buffered and flushed
  // on attach — run_ended must never fall into that gap.
  private pendingEvents: Array<{ events: GameEvent[]; state: RunState }> = []
  private queue: Command[] = []
  private queuedAt: number[] = []
  private renderedInputs: number[] = []
  resetInputMeasurements(): void { this.queuedAt = []; this.renderedInputs = [] }
  markRendered(): void {
    for (const at of this.renderedInputs) measure('inputToRender', performance.now() - at)
    this.renderedInputs = []
  }
  private accumulator = 0
  private listeners = new Set<() => void>()
  private lastNotify = 0

  constructor(initial: RunState, recording?: Recording) {
    this.state = initial
    this.prev = initial
    // RunState is plain JSON by architectural contract — a cheap deep copy
    // pins tick 0 against later mutation-by-reference.
    this.initial = JSON.parse(JSON.stringify(recording?.initial ?? initial)) as RunState
    this.commandLog = recording?.log.slice() ?? []
    // A run opens on the name of its ground.
    if (!recording && initial.tick === 0) this.banner(initial.stand ? STANDS[initial.stand].name : BIOMES[initial.biome].name, initial.decree ? `Today: ${DECREES[initial.decree].name}` : getRunMap(initial).situation, '#e5c07b', 2800)
    this.checkpoints = [{ tick: this.initial.tick, wave: this.initial.wave, state: this.initial }]
    if (initial.phase === 'build') this.lull = initial
  }

  // Restart the recording from the current state. For out-of-band edits
  // (the test harness's spawnHorde) that no command log can reproduce: the
  // replay then starts here instead of silently diverging.
  rebase(): void {
    this.initial = JSON.parse(JSON.stringify(this.state)) as RunState
    this.commandLog = []
    this.checkpoints = [{ tick: this.initial.tick, wave: this.initial.wave, state: this.initial }]
  }

  recording(): Recording {
    return { v: 3, seed: this.state.seed, rules: RULES_VERSION, initial: this.initial, log: this.commandLog, endTick: this.state.tick }
  }

  get terminal(): boolean {
    return this.state.phase === 'defeat' || this.state.phase === 'victory'
  }

  get replaying(): boolean {
    return this.replayScript !== null
  }

  /** Not the player's own run: watched, or played for practice. */
  get apart(): boolean {
    return this.replaying || this.whatIf !== null
  }

  // Take the reins of this very moment, in a session of its own.
  takeOver(from: RunState = this.state): GameSession {
    const start = JSON.parse(JSON.stringify(from)) as RunState
    const session = new GameSession(start)
    session.whatIf = { wave: start.phase === 'build' ? start.wave + 1 : start.wave, from }
    return session
  }

  get canTryAgain(): boolean { return this.lull !== null }

  /** The wave that ended this run, from the lull before it; null if that is lost to a reload. */
  tryAgain(): GameSession | null {
    const from = this.whatIf?.from ?? this.lull
    return from ? this.takeOver(from) : null
  }

  // A spectator session that replays this run from tick 0: same initial
  // state, same commands at the same ticks — the deterministic engine does
  // the rest. The caller drives it like any session (speed, fastForward).
  replaySession(): GameSession {
    const replay = new GameSession(JSON.parse(JSON.stringify(this.initial)) as RunState)
    replay.replayScript = this.commandLog.map((c) => ({ tick: c.tick, command: c.command }))
    replay.replayEndTick = this.state.tick
    replay.checkpoints = this.checkpoints.slice()
    return replay
  }

  async seek(tick: number): Promise<void> {
    if (!this.replaying || !Number.isFinite(tick)) return
    const token = ++this.seekToken
    const target = Math.max(this.initial.tick, Math.min(this.replayEndTick, Math.floor(tick)))
    const checkpoint = this.checkpoints.filter(c => c.tick <= target).at(-1)!
    this.state = JSON.parse(JSON.stringify(checkpoint.state)) as RunState
    this.prev = this.state
    this.scriptIndex = this.replayScript!.findIndex(c => c.tick >= this.state.tick)
    if (this.scriptIndex < 0) this.scriptIndex = this.replayScript!.length
    this.accumulator = 0
    this.seeking = true
    this.effects = []
    this.renderId = nextRenderId++
    this.aim = {}; this.hits.clear(); this.firedAt.clear()
    try {
      while (this.state.tick < target && !this.terminal && token === this.seekToken) {
        const until = Math.min(target, this.state.tick + 300)
        while (this.state.tick < until && !this.terminal) this.stepOnce()
        this.notify()
        await new Promise<void>(resolve => setTimeout(resolve, 0))
      }
    } finally { if (token === this.seekToken) { this.seeking = false; this.effects = []; this.notify() } }
  }

  dispatch(command: Command): void {
    if (this.replayScript) return // spectators don't get to change history
    if (this.queuedAt.length < 256) this.queuedAt.push(performance.now())
    this.queue.push(command)
  }

  setOnEvents(handler: ((events: GameEvent[], state: RunState) => void) | null): void {
    this.onEvents = handler
    if (handler && this.pendingEvents.length > 0) {
      const pending = this.pendingEvents
      this.pendingEvents = []
      for (const p of pending) handler(p.events, p.state)
    }
  }

  setSuspended(suspended: boolean): void { this.suspended = suspended }

  setSpeed(n: number): void {
    this.speed = Math.max(0, Math.min(100, n))
    this.notify()
  }

  // Called once per animation frame with real elapsed milliseconds.
  advance(dtMs: number): void {
    if (this.seeking || this.terminal) return
    if (this.suspended || this.speed <= 0) {
      // Orders given on a stopped clock are carried out at once, for the one
      // tick they take. Aiming and gathering are not orders: they follow the
      // pointer, and would walk the clock forward with it.
      if (this.queue.some((c) => c.type !== 'set_beam' && c.type !== 'set_collect')) {
        this.stepOnce()
        this.notify()
      }
      return
    }
    const pace = performance.now() < this.lingerUntil ? LINGER_SPEED : this.speed
    this.accumulator += Math.min(dtMs, 1000) * pace
    let steps = 0
    while (this.accumulator >= TICK_MS && steps < MAX_STEPS_PER_FRAME) {
      this.stepOnce()
      this.accumulator -= TICK_MS
      steps += 1
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0 // shed backlog, no spiral
    this.maybeNotify(steps > 0)
  }

  // Interpolation factor between prev and state for smooth 60fps rendering.
  get alpha(): number {
    if (this.seeking || this.suspended || this.speed <= 0 || this.terminal) return 1
    return Math.max(0, Math.min(1, this.accumulator / TICK_MS))
  }

  // Advance simulation time instantly (dev harness / automated tests).
  fastForward(seconds: number): void {
    const ticks = Math.min(Math.floor(seconds * TICKS_PER_SECOND), 3600 * TICKS_PER_SECOND)
    this.instant = true
    for (let i = 0; i < ticks && !this.terminal; i++) this.stepOnce()
    this.instant = false
    this.effects = []
    this.notify()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getVersion = (): number => this.version

  private stepOnce(): void {
    if (this.replaying && this.state.tick >= this.replayEndTick) return
    let commands: Command[]
    if (this.replayScript) {
      // Replay: feed the recorded commands at exactly the ticks they were
      // logged (the log stamps the pre-step tick, matched here the same way).
      commands = []
      while (this.scriptIndex < this.replayScript.length && this.replayScript[this.scriptIndex]!.tick === this.state.tick) {
        commands.push(this.replayScript[this.scriptIndex]!.command)
        this.scriptIndex += 1
      }
    } else {
      for (const at of this.queuedAt) measure('input', performance.now() - at)
      this.renderedInputs.push(...this.queuedAt)
      if (this.renderedInputs.length > 256) this.renderedInputs.splice(0,this.renderedInputs.length-256)
      this.queuedAt = []
      commands = this.queue.splice(0)
      for (const command of commands) this.commandLog.push({ tick: this.state.tick, command })
    }
    const result = step(this.state, commands)
    this.prev = this.state
    this.state = result.state
    if (result.events.some(e => e.type === 'wave_cleared') && this.state.phase === 'build') this.lull = this.state
    if (result.events.some(e => e.type === 'wave_started') && !this.checkpoints.some(c => c.tick === this.state.tick)) {
      this.checkpoints.push({ tick: this.state.tick, wave: this.state.wave, state: this.state })
      this.checkpoints.sort((a,b) => a.tick-b.tick)
      if (this.checkpoints.length > 64) this.checkpoints.splice(1,1)
    }
    if (result.events.length > 0 && !this.seeking) {
      this.collectEffects(result.events)
      if (this.onEvents) this.onEvents(result.events, this.state)
      else this.pendingEvents.push({ events: result.events, state: this.state })
    }
  }

  // A boss's fall is worth a breath: the board runs slow for a moment. Only
  // how fast real time is spent changes, never what the ticks contain.
  private lingerUntil = 0
  private linger(ms: number): void {
    if (this.instant || this.seeking || settings.reducedMotion || this.speed > 3) return
    this.lingerUntil = performance.now() + ms
  }

  // One title card at a time: the newest beat owns the middle of the board.
  private banner(text: string, sub: string | undefined, color: string, dur: number): void {
    this.effects = this.effects.filter((fx) => fx.kind !== 'banner')
    this.effects.push({ kind: 'banner', text, ...(sub === undefined ? {} : { sub }), color, t0: performance.now(), dur })
  }

  /** A word over the field, unless the same one is still up beside it: a dozen
   *  guns on one shield say BLOCK once, not in a smear. */
  private callOut(at: Vec, text: string, color: string, dur: number): void {
    const now = performance.now()
    const NEAR = 2000 // two cells
    const said = this.effects.some((fx) => fx.kind === 'float' && fx.at && fx.text === text && now - fx.t0 < fx.dur &&
      Math.abs(fx.at.x - at.x) < NEAR && Math.abs(fx.at.y - at.y) < NEAR)
    if (!said) this.effects.push({ kind: 'float', at, text, color, t0: now, dur })
  }

  private collectEffects(events: GameEvent[]): void {
    const now = performance.now()
    const felled: Vec[] = []
    for (const e of events) {
      switch (e.type) {
        case 'doctrine_trigger': {
          const color = e.doctrine === 'shatter' ? '#b5f0ff' : e.doctrine === 'storm' ? '#d6b5ff' : '#ffe1a1'
          if (this.speed <= 3) {
            this.effects.push({kind:'burst',at:e.at,color,t0:now,dur:260})
            this.callOut(e.at, e.doctrine === 'shatter' ? 'SHATTER' : e.doctrine === 'storm' ? 'DISCHARGE' : e.doctrine === 'siege' ? 'AIMED' : 'SUPPLIED', color, 500)
          }
          break
        }
        case 'tower_fired': {
          if (e.blocked && this.speed <= 3) this.callOut(e.to, 'BLOCK', '#c8d8f0', 400)
          this.aim[e.id] = Math.atan2(e.to.y - e.from.y, e.to.x - e.from.x)
          this.firedAt.set(e.id, now)
          if (this.firedAt.size > 400) this.firedAt.clear()
          for (const id of e.targets) this.hits.set(id, now)
          if (this.hits.size > 600) this.hits.clear()
          const spec = this.state.towers.find(t => t.id === e.id)?.spec
          if (spec && !e.blocked) this.effects.push({kind:'special',spec,from:e.from,to:e.to,t0:now,dur:220})
          const color = e.crit ? '#ffffff' : towerBeamColor(e.tower)
          this.effects.push({ kind: 'flash', at: e.from, color, t0: now, dur: 90 })
          switch (e.tower) {
            case 'cannon': {
              // Damage resolves on this tick: the trail ends at the impact.
              const flight = 80
              this.effects.push({ kind: 'shell', from: e.from, to: e.to, crit: e.crit, t0: now - flight * 0.85, dur: flight })
              this.effects.push({ kind: 'splash', at: e.to, t0: now, dur: 250 })
              break
            }
            case 'sniper':
              this.effects.push({ kind: 'tracer', from: e.from, to: e.to, color, crit: e.crit, t0: now, dur: 160 })
              break
            case 'lance':
              // A thrust reads as a fast tracer in the lance's rose.
              this.effects.push({ kind: 'tracer', from: e.from, to: e.to, color: e.targets.length > 1 ? '#ffd98a' : color, crit: e.crit || e.targets.length > 1, t0: now, dur: 110 })
              break
            case 'tesla':
              this.effects.push({ kind: 'arc', from: e.from, to: e.to, color, crit: e.crit, t0: now, dur: 140 })
              break
            case 'arrow':
              this.effects.push({ kind: 'bolt', from: e.from, to: e.to, color, crit: e.crit, t0: now, dur: 110 })
              break
            case 'spikes':
              this.effects.push({ kind: 'splash', at: e.from, t0: now, dur: 160 })
              break
            default:
              this.effects.push({ kind: 'beam', from: e.from, to: e.to, color, t0: now, dur: e.crit ? 180 : 120 })
              break
          }
          if (e.crit && e.tower !== 'cannon') this.effects.push({ kind: 'splash', at: e.to, t0: now, dur: 250 })
          break
        }
        case 'champion_arrived':
          this.banner(`${e.name}, ${CHAMPION_TRAITS[e.trait].title}`, e.nemesis ? `It broke your Spire, and it is back. ${CHAMPION_TRAITS[e.trait].tell}` : CHAMPION_TRAITS[e.trait].tell, CHAMPION_COLORS[e.trait], e.nemesis ? 3600 : 2400)
          break
        case 'shrine_resolved': {
          const shrine = this.state.shrine
          if (!shrine) break
          const at = cellCenter(shrine.cell)
          if (e.won) this.effects.push({ kind: 'nova', at, t0: now, dur: 900 })
          this.effects.push({ kind: 'float', at, text: e.won ? 'SHRINE HELD' : 'SHRINE LOST', color: e.won ? '#ffe0a0' : '#c98a8a', weight: 3, t0: now, dur: 1600 })
          break
        }
        case 'champion_felled':
          this.effects.push({ kind: 'nova', at: e.at, t0: now, dur: 700 })
          if (e.avenged) this.banner(`${e.avenged} is felled`, 'That score is settled.', '#ffe0a0', 2600)
          this.effects.push({ kind: 'float', at: e.at, text: 'ALL READY', color: '#ffe0a0', weight: 3, t0: now + 120, dur: 1500 })
          break
        case 'treasure_escaped':
          this.effects.push({ kind: 'float', at: { x: e.at.x - 900, y: e.at.y - 500 }, text: 'GOT AWAY', color: '#c9b27a', t0: now, dur: 1100 })
          break
        case 'enemy_killed': {
          felled.push(e.at)
          const map = getRunMap(this.state)
          const cairn = map.cairns && this.speed <= 5 ? map.cairns[cairnNear(map, e.at)] : undefined
          if (cairn !== undefined) this.effects.push({ kind: 'soul', from: e.at, to: cellCenter({ cx: cairn % map.width, cy: Math.floor(cairn / map.width) }), t0: now, dur: 700 })
          if (e.enemy.startsWith('boss')) this.linger(e.enemy === 'boss_final' ? 1500 : 800)
          if (e.enemy === 'goldback') {
            this.effects.push({ kind: 'float', at: e.at, text: `+⛀${e.bounty}`, color: '#ffd34d', weight: 3, t0: now, dur: 1400 })
            for (let i = 0; i < 9; i++) this.effects.push({ kind: 'coin', from: e.at, to: { x: 900, y: 600 }, t0: now + i * 55, dur: 750 })
          }
          this.effects.push({ kind: 'death', at: e.at, t0: now, dur: 300 })
          stampDecal(this.renderId, e.at, enemyColor(e.enemy))
          if (this.speed <= 3) {
            // What was on it when it fell decides how it comes apart.
            const last = this.prev.enemies.find((en) => en.id === e.id)
            const def = ENEMIES[e.enemy]
            const weight = e.enemy.startsWith('boss') ? 3 : def.elite ? 2 : 1
            const element = last && last.burnTicks > 0 ? 'fire' : last && last.slowTicks > 0 && last.slowFactor < 100 ? 'ice' : def.flying ? 'air' : undefined
            this.effects.push({ kind: 'burst', at: e.at, color: enemyColor(e.enemy), weight, ...(element ? { element } : {}), t0: now, dur: weight === 3 ? 1100 : weight === 2 ? 560 : 400 })
            // The bounty itself lands as a REAL coin entity (engine state)
            // — drawn by drawCoins until collected or expired.
            // The bounty DROPS as a coin now — the +N float moved to the
            // moment of collection. Lucky rolls still announce themselves.
            if (e.lucky) {
              this.callOut(e.at, 'LUCKY!', '#ffd700', 1000)
            }
          }
          break
        }
        case 'spire_repaired':
          this.effects.push({
            kind: 'float',
            at: cellCenter(getRunMap(this.state).spire),
            text: `+${e.amount}`,
            color: '#9ece6a',
            t0: now,
            dur: 800,
          })
          break
        case 'enemy_spawned':
          if (e.enemy.startsWith('boss')) {
            const spawn = cellCenter(getRunMap(this.state).spawn)
            this.effects.push({ kind: 'nova', at: spawn, t0: now, dur: 700 })
            const tell = BOSS_TELLS[e.enemy]
            const last = onLastWave(this.state)
            this.banner(ENEMIES[e.enemy].name, last ? `The last wave. ${tell}` : tell, enemyColor(e.enemy), last ? 3400 : 2600)
          } else if (NATIVE_TELLS[e.enemy] && this.greeted !== this.renderId && !this.state.killsByEnemy[e.enemy]) {
            this.greeted = this.renderId
            this.banner(ENEMIES[e.enemy].name, NATIVE_TELLS[e.enemy], enemyColor(e.enemy), 2400)
          } else if (e.enemy === 'goldback') {
            this.banner('A Goldback!', 'Fell it before it gets away', enemyColor(e.enemy), 1500)
          }
          break
        case 'wave_started':
          // The Sovereign walks in with the last wave and names it.
          if (this.speed <= 3 && !this.state.stand && e.wave > DAY_WAVES && (e.wave - 1) % DAY_WAVES === 0) this.banner(`Day ${(e.wave - 1) / DAY_WAVES + 1}`, 'Dawn, and the Spire still stands.', '#ffc9a8', 2600)
          else if (this.speed <= 3 && !onLastWave(this.state)) this.banner(`Wave ${e.wave}`, e.affix ? `${AFFIXES[e.affix].name} — ${AFFIXES[e.affix].description}` : e.formation ? `${FORMATIONS[e.formation].name}: ${FORMATIONS[e.formation].tell}` : undefined, '#d8dee9', e.affix || e.formation ? 1900 : 1100)
          break
        case 'wave_cleared':
          if (this.speed <= 3) {
            const turns = getRunMap(this.state).tidal && highTide(e.wave + 1) !== highTide(e.wave)
            const tide = highTide(e.wave + 1) ? 'the sea comes in over the sand' : 'the sea draws back off the sand'
            this.banner(`Wave ${e.wave} held`, `+⛀${e.goldAwarded}${e.formation ? ` · ${FORMATIONS[e.formation].name} broken` : ''}${turns ? ` · ${tide}` : ''}`, '#9ece6a', turns ? 2400 : 1300)
          }
          break
        case 'tower_placed':
          this.effects.push({ kind: 'ring', at: cellCenter(e.cell), color: COLORS.towers[e.tower], t0: now, dur: 320 })
          break
        case 'tower_upgraded':
        case 'tower_enhanced': {
          const tower = this.state.towers.find((t) => t.id === e.id)
          if (!tower) break
          const at = cellCenter(tower.cell)
          const color = COLORS.towers[tower.type]
          this.effects.push({ kind: 'ring', at, color, t0: now, dur: 420 }, { kind: 'rise', at, color, t0: now, dur: 750 })
          this.effects.push({ kind: 'float', at, text: e.type === 'tower_upgraded' ? `TIER ${e.tier}` : `+${e.level} ENHANCED`, color, t0: now, dur: 900 })
          break
        }
        case 'rock_cleared': {
          const at = cellCenter(e.cell)
          this.effects.push({ kind: 'dust', at, t0: now, dur: 700 }, { kind: 'burst', at, color: '#9aa0a8', weight: 2, t0: now, dur: 560 })
          this.effects.push({ kind: 'float', at, text: e.cache ? `BURIED GOLD +⛀${e.cache}` : `−⛀${e.cost}`, color: '#e5c07b', t0: now, dur: e.cache ? 1800 : 900 })
          if (e.cache) this.effects.push({ kind: 'ring', at, color: '#ffd67a', t0: now, dur: 700 }, { kind: 'rise', at, color: '#ffd67a', t0: now, dur: 1100 })
          break
        }
        case 'tower_moved': {
          const at = cellCenter(e.cell)
          const tower = this.state.towers.find((t) => t.id === e.id)
          this.effects.push({ kind: 'dust', at: cellCenter(e.from), t0: now, dur: 420 })
          if (tower) this.effects.push({ kind: 'ring', at, color: COLORS.towers[tower.type], t0: now, dur: 420 })
          if (e.cost > 0) this.effects.push({ kind: 'float', at, text: `−⛀${e.cost}`, color: '#e5c07b', t0: now, dur: 900 })
          break
        }
        case 'tower_sold': {
          const sold = this.prev.towers.find((t) => t.id === e.id)
          if (!sold) break
          const at = cellCenter(sold.cell)
          this.effects.push({ kind: 'dust', at, t0: now, dur: 420 })
          this.effects.push({ kind: 'float', at, text: `+⛀${e.refund}`, color: '#e5c07b', t0: now, dur: 900 })
          break
        }
        case 'tower_specialized': {
          const tower = this.state.towers.find((t) => t.id === e.id)
          if (tower) {
            this.effects.push({
              kind: 'float',
              at: cellCenter(tower.cell),
              text: `★ ${(specForTower(tower.type, e.spec)?.name ?? e.spec).toUpperCase()}`,
              color: '#e0af68',
              t0: now,
              dur: 1100,
            })
            this.effects.push({ kind: 'rise', at: cellCenter(tower.cell), color: '#e0af68', t0: now, dur: 900 })
          }
          break
        }
        case 'coin_collected':
          // The magnet suck: the coin streaks into the hand (or the Spire).
          this.effects.push({ kind: 'coin', from: { ...e.from }, to: { ...e.to }, t0: now, dur: e.auto ? 260 : 180 })
          if (this.speed <= 3) {
            this.effects.push({ kind: 'float', at: { ...e.to }, text: `+${e.gold}`, color: '#e5c07b', t0: now, dur: 600 })
          }
          break
        case 'coin_expired':
          if (this.speed <= 3) {
            this.effects.push({ kind: 'float', at: { ...e.at }, text: `-${e.gold}`, color: '#5c6370', t0: now, dur: 800 })
          }
          break
        case 'enemy_executed':
          this.effects.push({
            kind: 'float',
            at: { ...e.at },
            text: `EXECUTED +${e.bonus}`,
            color: '#e0af68',
            t0: now,
            dur: 900,
          })
          this.effects.push({ kind: 'burst', at: { ...e.at }, color: '#e0af68', t0: now, dur: 420 })
          break
        case 'combo_milestone':
          this.effects.push({
            kind: 'float',
            at: { x: 12_000, y: 2_200 },
            text: `⚡ ${e.combo} STREAK`,
            color: '#e0af68',
            t0: now,
            dur: 1100,
          })
          break
        case 'ramp_capped':
          this.effects.push({
            kind: 'float',
            at: cellCenter(e.cell),
            text: '×10 HELD',
            color: '#f7768e',
            t0: now,
            dur: 1000,
          })
          break
        case 'boss_carapace': {
          const boss = this.state.enemies.find((en) => en.id === e.id)
          if (boss) {
            this.effects.push({ kind: 'float', at: { ...boss.pos }, text: 'CARAPACE', color: '#ffd7f0', t0: now, dur: 900 })
          }
          break
        }
        case 'tower_jammed':
          this.effects.push({ kind: 'shell', from: e.from, to: e.to, color: '#9fd8ff', t0: now, dur: 200 })
          this.effects.push({ kind: 'float', at: e.to, text: 'JAMMED', color: '#9fd8ff', t0: now + 160, dur: 800 })
          break
        case 'jam_cleared':
          this.effects.push({ kind: 'ring', at: e.at, color: '#ffffff', t0: now, dur: 420 })
          break
        case 'horde_routed':
          if (e.count > 0) this.effects.push({ kind: 'float', at: e.at, text: 'ROUTED', color: '#ffb27a', t0: now, dur: 1000 })
          break
        case 'boss_gale': {
          const caster = this.state.enemies.find((en) => en.id === e.id)
          if (caster) {
            this.effects.push({ kind: 'float', at: { ...caster.pos }, text: 'GALE SURGE', color: '#ffc777', t0: now, dur: 900 })
          }
          break
        }
        case 'vents_erupted': {
          // Orange bursts at every fissure — the eruption is readable even
          // at speed. Suppressed above 3x like other per-hit effects.
          if (this.speed <= 3) {
            const map = getRunMap(this.state)
            for (const idx of e.cells) {
              this.effects.push({
                kind: 'burst',
                at: cellCenter({ cx: idx % map.width, cy: Math.floor(idx / map.width) }),
                color: '#ff7a3c',
                t0: now,
                dur: 420,
              })
            }
          }
          break
        }
        case 'peddler_arrived':
          if (this.speed <= 5) this.callOut(e.at, 'WARES', '#ffcf5c', 1600)
          break
        case 'bond_formed':
          this.banner(BONDS[e.bond].name, BONDS[e.bond].effect, '#ffd98a', 2800)
          break
        case 'fire_spread':
          this.effects.push({ kind: 'ring', at: e.at, color: '#ff9d4d', t0: now, dur: 300 })
          break
        case 'cairn_woke':
          this.effects.push({ kind: 'gravefire', at: e.at, t0: now, dur: 900 })
          if (this.speed <= 3) this.callOut(e.at, 'GRAVE-FIRE', '#9ff5cf', 900)
          break
        case 'wight_rose':
          this.effects.push({ kind: 'dust', at: e.at, t0: now, dur: 600 })
          if (this.speed <= 3) this.callOut(e.at, 'RISES', '#b9d3c0', 800)
          break
        case 'rampart_fell':
          this.effects.push({ kind: 'dust', at: e.at, t0: now, dur: 700 })
          break
        case 'vow_taken':
          this.banner(VOWS[e.vow].name, 'Sworn for this run', '#cbb4f0', 1800)
          break
        case 'assault_chosen':
          this.banner(ASSAULTS[e.assault].name, 'The next three waves', '#ffb27a', 1800)
          break
        case 'assault_reward': {
          const { name, relic } = ASSAULTS[e.assault]
          const paid = e.gold > 0 ? `+⛀${e.gold}` : relic ? RELICS[relic].name : 'The Spire stands taller: +3 HP'
          this.banner(`${name} outlasted`, paid, '#ffd67a', 2400)
          break
        }
        case 'cataclysm_struck':
          this.banner(CATACLYSMS[e.cataclysm].name, CATACLYSMS[e.cataclysm].description, '#f7768e', 2400)
          this.effects.push({ kind: 'spire_hit', t0: now, dur: 500 })
          break
        case 'relic_chosen':
          if (e.relic === null && e.goldAwarded > 0) {
            this.effects.push({
              kind: 'float',
              at: cellCenter(getRunMap(this.state).spire),
              text: `+${e.goldAwarded}`,
              color: '#e5c07b',
              t0: now,
              dur: 900,
            })
          }
          break
        case 'mint_income': {
          this.effects.push({ kind: 'float', at: { x: 12_000, y: 1_000 }, text: `Mint +${e.amount}`, color: '#e5c07b', t0: now, dur: 900 })
          // The payout is PHYSICAL: coins arc from the mint toward the
          // treasury corner. Money you can watch accumulate is half of what
          // makes 1x worth sitting at.
          const mint = this.state.towers.find((t) => t.id === e.id)
          if (mint && this.speed <= 3) {
            const coins = Math.min(6, 2 + Math.floor(e.amount / 25))
            for (let i = 0; i < coins; i++) {
              this.effects.push({ kind: 'coin', from: cellCenter(mint.cell), to: { x: 900, y: 600 }, t0: now + i * 80, dur: 700 })
            }
          }
          break
        }
        case 'enemy_reached_spire':
          if (e.damage > 0) this.effects.push({ kind: 'spire_hit', t0: now, dur: 350 })
          if (this.speed <= 3 || e.damage >= 5) {
            // Leaks in quick succession add up in one number; it sits just
            // inside the Spire, which hugs the right edge.
            const spire = cellCenter(getRunMap(this.state).spire)
            const open = this.effects.find((fx) => fx.leak !== undefined && now - fx.t0 < 600)
            const total = e.damage + (open?.leak ?? 0)
            if (open) this.effects.splice(this.effects.indexOf(open), 1)
            this.effects.push({
              kind: 'float', leak: total, at: { x: spire.x - 900, y: spire.y - 500 },
              text: total > 0 ? `−${total} HP` : 'ABSORBED', color: total > 0 ? '#ff8fa3' : '#e5c07b', t0: now, dur: 950,
            })
          }
          break
        case 'victory_achieved':
          this.effects = this.effects.filter((fx) => fx.kind !== 'banner')
          this.banner('The Spire stands', `${this.state.kills.toLocaleString()} fell before it`, '#ffe0a0', TRIUMPH_MS)
          this.effects.push({ kind: 'triumph', at: cellCenter(getRunMap(this.state).spire), t0: now, dur: TRIUMPH_MS })
          break
        case 'run_ended':
          if (e.outcome === 'defeat' && !this.instant) {
            this.effects = this.effects.filter((fx) => fx.kind !== 'banner')
            this.effects.push({ kind: 'spire_hit', t0: now, dur: 900 })
            this.effects.push({ kind: 'collapse', at: cellCenter(getRunMap(this.state).spire), t0: now, dur: 1500 })
          }
          break
        case 'enemy_healed': {
          const healer = this.state.enemies.find((en) => en.id === e.healer)
          if (healer) this.effects.push({ kind: 'heal', at: { ...healer.pos }, t0: now, dur: 400 })
          break
        }
        case 'ability_cast': {
          const at = { x: e.cell.cx * 1000 + 500, y: e.cell.cy * 1000 + 500 }
          if (e.ability === 'meteor') this.effects.push({ kind: 'meteor', at, t0: now, dur: 900 })
          else if (e.ability === 'frost_nova') this.effects.push({ kind: 'nova', at, t0: now, dur: 800 })
          else if (e.ability === 'rampart') this.effects.push({ kind: 'dust', at, t0: now, dur: 500 })
          else if (e.ability === 'battle_standard') this.effects.push({ kind: 'ring', at, color: '#ffd67a', t0: now, dur: 600 })
          else this.effects.push({ kind: 'gold_rush', t0: now, dur: 500 })
          break
        }
        default:
          break
      }
    }
    // One blow that fells a crowd says so, where the crowd was.
    if (felled.length >= 5 && this.speed <= 3) {
      const mean = (axis: 'x' | 'y'): number => felled.reduce((sum, at) => sum + at[axis], 0) / felled.length
      this.effects.push({ kind: 'float', at: { x: mean('x'), y: mean('y') }, text: `×${felled.length} FELLED`, color: '#ffd67a', weight: felled.length >= 10 ? 3 : 2, t0: now, dur: 1100 })
    }
    // Drop expired effects so the array never grows without bound.
    const alive = this.effects.filter(fx => now - fx.t0 < fx.dur + 100)
    const important = (fx: VisualEffect) => ['spire_hit', 'banner', 'collapse', 'triumph', 'meteor', 'nova', 'gold_rush', 'heal'].includes(fx.kind) || (fx.kind === 'float' && !/^[+-]?[0-9]/.test(fx.text ?? ''))
    this.effects = [...(settings.quietEffects ? [] : alive.filter(fx => !important(fx)).slice(graphicsState.reduced ? -48 : -192)), ...alive.filter(important).slice(-64)]
  }

  private maybeNotify(changed: boolean): void {
    const now = performance.now()
    if (changed && now - this.lastNotify > 100) this.notify()
  }

  private notify(): void {
    this.version += 1
    this.lastNotify = performance.now()
    for (const l of this.listeners) l()
  }
}

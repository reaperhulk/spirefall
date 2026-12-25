import { drawWeather } from './render/weather'
import { drawLastEmbers, drawLastLight } from './render/last-light'
import { drawRampart } from './render/rampart'
import { drawDoomEdge, drawScars } from './render/scars'
import { bannerOf, drawPennant } from './banners'
import { drawCairns } from './render/cairns'
import { drawPeddler } from './render/peddler'
import { drawShrine } from './render/shrine'
import { drawTrophies } from './render/trophies'
import { measure } from './performance'
import { graphicsState } from './graphics'
import { navigation } from '../engine/navigation'
import { BEAM_HEAT_MAX, COIN_FLASH_TICKS, COIN_LIFETIME_TICKS, ENEMIES } from '../data/content'
import { settings } from './settings'
import type { MapDef } from '../data/maps'
import { assaultOn } from '../engine/campaign'
import { breachPath } from '../engine/breach'
import { cellCenter, cellIndex } from '../engine/grid'
import { createMeta, createRun } from '../engine/meta'
import { TIDE_WAVES, type BiomeId } from '../data/biomes'
import { getRunMap } from '../engine/mapgen'
import type { CellPos, RunState, Vec } from '../engine/types'
import type { GameSession } from './session'
import { drawEffects } from './render/effects'
import { hourOf, lightAt } from './daylight'
import { drawEnemies } from './render/enemies'
import { animTime, circle, ellipse, glow, hexToRgba, px, roundRect } from './render/primitives'
import { drawDecals, drawBridges, drawTurningTide, terrainLayer } from './render/terrain'
import { CELL_PX, COLORS, enemyColor, mapTheme } from './render/theme'
import type { MapTheme } from './render/theme'
import { drawSwell } from './render/shore'
import { drawGuideCells, drawPlacementGhost, drawPlanned, drawStandard, drawTowers } from './render/towers'
import type { RenderUiState } from './render/types'

// The frame: draw() runs the passes in order, and the scene layers that only
// it uses live here (coins, the beam, atmosphere, the boss bar, the path
// highlight, ambient motes, the gates).
//
// Everything else was split out at 2100 lines — theme, primitives, terrain,
// towers, enemies, effects, loupe — because every iteration for months had to
// scroll past four unrelated subsystems to reach the one it was changing.
// This file stays the module's front door: the UI imports `./render` exactly
// as it did before, and the re-exports below are that promise.
export type { RenderUiState } from './render/types'
export { CELL_PX, enemyColor } from './render/theme'
export { stampDecal } from './render/terrain'
export { drawBossMechRing } from './render/enemies'
export { LOUPE_D, LOUPE_GAP, renderLoupe, type TouchAim } from './render/loupe'



// The finished defence without the battle: ground, road, towers. For the run
// card, which outlives the run.
export function boardPortrait(session: GameSession): HTMLCanvasElement {
  const { state } = session
  const map = getRunMap(state)
  const theme = mapTheme(map)
  const scale = 1.25
  const canvas = document.createElement('canvas')
  canvas.width = map.width * CELL_PX * scale
  canvas.height = map.height * CELL_PX * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.drawImage(terrainLayer(map, theme), 0, 0, map.width * CELL_PX, map.height * CELL_PX)
  drawPathHighlight(ctx, state, map, 0, theme)
  drawDecals(ctx, session.renderId)
  drawGates(ctx, map, state, 0)
  drawCairns(ctx, state, map, 0, false)
  drawTowers(ctx, session, { hoverCell: null, selectedTowerId: null, shopSelection: null, abilitySelection: null })
  return canvas
}

// The heart of one battlefield of a kind, with the road the horde would take. Seeds
// were picked by eye for showing what makes each one itself.
const PORTRAIT_SEEDS: Record<BiomeId, string> = {
  verdant: 'p3', frostfen: 'p6', emberwaste: 'p6', highlands: 'p1', riftlands: 'p4', shore: 'p4', barrows: 'p4',
}
export function fieldPortrait(biome: BiomeId): HTMLCanvasElement {
  const state = createRun(createMeta(), PORTRAIT_SEEDS[biome], biome)
  state.wave = TIDE_WAVES // the shore under water, as its name has it
  return runPortrait(state, 384, 224, 1.6)
}

/** The ground of a run before anything is built on it, zoomed about its centre. */
export function runPortrait(state: RunState, width: number, height: number, zoom: number): HTMLCanvasElement {
  const map = getRunMap(state)
  const theme = mapTheme(map)
  const w = map.width * CELL_PX
  const h = map.height * CELL_PX
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.scale((canvas.width / w) * zoom, (canvas.height / h) * zoom)
  ctx.translate((-w * (1 - 1 / zoom)) / 2, (-h * (1 - 1 / zoom)) / 2)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(terrainLayer(map, theme, 1), 0, 0, w, h)
  drawPathHighlight(ctx, state, map, 0, theme)
  drawGates(ctx, map, state, 0)
  drawCairns(ctx, state, map, 0, false)
  return canvas
}

export function draw(ctx: CanvasRenderingContext2D, session: GameSession, ui: RenderUiState, backingDpr?: number): void {
  const state = session.state
  const map = getRunMap(state)
  const w = map.width * CELL_PX
  const h = map.height * CELL_PX

  const theme = mapTheme(map)
  // The backing canvas rounds up to whole pixels, so its last row and column
  // can outlive the terrain blit; unpainted, additive light piles up there.
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, w + 2, h + 2)
  ctx.drawImage(terrainLayer(map, theme, backingDpr), 0, 0, w, h)
  if (map.tidal) {
    if (!settings.reducedMotion) drawTurningTide(ctx, w, h)
    drawSwell(ctx, map, settings.reducedMotion ? 0 : animTime(session))
  }
  drawPathHighlight(ctx, state, map, animTime(session), theme)
  drawScars(ctx, session, map)
  // On the ground, under everyone: the gate is at the edge, and what comes
  // through it has to stay readable.
  drawDoomEdge(ctx, session, w, h)
  drawLastLight(ctx, session, w, h)
  drawDecals(ctx, session.renderId)
  if (!graphicsState.reduced) drawAmbient(ctx, map, animTime(session), theme)
  drawDaylight(ctx, session, w, h)
  drawNight(ctx, state, w, h)
  drawGates(ctx, map, state, settings.reducedMotion ? 0 : animTime(session))
  drawCairns(ctx, state, map, settings.reducedMotion ? 0 : animTime(session), ui.shopSelection !== null || ui.selectedTowerId !== null)
  drawShrine(ctx, state, settings.reducedMotion ? 0 : animTime(session))
  drawPeddler(ctx, state, settings.reducedMotion ? 0 : animTime(session))
  const towerStart = performance.now()
  if (ui.planned?.length) drawPlanned(ctx, ui.planned)
  drawTowers(ctx, session, ui)
  drawStandard(ctx, session)
  drawRampart(ctx, session)
  measure('renderTowers', performance.now()-towerStart)
  drawCoins(ctx, session, map)
  const enemyStart = performance.now()
  drawEnemies(ctx, session, ui.focusedEnemyId ?? null)
  measure('renderEnemies', performance.now()-enemyStart)
  if (!graphicsState.reduced) drawWeather(ctx, session, w, h)
  drawBeam(ctx, session, map)
  const effectStart = performance.now()
  drawEffects(ctx, session)
  measure('renderEffects', performance.now()-effectStart)
  drawAtmosphere(ctx, session, map, theme)
  if (ui.guideCells) drawGuideCells(ctx, ui.guideCells, settings.reducedMotion ? 0 : animTime(session))
  drawPlacementGhost(ctx, session, ui, map)
  if (ui.reviewCell && state.phase === 'build') {
    const at = cellCenter(ui.reviewCell)
    ctx.strokeStyle = '#fff2b6'; ctx.lineWidth = 3
    circle(ctx, px(at.x), px(at.y), CELL_PX * 0.8); ctx.stroke()
    ctx.fillStyle = '#fff2b6'; ctx.textAlign = 'center'; ctx.font = 'bold 11px system-ui'
    ctx.fillText('CHECK HERE', Math.max(42, Math.min(w - 42, px(at.x))), Math.max(15, px(at.y) - 34)); ctx.textAlign = 'left'
  }
  drawBossBar(ctx, state, map)
}

// Dropped bounty on the field. Fresh coins gleam and slowly spin; coins in
// their last seconds FLASH — grab them or lose them. The collector's reach
// rings the cursor, and the Spire Magnet's reach rings the spire (dashed):
// both circles are the engine's own radii, never a guess.
function drawCoins(ctx: CanvasRenderingContext2D, session: GameSession, map: MapDef): void {
  const state = session.state
  const t = animTime(session)
  if (state.collectAt !== null && state.coins.length > 0) {
    ctx.strokeStyle = '#e5c07b'
    ctx.globalAlpha = 0.18
    circle(ctx, px(state.collectAt.x), px(state.collectAt.y), px(state.mods.collectRadius))
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (state.mods.autoCollectRadius > 0 && state.coins.length > 0) {
    const spire = cellCenter(map.spire)
    ctx.strokeStyle = '#e5c07b'
    ctx.globalAlpha = 0.14
    ctx.setLineDash([5, 7])
    circle(ctx, px(spire.x), px(spire.y), px(state.mods.autoCollectRadius))
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }
  for (const coin of state.coins) {
    const left = COIN_LIFETIME_TICKS - (state.tick - coin.bornTick)
    // The expiry flash: a hard blink through the final stretch.
    if (left <= COIN_FLASH_TICKS && !coin.pulling && Math.floor(t * 0.25) % 2 === 0) continue
    const x = px(coin.pos.x)
    const y = px(coin.pos.y)
    const squash = Math.abs(Math.sin(t * 0.12 + coin.id))
    const r = coin.gold >= 5 ? 4 : 3
    glow(ctx, x, y, r + 3, '#e0af68', coin.pulling ? 0.5 : 0.3)
    ctx.fillStyle = '#e5c07b'
    ellipse(ctx, x, y, r, 1 + (r - 1) * squash)
    ctx.fill()
    ctx.strokeStyle = '#8a6a2a'
    ellipse(ctx, x, y, r, 1 + (r - 1) * squash)
    ctx.stroke()
  }
}

// The Spire beam: a steered ray from the spire to the aim point, its color
// riding the heat (cool cyan → angry orange). Purely a view of serialized
// state — beamTarget/beamHeat — so replays show the hand that steered it.
function drawBeam(ctx: CanvasRenderingContext2D, session: GameSession, map: MapDef): void {
  const state = session.state
  if (state.beamTarget === null || state.beamOverheated || state.phase !== 'wave') return
  const from = cellCenter(map.spire)
  const heat = state.beamHeat / BEAM_HEAT_MAX
  const color = heat < 0.5 ? '#7dcfff' : heat < 0.8 ? '#e0af68' : '#ff7a3c'
  const t = animTime(session)
  ctx.save()
  ctx.strokeStyle = color
  ctx.globalAlpha = settings.reducedMotion ? 0.65 : 0.55 + 0.2 * Math.sin(t * 0.6)
  ctx.lineWidth = 2 + heat * 1.5
  ctx.beginPath()
  ctx.moveTo(px(from.x), px(from.y))
  ctx.lineTo(px(state.beamTarget.x), px(state.beamTarget.y))
  ctx.stroke()
  ctx.strokeStyle = '#fffbe8'
  ctx.lineWidth = 0.9
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  circle(ctx, px(state.beamTarget.x), px(state.beamTarget.y), 4 + heat * 3)
  ctx.stroke()
  ctx.restore()
  glow(ctx, px(state.beamTarget.x), px(state.beamTarget.y), 10 + heat * 6, color, 0.5)
}

// The room's mood tracks the game's state: slow fog banks drift over the
// field, the world reddens at the edges as the Spire bleeds, and each
// endless Cataclysm era tints the light violet. All overlays are subtle and
// the drifting fog respects reduced motion.
function drawAtmosphere(ctx: CanvasRenderingContext2D, session: GameSession, map: MapDef, theme: MapTheme): void {
  const state = session.state
  const w = map.width * CELL_PX
  const h = map.height * CELL_PX
  const t = animTime(session)

  if (!settings.reducedMotion) {
    for (let i = 0; i < 4; i++) {
      const x = (((i * 251) % 97) / 97) * w + Math.sin(t * 0.004 + i * 1.9) * w * 0.18
      const y = (((i * 173) % 89) / 89) * h + Math.cos(t * 0.003 + i * 2.7) * h * 0.14
      glow(ctx, ((x % w) + w) % w, ((y % h) + h) % h, 130 + (i % 2) * 60, theme.mote, 0.05)
    }
  }

  const hpFrac = state.spireMaxHp > 0 ? state.spireHp / state.spireMaxHp : 0
  if (hpFrac < 0.4) {
    const urgency = 1 - hpFrac / 0.4
    const pulse = settings.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(t * 0.1)
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.6)
    grad.addColorStop(0, 'rgba(219, 75, 75, 0)')
    grad.addColorStop(1, `rgba(219, 75, 75, ${(0.16 * urgency * pulse).toFixed(3)})`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }

  drawLastEmbers(ctx, session, w, h)
}

// While a boss walks, it owns a marquee health bar across the top of the
// field — its name, its remaining HP, no squinting at a 3px strip.
function drawBossBar(ctx: CanvasRenderingContext2D, state: RunState, map: MapDef): void {
  const boss = state.enemies.find((e) => e.type.startsWith('boss') && e.hp > 0)
  if (!boss) return
  const w = map.width * CELL_PX
  const barW = Math.min(380, w * 0.5)
  const x = (w - barW) / 2
  const y = 21
  const color = enemyColor(boss.type)
  ctx.fillStyle = 'rgba(9, 12, 18, 0.8)'
  roundRect(ctx, x - 12, 5, barW + 24, 32, 7)
  ctx.fill()
  ctx.strokeStyle = hexToRgba(color, 0.55)
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#262c3d'
  roundRect(ctx, x, y, barW, 9, 4.5)
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = color
  ctx.fillRect(x, y, Math.max(2, (barW * boss.hp) / boss.maxHp), 9)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
  ctx.fillRect(x, y, Math.max(2, (barW * boss.hp) / boss.maxHp), 3)
  // Quarter marks: how far the fight has come.
  ctx.fillStyle = 'rgba(9, 12, 18, 0.7)'
  for (const q of [1, 2, 3]) ctx.fillRect(x + (barW * q) / 4 - 0.75, y, 1.5, 9)
  ctx.restore()
  const mech = ENEMIES[boss.type].mech
  const carapace = mech?.kind === 'carapace'
  const beat = !mech
    ? ''
    : boss.mechActiveTicks > 0
      ? carapace ? 'Carapace up' : 'Gale rising'
      : boss.mechCooldown <= 30
        ? `${carapace ? 'Carapace' : 'Gale'} in ${Math.ceil(boss.mechCooldown / 30)}s`
        : boss.type === 'boss_final' && boss.mechCooldown > 90
          ? 'Core exposed'
          : ''
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif'
  ctx.fillStyle = '#eef1f8'
  ctx.fillText(ENEMIES[boss.type].name, x, y - 4)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffe0a0'
  ctx.fillText(beat, w / 2, y - 4)
  ctx.textAlign = 'right'
  ctx.font = '11px "Segoe UI", system-ui, sans-serif'
  ctx.fillStyle = '#b9c1d6'
  ctx.fillText(`${boss.hp.toLocaleString()} / ${boss.maxHp.toLocaleString()}`, x + barW, y - 4)
  ctx.textAlign = 'left'
}

// The hour of the run, washed over the ground and never over the creatures.
// It eases from one wave's light to the next instead of jumping.
let shownHour = 0
let shownFor = -1
function drawDaylight(ctx: CanvasRenderingContext2D, session: GameSession, w: number, h: number): void {
  const state = session.state
  const hour = hourOf(state)
  if (shownFor !== session.renderId || Math.abs(hour - shownHour) > 2 || settings.reducedMotion) shownHour = hour
  else shownHour += (hour - shownHour) * 0.02
  shownFor = session.renderId
  if (Math.abs(hour - shownHour) < 0.01) shownHour = hour
  // A Night March brings its own lamps, and its own dark.
  const lit = !graphicsState.reduced && state.assault?.id !== 'night_march'
  const key = `${shownHour.toFixed(2)}|${lit}|${session.renderId}|${lit ? state.towers.map((t) => t.id).join() : ''}`
  if (key !== lightKey) {
    lightKey = key
    paintLight(state, w, h, lit)
  }
  ctx.drawImage(lightLayer!, 0, 0, w, h)
}

// Light is soft, so it is painted small, once, and laid over the ground whole:
// one blit a frame instead of a wash and a glow for every tower.
const LIGHT_SCALE = 0.25
let lightKey = ''
let lightLayer: HTMLCanvasElement | null = null
function paintLight(state: RunState, w: number, h: number, lit: boolean): void {
  lightLayer ??= document.createElement('canvas')
  lightLayer.width = Math.ceil(w * LIGHT_SCALE)
  lightLayer.height = Math.ceil(h * LIGHT_SCALE)
  const g = lightLayer.getContext('2d')!
  g.scale(LIGHT_SCALE, LIGHT_SCALE)
  const { tint, depth, lamps } = lightAt(shownHour)
  g.fillStyle = `rgba(${tint.join()}, ${depth.toFixed(3)})`
  g.fillRect(0, 0, w, h)
  if (lamps === 0 || !lit) return
  const pool = (cell: CellPos, r: number, color: string, alpha: number): void => {
    const at = cellCenter(cell)
    const x = px(at.x)
    const y = px(at.y)
    const light = g.createRadialGradient(x, y, 0, x, y, r)
    light.addColorStop(0, hexToRgba(color, alpha))
    light.addColorStop(1, hexToRgba(color, 0))
    g.fillStyle = light
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (const t of state.towers) pool(t.cell, CELL_PX * 1.3, '#ffcf87', 0.3 * lamps)
  pool(getRunMap(state).spire, CELL_PX * 3.2, '#ffd9a0', 0.26 * lamps)
}

// Night March: the ground goes dark and every tower keeps its own pool of
// lamplight. Drawn under the gates and creatures, which stay readable.
function drawNight(ctx: CanvasRenderingContext2D, state: RunState, w: number, h: number): void {
  const wave = state.phase === 'build' ? state.wave + 1 : state.wave
  if (state.assault?.id !== 'night_march' || !assaultOn(state, wave)) return
  ctx.fillStyle = 'rgba(4, 6, 20, 0.52)'
  ctx.fillRect(0, 0, w, h)
  for (const t of state.towers) {
    const at = cellCenter(t.cell)
    glow(ctx, px(at.x), px(at.y), CELL_PX * 1.5, '#ffcf87', 0.34)
  }
}

function drawPathHighlight(ctx: CanvasRenderingContext2D, state: RunState, map: MapDef, t0: number, theme: MapTheme): void {
  const path = navigation(map, state.towers).path
  const second = secondRoad(state, map)
  if (second.length > 1) paintRoad(ctx, second, theme)
  if (path.length > 1) paintRoad(ctx, path, theme)
  drawBridges(ctx, map)
  if (second.length > 1) paintChevrons(ctx, second, t0, '#e3b6ff')
  paintChevrons(ctx, path, t0, '#fff3be')
}

// The second gate's road, as far as it runs apart from the first.
let secondKey = ''
let secondMap: MapDef | null = null
let secondPath: CellPos[] = []
function secondRoad(state: RunState, map: MapDef): CellPos[] {
  if (!state.assault?.breach) return []
  const key = `${state.seed}|${state.assault.fromWave}|${state.towers.map((t) => t.id).join()}`
  if (key !== secondKey || map !== secondMap) {
    const main = new Set(navigation(map, state.towers).path.map((c) => cellIndex(map, c)))
    const all = breachPath(state, map)
    const meets = all.findIndex((c) => main.has(cellIndex(map, c)))
    secondPath = meets < 0 ? all : all.slice(0, meets + 1)
    secondKey = key
    secondMap = map
  }
  return secondPath
}

function paintRoad(ctx: CanvasRenderingContext2D, path: CellPos[], theme: MapTheme): void {
  // A brushed road: layered strokes through the cell centers — a soft
  // dark trench with a worn core — instead of hard checkerboard rectangles.
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  path.forEach((c, i) => {
    const p = cellCenter(c)
    if (i === 0) ctx.moveTo(px(p.x), px(p.y))
    else ctx.lineTo(px(p.x), px(p.y))
  })
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)'
  ctx.lineWidth = CELL_PX * 0.98
  ctx.stroke()
  ctx.strokeStyle = '#c3c69890'
  ctx.lineWidth = CELL_PX * 0.88
  ctx.stroke()
  ctx.lineCap = 'butt'
  ctx.setLineDash([9, 2])
  ctx.strokeStyle = '#ffefd44d'
  ctx.stroke()
  ctx.setLineDash([])
  ctx.lineCap = 'round'
  ctx.strokeStyle = theme.path
  ctx.lineWidth = CELL_PX * 0.8
  ctx.stroke()
  ctx.strokeStyle = '#09141d40'
  ctx.lineWidth = CELL_PX * 0.65
  ctx.stroke()
  ctx.lineCap = 'butt'
  ctx.setLineDash([13, 1, 19, 1])
  ctx.strokeStyle = '#fff2bf12'
  ctx.lineWidth = CELL_PX * 0.59
  ctx.stroke()
  ctx.restore()
}

function paintChevrons(ctx: CanvasRenderingContext2D, path: CellPos[], t0: number, color: string): void {
  // Drifting chevrons make the flow direction legible at a glance.
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!
    const b = path[i + 1]!
    const pulse = settings.reducedMotion ? 0.6 : 0.49 + 0.31 * Math.sin(t0 * 0.09 - i * 0.9)
    const mx = ((a.cx + b.cx) / 2 + 0.5) * CELL_PX
    const my = ((a.cy + b.cy) / 2 + 0.5) * CELL_PX
    const ang = Math.atan2(b.cy - a.cy, b.cx - a.cx)
    ctx.save()
    ctx.translate(mx, my)
    ctx.rotate(ang)
    ctx.globalAlpha = pulse
    ctx.beginPath()
    ctx.moveTo(-3, -5)
    ctx.lineTo(3, 0)
    ctx.lineTo(-3, 5)
    ctx.save()
    ctx.lineWidth = 3.5
    ctx.strokeStyle = '#172329'
    ctx.stroke()
    ctx.restore()
    ctx.stroke()
    ctx.restore()
  }
  ctx.globalAlpha = 1
  ctx.lineWidth = 1
}

// Ambient motes: a handful of drifting particles that give each battlefield
// air. Pure function of the animation clock and particle index — no state,
// no RNG, freezes on pause, and sits under towers so it never fights combat
// legibility. Skipped entirely under reduced motion.
function drawAmbient(ctx: CanvasRenderingContext2D, map: MapDef, t: number, theme: MapTheme): void {
  if (settings.reducedMotion) return
  const w = map.width * CELL_PX
  const h = map.height * CELL_PX
  for (let i = 0; i < 26; i++) {
    // Deterministic per-particle constants from cheap integer hashes.
    const ox = ((i * 73) % 97) / 97
    const oy = ((i * 53) % 89) / 89
    const drift = 0.12 + ((i * 37) % 13) / 60
    const x = (ox * w + t * drift + Math.sin(t * 0.015 + i * 1.7) * 8 + w) % w
    const fall = theme.props === 'ember' ? -0.36 : theme.props === 'puddle' ? 0.22 : -0.03
    const height = oy * h + Math.sin(t * 0.011 + i * 2.3) * 10 + t * fall * (1 + i % 3)
    const y = ((height % h) + h) % h
    const a = 0.16 + 0.12 * Math.sin(t * 0.03 + i * 2.1)
    if (theme.props === 'tuft' || theme.props === 'ember') {
      ctx.fillStyle = theme.mote
      ctx.globalAlpha = a * 2.4
      ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4)
      ctx.globalAlpha = 1
    }
    // Additive glow dots: fireflies and embers actually shine.
    glow(ctx, x, y, 3.5 + (i % 3) * 2, theme.mote, Math.max(0.05, a))
  }
}

// A spawn gate: a swirling portal, arcs counter-rotating around a core.
function drawPortal(ctx: CanvasRenderingContext2D, spawn: Vec, t0: number): void {
  const sx = px(spawn.x)
  const sy = px(spawn.y)
  // The portal casts violet light on the ground around it.
  glow(ctx, sx, sy, CELL_PX * (1.5 + 0.15 * Math.sin(t0 * 0.05)), COLORS.spawn, 0.5)
  circle(ctx, sx, sy, 15)
  ctx.fillStyle = '#15152d'
  ctx.fill()
  ctx.strokeStyle = '#9384c3'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = COLORS.spawn
  circle(ctx, sx, sy, CELL_PX * 0.28)
  ctx.fill()
  glow(ctx, sx, sy, CELL_PX * 0.5, '#c0a0ff', 0.8)
  circle(ctx, sx, sy, 6.5)
  ctx.fillStyle = '#281445'
  ctx.fill()
  ctx.strokeStyle = '#f3d9ff'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.strokeStyle = COLORS.spawn
  ctx.lineWidth = 2
  for (const [dir, r, span] of [
    [1, 0.4, 1.8],
    [-1, 0.5, 1.2],
  ] as const) {
    const a = t0 * 0.04 * dir
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.arc(sx, sy, CELL_PX * r, a, a + span)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.lineWidth = 1

  ctx.save()
  ctx.translate(sx, sy)
  ctx.fillStyle = '#e8caff'
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4)
    ctx.fillRect(-0.8, 10.5, 1.6, i % 2 ? 2 : 4)
  }
  ctx.restore()
}

function drawGates(ctx: CanvasRenderingContext2D, map: MapDef, state: RunState, t0: number): void {
  drawPortal(ctx, cellCenter(map.spawn), t0)
  if (state.assault?.breach) drawPortal(ctx, cellCenter(state.assault.breach), t0 + 40)

  // The Spire: a crystal whose glow breathes and fades with its HP, with a
  // guardian mote orbiting while it still stands strong.
  const spire = cellCenter(map.spire)
  const cx = px(spire.x) - 3
  const cy = px(spire.y)
  const r = CELL_PX * 0.46
  const hpFrac = state.spireMaxHp > 0 ? state.spireHp / state.spireMaxHp : 0
  const breathe = 1 + 0.05 * Math.sin(t0 * 0.07)
  // The Spire lights its surroundings; the pool of light shrinks as it dies.
  glow(ctx, cx, cy, CELL_PX * (1.1 + 1.5 * hpFrac) * breathe, COLORS.spire, 0.35 + 0.4 * hpFrac)
  // Raised masonry, buttresses, battlements and damage cracks frame the core.
  ctx.fillStyle = '#0b1118'
  ellipse(ctx, cx, cy + 23, 24, 13); ctx.fill()
  ctx.fillStyle = '#263444'
  ctx.fillRect(cx - 20, cy + 20, 40, 8)
  ctx.fillStyle = '#8aa0a6'
  ctx.fillRect(cx - 20, cy + 20, 40, 2)
  const courses = hpFrac > 0 ? 4 : 1
  for (let floor = 0; floor < courses; floor++) {
    const y = cy + 19 - floor * 16
    ctx.fillStyle = floor % 2 ? '#566978' : '#394b5b'
    ctx.fillRect(cx - 17, y - 12, 34, 16)
    ctx.strokeStyle = '#91a6ae'; ctx.lineWidth = 1
    ctx.strokeRect(cx - 17, y - 12, 34, 16)
    for (let brick = 0; brick < 3; brick++) {
      ctx.beginPath(); ctx.moveTo(cx - 15 + brick * 11 + (floor % 2) * 5, y - 12); ctx.lineTo(cx - 15 + brick * 11 + (floor % 2) * 5, y + 4); ctx.stroke()
    }
  }
  for (const side of [-1, 1]) {
    const x = cx + side * 15 - 4
    ctx.fillStyle = '#607886'
    ctx.fillRect(x, cy - 40, 8, 65)
    ctx.fillStyle = '#293952'
    ctx.fillRect(x + 5, cy - 40, 3, 65)
    ctx.fillStyle = '#b6c6be'
    ctx.fillRect(x, cy - 40, 1, 63)
    ctx.fillStyle = '#e7bf70'
    ctx.fillRect(x - 1, cy - 37, 10, 2)
    ctx.fillRect(x - 1, cy + 17, 10, 2)
    for (let tooth = 0; tooth < 2; tooth++) ctx.fillRect(x + tooth * 5 - 1, cy - 45, 4, 8)
  }
  if (hpFrac > 0) {
    for (const dx of [-6, 0, 6]) {
      ctx.fillStyle = '#162432'
      ctx.fillRect(cx + dx - 2, cy - 35, 4, 10)
      ctx.fillStyle = hpFrac < 0.3 ? '#ff8660' : '#ffe097'
      ctx.fillRect(cx + dx - 1, cy - 34, 2, 7)
    }
  }
  // Gilded arch and a narrow pennant anchor the fortress silhouette.
  if (hpFrac > 0) {
    ctx.fillStyle = '#18222f'; ctx.fillRect(cx - 14, cy - 7, 28, 25)
    ctx.strokeStyle = '#d0b66e'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(cx - 14, cy + 18); ctx.lineTo(cx - 14, cy - 7); ctx.lineTo(cx, cy - 18); ctx.lineTo(cx + 14, cy - 7); ctx.lineTo(cx + 14, cy + 18); ctx.stroke()
    ctx.fillStyle = '#d0b66e'; ctx.fillRect(cx - 14, cy - 65, 2, 28)
    const flutter = 2 * Math.sin(t0 * 0.14)
    drawPennant(ctx, bannerOf(settings.banner), cx - 12, cy - 63, 27, 17, flutter)
    drawTrophies(ctx, state, cx, cy)
  }
  if (hpFrac < 0.65) {
    ctx.strokeStyle = '#111820'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(cx - 17, cy - 21); ctx.lineTo(cx - 8, cy - 5); ctx.lineTo(cx - 14, cy + 3); ctx.lineTo(cx - 5, cy + 15); ctx.stroke()
  }
  if (hpFrac < 0.3) { ctx.fillStyle = '#181d25'; ctx.fillRect(cx + 11, cy - 22, 11, 18) }
  if (hpFrac <= 0) {
    ctx.fillStyle = '#657078'
    for (let stone = 0; stone < 7; stone++) ctx.fillRect(cx - 26 + stone * 7, cy + 14 + (stone % 3) * 4, 6, 5)
    return
  }
  const gem = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
  gem.addColorStop(0, '#fffbed')
  gem.addColorStop(0.5, hpFrac < 0.3 ? '#ff8365' : COLORS.spire)
  gem.addColorStop(0.51, hpFrac < 0.3 ? '#ac3333' : '#b77727')
  gem.addColorStop(1, '#ffdf85')
  ctx.fillStyle = gem
  ctx.beginPath()
  ctx.moveTo(cx, cy - r * breathe)
  ctx.lineTo(cx + r * 0.7, cy)
  ctx.lineTo(cx, cy + r * breathe)
  ctx.lineTo(cx - r * 0.7, cy)
  ctx.closePath()
  ctx.fill()
  glow(ctx, cx, cy, r * breathe, '#fff2cc', 0.5 + 0.3 * hpFrac)
  // Inner facet.
  ctx.fillStyle = hpFrac < 0.3 ? '#571c26' : '#6c461c'
  ctx.beginPath()
  ctx.moveTo(cx, cy - r * 0.5)
  ctx.lineTo(cx + r * 0.32, cy)
  ctx.lineTo(cx, cy + r * 0.5)
  ctx.lineTo(cx - r * 0.32, cy)
  ctx.closePath()
  ctx.fill()
  // Bulwark: a hard golden shell while the sigil burns.
  if (state.bulwarkTicks > 0) {
    ctx.strokeStyle = '#e5c07b'
    ctx.lineWidth = 3
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t0 * 0.3)
    circle(ctx, cx, cy, r * 1.35)
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.lineWidth = 1
  }
  if (hpFrac > 0.3) {
    const a = t0 * 0.06
    ctx.fillStyle = '#7dcfff'
    circle(ctx, cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 0.7, 2)
    ctx.fill()
  }
}

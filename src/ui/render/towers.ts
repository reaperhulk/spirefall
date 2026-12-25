import { modernRules, stormNetwork } from '../../engine/campaign'
import { placementPreview } from '../placementPreview'
import { outOfReach } from '../roadReach'
// The tower pass: every tower's sprite, its tier pips, veterancy stars and
// beacon coverage pips, the selection ring, and the placement ghost.


// Each tower type has its own silhouette; attacking turrets rotate to face
// their last target (session.aim, fed by tower_fired events).
import { ABILITIES, ENEMIES, LANCE_MAX_STACKS, VETERANCY_TIERS, mintStars, towerTier, veterancyStars } from '../../data/content'
import type { MapDef } from '../../data/maps'
import { towerRangeOnBoard } from '../../engine/combat'
import { cellCenter, distSq } from '../../engine/grid'
import { getRunMap } from '../../engine/mapgen'
import type { CellPos, TowerType } from '../../engine/types'
import type { GameSession } from '../session'
import { settings } from '../settings'
import { animTime, circle, drawStar, glow, px, roundRect } from './primitives'
import { rampartRefusal } from '../../engine/rampart'
import { drawRampartGhost } from './rampart'
import { SHRINE_COLORS } from './shrine'
import { CELL_PX, COLORS } from './theme'
import { drawTowerBody, spikes } from './tower-bodies'
import type { RenderUiState } from './types'
export function drawTowers(ctx: CanvasRenderingContext2D, session: GameSession, ui: RenderUiState): void {
  const state = session.state
  const t0 = animTime(session)
  const wallNowTowers = performance.now()
  const idle = state.phase === 'build' ? outOfReach(state) : []
  for (const t of state.towers) {
    const gx = t.cell.cx * CELL_PX
    const gy = t.cell.cy * CELL_PX
    const cx = gx + CELL_PX / 2
    const cy = gy + CELL_PX / 2
    const color = COLORS.towers[t.type]
    const aim = session.aim[t.id] ?? -Math.PI / 2
    // Tiers read as size: the whole tower grows a little per tier.
    const s = 1.06 + t.tier * 0.09

    // Shared base plate, edged in the tower's color so types read at a
    // glance — tier 3 earns a bright edge, enhancements make it burn.
    // A plate in the road has no pad of its own.
    const laid = t.type === 'spikes'
    ctx.fillStyle = laid ? 'rgba(0, 0, 0, 0)' : '#17232d'
    roundRect(ctx, gx + 4.5, gy + 4.5, CELL_PX - 9, CELL_PX - 9, 5)
    ctx.fill()
    ctx.save()
    ctx.globalAlpha = t.tier >= 3 ? 1 : 0.8
    ctx.strokeStyle = color
    ctx.lineWidth = t.tier >= 3 ? 1.5 : 1
    if (!laid) ctx.stroke()
    ctx.restore()
    if (t.enhance > 0) {
      glow(ctx, cx, cy, CELL_PX * 0.55, color, Math.min(0.5, 0.12 + t.enhance * 0.07))
    }
    // Tier ≥ 2 wears corner studs on the plate.
    if (t.tier >= 2 && !laid) {
      ctx.fillStyle = color
      for (const [ox, oy] of [
        [7, 7],
        [CELL_PX - 9, 7],
        [7, CELL_PX - 9],
        [CELL_PX - 9, CELL_PX - 9],
      ] as const) {
        ctx.fillRect(gx + ox, gy + oy, 2, 2)
      }
    }

    // A committed specialization wears a gold badge on the plate's crown — the
    // commitment reads on the field, not just in the panel.
    if (t.spec !== null) {
      glow(ctx, cx, gy + 4, 7, '#e0af68', 0.35)
      ctx.fillStyle = '#e0af68'
      ctx.beginPath()
      ctx.moveTo(cx, gy + 1)
      ctx.lineTo(cx + 3.5, gy + 4.5)
      ctx.lineTo(cx, gy + 8)
      ctx.lineTo(cx - 3.5, gy + 4.5)
      ctx.closePath()
      ctx.fill()
    }

    // Sworn at an Oath shrine: a violet band across the foot of the plate.
    if (t.sworn) {
      glow(ctx, cx, gy + CELL_PX - 5, 9, SHRINE_COLORS.oath, 0.5)
      ctx.fillStyle = SHRINE_COLORS.oath
      ctx.fillRect(cx - 6, gy + CELL_PX - 6, 12, 2)
    }

    // Too far from the road to do anything: say so while it can still move.
    if (idle.includes(t)) {
      ctx.fillStyle = '#e0af68'
      circle(ctx, gx + CELL_PX - 7, gy + 7, 6)
      ctx.fill()
      ctx.fillStyle = '#1a1408'
      ctx.fillRect(gx + CELL_PX - 8, gy + 3, 2, 5)
      ctx.fillRect(gx + CELL_PX - 8, gy + 9.5, 2, 2)
    }

    // Recoil: attackers kick back along their aim for a blink after firing.
    const firedAge = wallNowTowers - (session.firedAt.get(t.id) ?? -1e9)
    const recoil =
      !settings.reducedMotion && firedAge < 130 && (t.type === 'arrow' || t.type === 'cannon' || t.type === 'sniper')
        ? 3 * (1 - firedAge / 130)
        : 0

    ctx.save()
    ctx.translate(cx - Math.cos(aim) * recoil, cy - Math.sin(aim) * recoil)
    ctx.scale(s, s)
    if (laid) {
      // The teeth leap on a strike and sink back while the plate resets.
      ctx.scale(1.25 / s, 1.25 / s)
      const still = settings.reducedMotion
      spikes(ctx, t, firedAge < 90 ? 1 : firedAge < 700 && !still ? 1 - (firedAge - 90) / 610 : t.cooldown > 0 && !still ? 0 : 0.35)
    } else drawTowerBody(ctx, t, aim, t0)
    ctx.restore()

    // The lance's ramp reads on the battlefield, not just in the panel: a
    // rose charge dial fills around the tower as stacks climb, and a tether
    // thickens toward the held mark. Both drop the instant the climb resets
    // — the same state the engine keeps, so the tell can't lie.
    if (t.type === 'lance' && (t.rampStacks ?? 0) > 0) {
      const stacks = t.rampStacks ?? 0
      const frac = Math.min(1, stacks / LANCE_MAX_STACKS)
      const mark = state.enemies.find((e) => e.id === t.rampTarget && e.hp > 0)
      if (mark && !mark.phased) {
        ctx.strokeStyle = color
        ctx.globalAlpha = 0.16 + 0.3 * frac
        ctx.lineWidth = 0.5 + 1.5 * frac
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(px(mark.pos.x), px(mark.pos.y))
        ctx.stroke()
      }
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.85
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, 13, -Math.PI / 2, -Math.PI / 2 + frac * 2 * Math.PI)
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.lineWidth = 1
      if (frac >= 1) glow(ctx, cx, cy, 16, color, 0.3) // full climb burns
    }

    // Read the actual doctrine state: no independent visual charge timer.
    if (modernRules(state) && state.doctrine === 'siege' && (t.siegeAim ?? 0) > 0) {
      ctx.strokeStyle = '#ffe1a1'; ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.arc(cx,cy,15,-Math.PI/2,-Math.PI/2 + Math.PI*2*(t.siegeAim ?? 0)/45); ctx.stroke()
    }
    if (modernRules(state) && state.doctrine === 'storm' && t.type === 'tesla' && ui.selectedTowerId === t.id) {
      const network = stormNetwork(state,t)
      ctx.strokeStyle = '#d6b5ff'; ctx.lineWidth = 1.5; ctx.setLineDash([3,4])
      for (const other of network) {
        const end = cellCenter(other.cell)
        ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(px(end.x),px(end.y)); ctx.stroke()
      }
      ctx.setLineDash([])
      for (let i=0;i<6;i++) { ctx.fillStyle = i < (network[0]?.stormCharge ?? 0) ? '#f0dfff' : '#454058'; circle(ctx,gx+4+i*5,gy+CELL_PX+2,1.7);ctx.fill() }
    }
    if (modernRules(state) && state.doctrine === 'war_economy' && t.type === 'mint') {
      ctx.strokeStyle = '#ffe1a1'; ctx.lineWidth = 1
      for (let i=0;i<(state.supply ?? 0);i++) ctx.strokeRect(gx+4+i*8,gy+CELL_PX-5,5,5)
    }

    // Overcharge: an armed tower burns white-hot until the shot spends it.
    if (t.overcharged) {
      glow(ctx, cx, cy, CELL_PX * 0.6, '#ffffff', 0.35 + 0.15 * Math.sin(t0 * 0.25))
    }

    // Jammed by a Sapper: dimmed, wrapped in crawling arcs, a clock running
    // down. It reads as "off", and Overcharge is what turns it back on.
    if ((t.jamTicks ?? 0) > 0) {
      ctx.fillStyle = 'rgba(8, 12, 24, 0.62)'
      ctx.fillRect(gx + 3, gy + 3, CELL_PX - 6, CELL_PX - 6)
      ctx.strokeStyle = '#9fd8ff'
      ctx.lineWidth = 1.5
      const flick = settings.reducedMotion ? 0 : Math.floor(t0 / 3)
      for (let arc = 0; arc < 3; arc++) {
        ctx.beginPath()
        for (let i = 0; i <= 4; i++) {
          const ax = gx + 6 + (i * (CELL_PX - 12)) / 4
          const ay = gy + 9 + arc * 8 + (((flick * 5 + i * 7 + arc * 3) % 5) - 2) * 1.6
          if (i === 0) ctx.moveTo(ax, ay)
          else ctx.lineTo(ax, ay)
        }
        ctx.stroke()
      }
      ctx.strokeStyle = '#ffd27a'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, CELL_PX * 0.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, t.jamTicks! / (ENEMIES.sapper.jam?.durationTicks ?? 60)))
      ctx.stroke()
      ctx.lineWidth = 1
    }

    // Tier pips + enhancement badge, on top of everything.
    ctx.fillStyle = color
    for (let i = 0; i < t.tier; i++) ctx.fillRect(gx + 7 + i * 5, gy + CELL_PX - 9, 3, 3)

    // Veterancy: kills earn stars (10/50/150) — a tower's career reads on
    // the field, and watching a favorite grow up is half the fun of 1x.
    // Mints earn theirs off gold minted — see MINT_VETERANCY_TIERS.
    const stars = t.type === 'mint' ? mintStars(t.earned ?? 0) : veterancyStars(t.kills)
    if (stars > 0) {
      ctx.fillStyle = '#e0af68'
      for (let i = 0; i < stars; i++) drawStar(ctx, gx + 7 + i * 7, gy + 8, 3)
      if (stars >= VETERANCY_TIERS.length) glow(ctx, cx, cy, CELL_PX * 0.5, '#e0af68', 0.12)
    }

    // A beacon's contribution is not a career, it's live COVERAGE — how many
    // towers are standing in the aura right now. Pips, not stars, because
    // the number is meant to move: sell a neighbour and one goes out, which
    // is exactly the feedback that makes placement legible. Same slot as the
    // stars so the glance is the same glance; different shape so it cannot
    // be misread as veterancy. Previously this was visible only while the
    // beacon was SELECTED, which is precisely when you no longer need it.
    if (t.type === 'beacon') {
      const reach = towerTier('beacon', t.tier).range
      const at = cellCenter(t.cell)
      let boosted = 0
      for (const other of state.towers) {
        if (other.id === t.id || other.type === 'beacon') continue
        if (distSq(cellCenter(other.cell), at) <= reach * reach) boosted++
      }
      ctx.fillStyle = boosted > 0 ? '#ff9e64' : '#5a4436'
      for (let i = 0; i < Math.max(1, Math.min(boosted, 6)); i++) {
        circle(ctx, gx + 6 + i * 4.4, gy + 6, 1.7)
        ctx.fill()
      }
    }
    if (t.enhance > 0) {
      ctx.font = 'bold 9px ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.strokeStyle = '#0a0f16'
      ctx.lineWidth = 3
      ctx.strokeText(`+${t.enhance}`, gx + CELL_PX - 4, gy + 12)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(`+${t.enhance}`, gx + CELL_PX - 4, gy + 12)
      ctx.textAlign = 'left'
    }

    if (ui.selectedTowerId === t.id) {
      const def = towerTier(t.type, t.tier)
      const center = cellCenter(t.cell)
      // The ring is the engine's OWN radius — spec, Longsight, and mesa
      // included (beacons excepted: their aura reach is raw by design).
      const ringRange = t.type === 'beacon' ? def.range : towerRangeOnBoard(state, getRunMap(state), t)
      ctx.fillStyle = COLORS.range
      ctx.strokeStyle = COLORS.rangeEdge
      ctx.beginPath()
      ctx.arc(px(center.x), px(center.y), px(ringRange), 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      // A selected beacon shows its WORK, not just its reach: amber links
      // to every tower inside the aura, so repositioning decisions are
      // made by sight instead of radius guesswork.
      if (t.type === 'beacon') {
        const rangeSq = def.range * def.range
        ctx.strokeStyle = '#ff9e64'
        ctx.globalAlpha = 0.7
        ctx.setLineDash([4, 4])
        for (const other of state.towers) {
          if (other.id === t.id || other.type === 'beacon') continue
          const oc = cellCenter(other.cell)
          if (distSq(center, oc) > rangeSq) continue
          ctx.beginPath()
          ctx.moveTo(px(center.x), px(center.y))
          ctx.lineTo(px(oc.x), px(oc.y))
          ctx.stroke()
          circle(ctx, px(oc.x), px(oc.y), 6)
          ctx.stroke()
        }
        ctx.setLineDash([])
        ctx.globalAlpha = 1
      }
    }
    ctx.lineWidth = 1
  }
}


/** The planted Battle Standard: its reach on the ground, then the banner. */
export function drawStandard(ctx: CanvasRenderingContext2D, session: GameSession): void {
  const standard = session.state.standard
  if (!standard) return
  const { radius, durationTicks } = ABILITIES.battle_standard
  const at = cellCenter(standard.cell)
  const x = px(at.x)
  const y = px(at.y)
  const t0 = settings.reducedMotion ? 0 : animTime(session)
  // It rises when planted and sinks over its last half second.
  const rise = Math.min(1, (durationTicks! - standard.ticks + 2) / 8, standard.ticks / 15)
  ctx.save()
  ctx.globalAlpha = 0.1 * rise
  ctx.fillStyle = '#ffd67a'
  circle(ctx, x, y, px(radius))
  ctx.fill()
  ctx.globalAlpha = 0.75 * rise
  ctx.strokeStyle = '#ffd67a'
  ctx.lineWidth = 2
  ctx.setLineDash([10, 7])
  ctx.lineDashOffset = -t0 * 0.6
  circle(ctx, x, y, px(radius))
  ctx.stroke()
  ctx.setLineDash([])
  // The ring drains with the time left.
  ctx.globalAlpha = rise
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(x, y + 8, 11, -Math.PI / 2, -Math.PI / 2 + (standard.ticks / durationTicks!) * Math.PI * 2)
  ctx.stroke()
  glow(ctx, x, y, 30, '#ffd67a', 0.5)
  const top = y + 10 - 34 * rise
  ctx.strokeStyle = '#3a2a1c'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(x, y + 10)
  ctx.lineTo(x, top)
  ctx.stroke()
  ctx.fillStyle = '#ffe9b0'
  circle(ctx, x, top, 2.6)
  ctx.fill()
  const wave = (i: number): number => Math.sin(t0 * 0.16 - i * 1.1) * (0.6 + i * 0.7)
  ctx.beginPath()
  ctx.moveTo(x, top + 3)
  for (let i = 1; i <= 4; i++) ctx.lineTo(x + i * 6, top + 3 + wave(i))
  ctx.lineTo(x + 18, top + 11 + wave(3))
  for (let i = 4; i >= 0; i--) ctx.lineTo(x + i * 6, top + 19 + wave(i))
  ctx.closePath()
  ctx.fillStyle = '#d64a3f'
  ctx.fill()
  ctx.strokeStyle = '#ffd67a'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#ffe9b0'
  ctx.beginPath()
  ctx.moveTo(x + 9, top + 6 + wave(1))
  ctx.lineTo(x + 13, top + 11 + wave(2))
  ctx.lineTo(x + 9, top + 16 + wave(1))
  ctx.lineTo(x + 5, top + 11 + wave(1))
  ctx.fill()
  ctx.restore()
}

export function drawPlacementGhost(
  ctx: CanvasRenderingContext2D,
  session: GameSession,
  ui: RenderUiState,
  map: MapDef,
): void {
  void map
  // Nothing in hand: corner marks show where Enter or A would point, and
  // which rock is being offered.
  const carried = session.state.towers.find((t) => t.id === ui.moving)
  const marked = carried?.cell ?? ui.markCell ?? (ui.cursor && !ui.shopSelection && !ui.abilitySelection ? ui.hoverCell : null)
  if (marked) {
    const x = marked.cx * CELL_PX
    const y = marked.cy * CELL_PX
    ctx.strokeStyle = '#fff2b6'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (const [ox, oy, sx, sy] of [[3, 3, 1, 1], [CELL_PX - 3, 3, -1, 1], [3, CELL_PX - 3, 1, -1], [CELL_PX - 3, CELL_PX - 3, -1, -1]] as const) {
      ctx.moveTo(x + ox + sx * 9, y + oy)
      ctx.lineTo(x + ox, y + oy)
      ctx.lineTo(x + ox, y + oy + sy * 9)
    }
    ctx.stroke()
    ctx.lineWidth = 1
  }
  if (!ui.hoverCell) return
  const c = ui.hoverCell

  if (ui.shopSelection || carried) {
    const preview = carried ? placementPreview(session.state,carried.type,c,carried) : placementPreview(session.state,ui.shopSelection!,c)
    const ok = preview.ok && preview.affordable
    ctx.fillStyle = ok ? COLORS.ghostOk : COLORS.ghostBad
    ctx.fillRect(c.cx*CELL_PX,c.cy*CELL_PX,CELL_PX,CELL_PX)
    const center = cellCenter(c)
    ctx.strokeStyle = COLORS.rangeEdge
    circle(ctx,px(center.x),px(center.y),px(preview.range)); ctx.stroke()
    if (preview.ok) {
      // Solid green = newly covered route; red crosses = coverage lost.
      // Shape and line style carry the comparison without relying on hue.
      ctx.fillStyle = '#72d9b4'
      for (const cell of preview.gained) ctx.fillRect(cell.cx*CELL_PX+10,cell.cy*CELL_PX+10,14,14)
      ctx.strokeStyle = '#ff9b8b'; ctx.lineWidth=2
      for (const cell of preview.lost) { const at=cellCenter(cell); const x=px(at.x), y=px(at.y); ctx.beginPath();ctx.moveTo(x-5,y-5);ctx.lineTo(x+5,y+5);ctx.moveTo(x+5,y-5);ctx.lineTo(x-5,y+5);ctx.stroke() }
      ctx.fillStyle = 'rgba(229,192,123,0.85)'
      for(const cell of preview.after) {const at=cellCenter(cell);circle(ctx,px(at.x),px(at.y),2.5);ctx.fill()}
      ctx.lineWidth=1
    }
  }

  if (ui.abilitySelection && ui.abilitySelection !== 'gold_rush') {
    const def = ABILITIES[ui.abilitySelection]
    if (ui.abilitySelection === 'rampart') {
      drawRampartGhost(ctx, c, rampartRefusal(session.state, map, c) === null)
      return
    }
    const aid = ui.abilitySelection === 'battle_standard'
    const center = cellCenter(c)
    ctx.fillStyle = aid ? 'rgba(255, 214, 122, 0.12)' : 'rgba(255, 95, 60, 0.15)'
    ctx.strokeStyle = aid ? 'rgba(255, 214, 122, 0.7)' : 'rgba(255, 95, 60, 0.5)'
    ctx.beginPath()
    ctx.arc(px(center.x), px(center.y), px(def.radius), 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

/** First-run help: corner brackets and a falling pointer on good ground. */
/** The layout of the last try at this battlefield: outlines, waiting. */
export function drawPlanned(ctx: CanvasRenderingContext2D, planned: readonly { type: TowerType; cell: CellPos }[]): void {
  ctx.save()
  for (const { type, cell } of planned) {
    const x = cell.cx * CELL_PX
    const y = cell.cy * CELL_PX
    ctx.globalAlpha = 0.75
    ctx.strokeStyle = COLORS.towers[type]
    ctx.lineWidth = 1.2
    ctx.setLineDash([4, 4])
    roundRect(ctx, x + 4.5, y + 4.5, CELL_PX - 9, CELL_PX - 9, 5)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 0.38
    ctx.save()
    ctx.translate(x + CELL_PX / 2, y + CELL_PX / 2)
    drawTowerBody(ctx, { type, tier: 1, spec: null, id: 0 }, -Math.PI / 2, 0)
    ctx.restore()
  }
  ctx.restore()
}

export function drawGuideCells(ctx: CanvasRenderingContext2D, cells: readonly CellPos[], t: number): void {
  ctx.save()
  ctx.lineCap = 'round'
  cells.forEach((c, i) => {
    const x = (c.cx + 0.5) * CELL_PX
    const y = (c.cy + 0.5) * CELL_PX
    const beat = 0.5 + 0.5 * Math.sin(t / 380 - i * 0.9)
    const half = CELL_PX * (0.4 + 0.05 * beat)
    const arm = CELL_PX * 0.16
    ctx.fillStyle = `rgba(152, 212, 107, ${0.1 + 0.12 * beat})`
    ctx.fillRect(x - half, y - half, half * 2, half * 2)
    for (const [color, width] of [['#0b1016', 5], ['#c5ef8f', 2.4]] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        ctx.moveTo(x + sx * half, y + sy * (half - arm))
        ctx.lineTo(x + sx * half, y + sy * half)
        ctx.lineTo(x + sx * (half - arm), y + sy * half)
      }
      const tip = y + 5 - 6 * beat
      ctx.moveTo(x - 6, tip - 6)
      ctx.lineTo(x, tip)
      ctx.lineTo(x + 6, tip - 6)
      ctx.stroke()
    }
  })
  ctx.restore()
}

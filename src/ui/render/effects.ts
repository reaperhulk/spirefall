// The effects pass: projectiles, muzzle flashes, impacts, floating text and
// every other transient the session queues up for a frame.


import { ABILITIES } from '../../data/content'
import { getRunMap } from '../../engine/mapgen'
import { MAP_WIDTH } from '../../data/maps'
import type { GameSession } from '../session'
import { settings } from '../settings'
import { CAIRN_STRIKE } from '../../data/biomes'
import { GRAVE_LIGHT } from './cairns'
import { circle, ellipse, glow, px } from './primitives'
import { CELL_PX, COLORS } from './theme'
export function drawEffects(ctx: CanvasRenderingContext2D, session: GameSession): void {
  const now = performance.now()
  for (const fx of session.effects) {
    const age = (now - fx.t0) / fx.dur
    if (age > 1 || age < 0) continue // future-scheduled effects wait their turn
    const fade = 1 - age
    switch (fx.kind) {
      case 'special': {
        if (!fx.to || !fx.from || !fx.spec) break
        const x = px(fx.to.x), y = px(fx.to.y), r = 5 + age * 14
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(Math.atan2(fx.to.y - fx.from.y, fx.to.x - fx.from.x))
        ctx.globalAlpha = fade * 0.8
        ctx.strokeStyle = '#f1dfa9'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        switch (fx.spec) {
          case 'volley':
            for (const dy of [-5, 0, 5]) { ctx.moveTo(-r, dy); ctx.lineTo(3, dy) }
            break
          case 'longbow': ctx.moveTo(-r * 2, 0); ctx.lineTo(r, 0); break
          case 'mortar': ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.moveTo(r / 2, 0); ctx.arc(0, 0, r / 2, 0, Math.PI * 2); break
          case 'breaker':
            for (const sign of [-1, 1]) { ctx.moveTo(0, sign * r); ctx.lineTo(sign * r / 2, sign * 3); ctx.lineTo(sign * r, sign * 7) }
            break
          case 'blizzard':
            ctx.strokeStyle = '#a9eeff'
            for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) }
            break
          case 'caltrops': for (let i = 0; i < 5; i++) { const a = i * 1.257; ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) } break
          case 'mantrap': for (const sign of [-1, 1]) { ctx.moveTo(-r, sign * (1 - age) * 10); ctx.quadraticCurveTo(0, sign * (4 + (1 - age) * 12), r, sign * (1 - age) * 10) } break
          case 'permafrost': ctx.strokeStyle = '#a9eeff'; ctx.rect(-r, -4, r * 2, 8); break
          case 'lattice': ctx.strokeStyle = '#dac4ff'; ctx.moveTo(-r, 0); ctx.lineTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.closePath(); break
          case 'capacitor': ctx.strokeStyle = '#dac4ff'; ctx.arc(0, 0, r, -0.8, 0.8); ctx.moveTo(-r * 0.7, r * 0.7); ctx.arc(0, 0, r, Math.PI - 0.8, Math.PI + 0.8); break
          case 'executor':
            for (const sign of [-1, 1]) { ctx.moveTo(sign * r, -r); ctx.lineTo(sign * r, r) }
            ctx.moveTo(-r / 2, 0); ctx.lineTo(r / 2, 0); break
          case 'overpen':
            for (const dy of [-2, 2]) { ctx.moveTo(-r, dy); ctx.lineTo(r * 2, dy) }
            break
          case 'momentum':
            for (const dx of [-5, 3, 11]) { ctx.moveTo(dx - 5, -5); ctx.lineTo(dx, 0); ctx.lineTo(dx - 5, 5) }
            break
          case 'skyhook': ctx.moveTo(-r * 2, 0); ctx.lineTo(0, 0); for (const s of [-1, 1]) { ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.4, s * r, r, s * r * 0.4) } break
          case 'thunderclap': for (const k of [0.6, 1, 1.4]) { ctx.moveTo(r * k, 0); ctx.arc(0, 0, r * k, 0, Math.PI * 2) } break
          case 'glacier': ctx.strokeStyle = '#a9eeff'; for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) } break
          case 'backlash': ctx.strokeStyle = '#dac4ff'; for (let i = 0; i <= 9; i++) { const k = r * (i % 2 ? 1 : 0.35); ctx.lineTo(Math.cos(i * 0.7) * k, Math.sin(i * 0.7) * k) } break
          case 'trophy': for (const s of [-1, 1]) { ctx.moveTo(0, 0); ctx.lineTo(s * r * 0.5, -r * 0.7); ctx.lineTo(s * r, -r); ctx.moveTo(s * r * 0.5, -r * 0.7); ctx.lineTo(s * r * 0.9, -r * 0.3) } break
          case 'impaler': ctx.moveTo(-r * 0.4, r); ctx.lineTo(0, -r); ctx.lineTo(r * 0.4, r); break
          case 'sunlance': ctx.strokeStyle = '#ffd98a'; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) } break
          case 'skewer': ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(r - 5, -6); ctx.lineTo(r, 0); ctx.lineTo(r - 5, 6); break
        }
        ctx.stroke()
        ctx.restore()
        break
      }
      case 'beam': {
        if (!fx.from || !fx.to) break
        ctx.strokeStyle = fx.color ?? '#ffffff'
        ctx.globalAlpha = fade
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(px(fx.from.x), px(fx.from.y))
        ctx.lineTo(px(fx.to.x), px(fx.to.y))
        ctx.stroke()
        break
      }
      case 'shell': {
        // A cannonball lobbed along a shallow arc, trailing smoke.
        if (!fx.from || !fx.to) break
        const x = px(fx.from.x + (fx.to.x - fx.from.x) * age)
        const y = px(fx.from.y + (fx.to.y - fx.from.y) * age) - Math.sin(age * Math.PI) * 10
        for (let i = 1; i <= 3; i++) {
          const ta = age - i * 0.09
          if (ta <= 0) continue
          const sx2 = px(fx.from.x + (fx.to.x - fx.from.x) * ta)
          const sy2 = px(fx.from.y + (fx.to.y - fx.from.y) * ta) - Math.sin(ta * Math.PI) * 10
          ctx.fillStyle = '#9a938a'
          ctx.globalAlpha = 0.22 * (1 - i / 3.5) * fade
          circle(ctx, sx2, sy2, 2.5 + i * 1.1)
          ctx.fill()
        }
        ctx.globalAlpha = 1
        glow(ctx, x, y, fx.crit ? 12 : 8, (fx.color ?? COLORS.towers.cannon), 0.55)
        ctx.fillStyle = fx.crit ? '#ffffff' : '#2c2418'
        circle(ctx, x, y, fx.crit ? 4.5 : 3.5)
        ctx.fill()
        ctx.strokeStyle = (fx.color ?? COLORS.towers.cannon)
        ctx.lineWidth = 1.5
        circle(ctx, x, y, fx.crit ? 4.5 : 3.5)
        ctx.stroke()
        ctx.lineWidth = 1
        break
      }
      case 'coin': {
        // A gold coin on a lobbed arc (mint payout → treasury corner), or a
        // bounce-in-place glint where an elite fell. Spin via ellipse squash.
        if (!fx.from || !fx.to) break
        const x = px(fx.from.x + (fx.to.x - fx.from.x) * age)
        const y = px(fx.from.y + (fx.to.y - fx.from.y) * age) - Math.sin(age * Math.PI) * 16
        const squash = Math.abs(Math.sin(age * 9))
        ctx.globalAlpha = fade
        glow(ctx, x, y, 6, '#e0af68', 0.4 * fade)
        ctx.fillStyle = '#e5c07b'
        ellipse(ctx, x, y, 3, 1 + 2 * squash)
        ctx.fill()
        ctx.strokeStyle = '#8a6a2a'
        ellipse(ctx, x, y, 3, 1 + 2 * squash)
        ctx.stroke()
        ctx.globalAlpha = 1
        break
      }
      case 'tracer': {
        // Sniper round: hot line that collapses toward the target, slug at the tip.
        if (!fx.from || !fx.to) break
        const tipX = px(fx.from.x + (fx.to.x - fx.from.x) * Math.min(1, age * 2))
        const tipY = px(fx.from.y + (fx.to.y - fx.from.y) * Math.min(1, age * 2))
        ctx.strokeStyle = fx.color ?? '#73daca'
        ctx.globalAlpha = fade
        ctx.lineWidth = fx.crit ? 2.5 : 1.5
        ctx.beginPath()
        ctx.moveTo(px(fx.from.x), px(fx.from.y))
        ctx.lineTo(tipX, tipY)
        ctx.stroke()
        ctx.globalAlpha = 1
        glow(ctx, tipX, tipY, fx.crit ? 10 : 7, fx.color ?? '#73daca', fade)
        ctx.fillStyle = '#ffffff'
        ctx.globalAlpha = fade
        circle(ctx, tipX, tipY, fx.crit ? 3 : 2)
        ctx.fill()
        ctx.lineWidth = 1
        break
      }
      case 'bolt': {
        // Arrow bolt: a short dart racing the whole distance in one blink.
        if (!fx.from || !fx.to) break
        const bx = fx.from.x + (fx.to.x - fx.from.x) * age
        const by = fx.from.y + (fx.to.y - fx.from.y) * age
        const angle = Math.atan2(fx.to.y - fx.from.y, fx.to.x - fx.from.x)
        ctx.save()
        ctx.translate(px(bx), px(by))
        ctx.rotate(angle)
        ctx.strokeStyle = fx.color ?? COLORS.towers.arrow
        ctx.lineWidth = fx.crit ? 2.5 : 1.5
        ctx.beginPath()
        ctx.moveTo(-5, 0)
        ctx.lineTo(3, 0)
        ctx.stroke()
        ctx.fillStyle = fx.color ?? COLORS.towers.arrow
        ctx.beginPath()
        ctx.moveTo(5, 0)
        ctx.lineTo(1, -2)
        ctx.lineTo(1, 2)
        ctx.closePath()
        ctx.fill()
        glow(ctx, 3, 0, 6, fx.color ?? COLORS.towers.arrow, 0.5)
        ctx.restore()
        ctx.lineWidth = 1
        break
      }
      case 'arc': {
        // Tesla lightning: a jagged 3-segment arc that flickers as it fades.
        if (!fx.from || !fx.to) break
        const fxp = { x: px(fx.from.x), y: px(fx.from.y) }
        const txp = { x: px(fx.to.x), y: px(fx.to.y) }
        const dx = txp.x - fxp.x
        const dy = txp.y - fxp.y
        const len = Math.max(1, Math.hypot(dx, dy))
        const nx = -dy / len
        const ny = dx / len
        // Two-pass additive lightning: a wide soft haze under a hot core.
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        for (const [width, color, a] of [
          [fx.crit ? 7 : 5, fx.color ?? COLORS.towers.tesla, fade * 0.35],
          [fx.crit ? 3 : 2, '#e8ddff', fade],
        ] as const) {
          ctx.strokeStyle = color
          ctx.globalAlpha = a
          ctx.lineWidth = width
          ctx.beginPath()
          ctx.moveTo(fxp.x, fxp.y)
          for (const [t, wobble] of [
            [0.3, 7],
            [0.55, -6],
            [0.8, 5],
          ] as const) {
            const jitter = Math.sin(fx.t0 * 13 + t * 40) * 2
            ctx.lineTo(fxp.x + dx * t + nx * (wobble + jitter), fxp.y + dy * t + ny * (wobble + jitter))
          }
          ctx.lineTo(txp.x, txp.y)
          ctx.stroke()
        }
        ctx.restore()
        glow(ctx, txp.x, txp.y, 9, fx.color ?? COLORS.towers.tesla, fade * 0.8)
        ctx.lineWidth = 1
        break
      }
      case 'flash': {
        // Muzzle flash: a hot additive pop at the firing tower.
        if (!fx.at) break
        glow(ctx, px(fx.at.x), px(fx.at.y), 6 + (1 - fade) * 9, fx.color ?? '#ffffff', fade * 0.9)
        break
      }
      case 'splash': {
        if (!fx.at) break
        ctx.strokeStyle = COLORS.towers.cannon
        ctx.globalAlpha = fade
        ctx.beginPath()
        ctx.arc(px(fx.at.x), px(fx.at.y), px(900) * age + 4, 0, Math.PI * 2)
        ctx.stroke()
        break
      }
      case 'meteor': {
        if (!fx.at) break
        const mx = px(fx.at.x)
        const my = px(fx.at.y)
        const radius = px(ABILITIES.meteor.radius)
        // The damage lands on the tick it is cast, so the fall is over in a
        // blink: a white-hot streak that is still burning as the ground goes.
        const streak = 1 - age * 5
        if (streak > 0) {
          for (const [width, color] of [[20, '#ff5f3c'], [10, '#ffb36b'], [4, '#fff6dc']] as const) {
            ctx.strokeStyle = color
            ctx.globalAlpha = streak * 0.85
            ctx.lineWidth = width * streak
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(mx + 130 * streak, my - 250 * streak)
            ctx.lineTo(mx, my)
            ctx.stroke()
          }
          ctx.lineCap = 'butt'
        }
        const out = 1 - (1 - age) ** 3
        // Scorched ground, cooling from orange to nothing.
        ctx.globalAlpha = fade * 0.45
        ctx.fillStyle = '#ff5f3c'
        circle(ctx, mx, my, radius * Math.min(1, 0.4 + out))
        ctx.fill()
        glow(ctx, mx, my, radius * 1.1, '#ff7a3c', fade * 0.9)
        glow(ctx, mx, my, radius * 0.6, '#ffe0ab', Math.max(0, 1 - age * 2.2))
        // The ring stops at the true blast radius.
        ctx.globalAlpha = fade
        ctx.strokeStyle = '#ffd9a0'
        ctx.lineWidth = 1 + 4 * fade
        circle(ctx, mx, my, radius * out)
        ctx.stroke()
        ctx.lineWidth = 1
        if (!settings.reducedMotion) {
          for (let i = 0; i < 14; i++) {
            const a = i * 2.4 + 0.3
            const d = radius * out * (0.5 + ((i * 29) % 13) / 16)
            const lift = Math.sin(Math.min(1, age * 1.3) * Math.PI) * (14 + ((i * 17) % 22))
            ctx.globalAlpha = Math.min(1, fade * 1.6)
            ctx.fillStyle = i % 3 ? '#4a3530' : '#ffb36b'
            const size = 2 + (i % 4)
            ctx.fillRect(mx + Math.cos(a) * d - size / 2, my + Math.sin(a) * d * 0.8 - lift - size / 2, size, size)
          }
        }
        ctx.globalAlpha = 1
        break
      }
      case 'nova': {
        if (!fx.at) break
        const x = px(fx.at.x), y = px(fx.at.y)
        const radius = px(ABILITIES.frost_nova.radius)
        const out = 1 - (1 - age) ** 3
        ctx.save()
        // Rime left on the ground, thinning as it melts.
        ctx.globalAlpha = fade * 0.22
        ctx.fillStyle = '#bfeaff'
        circle(ctx, x, y, radius * out)
        ctx.fill()
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = COLORS.towers.frost
        ctx.globalAlpha = fade
        ctx.lineWidth = 1 + 5 * fade
        circle(ctx, x, y, radius * out)
        ctx.stroke()
        // Six crystal arms race out with the ring and branch.
        ctx.strokeStyle = '#eaf7ff'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + 0.26
          const at = (d: number, turn = 0): [number, number] => [x + Math.cos(a + turn) * d, y + Math.sin(a + turn) * d]
          ctx.moveTo(...at(8))
          ctx.lineTo(...at(radius * out * 0.94))
          for (const along of [0.45, 0.7]) {
            const stem = radius * out * along
            for (const turn of [-0.22, 0.22]) {
              ctx.moveTo(...at(stem))
              ctx.lineTo(...at(stem * 1.24, turn))
            }
          }
        }
        ctx.stroke()
        ctx.restore()
        ctx.lineWidth = 1
        break
      }
      case 'float': {
        if (!fx.at || !fx.text) break
        ctx.font = `bold ${10 + (fx.weight ?? 1) * 2 + (fx.weight ? 2 : 0)}px ui-monospace, monospace`
        ctx.textAlign = 'center'
        ctx.fillStyle = fx.color ?? '#ffffff'
        // Hold, then fade; outlined so pale text survives pale ground.
        ctx.globalAlpha = Math.min(1, fade * 1.8)
        ctx.strokeStyle = 'rgba(9, 12, 18, 0.85)'
        ctx.lineWidth = 3
        // Whole on the board, even over the entrance hard against its edge.
        const half = ctx.measureText(fx.text).width / 2 + 4
        const x = Math.max(half, Math.min(MAP_WIDTH * CELL_PX - half, px(fx.at.x)))
        const y = Math.max(16, px(fx.at.y) - 14 - age * 16)
        ctx.strokeText(fx.text, x, y)
        ctx.lineWidth = 1
        ctx.fillText(fx.text, x, y)
        ctx.textAlign = 'left'
        break
      }
      case 'ring': {
        // Settles inward onto the plate, so building reads as landing.
        if (!fx.at) break
        const r = CELL_PX * (0.95 - 0.4 * (1 - fade * fade))
        ctx.strokeStyle = fx.color ?? '#ffffff'
        ctx.globalAlpha = fade
        ctx.lineWidth = 2.5
        circle(ctx, px(fx.at.x), px(fx.at.y), r)
        ctx.stroke()
        ctx.lineWidth = 1
        glow(ctx, px(fx.at.x), px(fx.at.y), CELL_PX * 0.8, fx.color ?? '#ffffff', fade * 0.6)
        break
      }
      case 'rise': {
        if (!fx.at) break
        ctx.fillStyle = fx.color ?? '#ffffff'
        for (let i = 0; i < 8; i++) {
          const local = Math.min(1, age * 1.5 - i * 0.06)
          if (local <= 0) continue
          const x = px(fx.at.x) + (((i * 37) % 23) / 23 - 0.5) * CELL_PX * 0.8
          const y = px(fx.at.y) + CELL_PX * 0.35 - local * CELL_PX * 1.1
          ctx.globalAlpha = 1 - local
          ctx.fillRect(x - 1, y - 2.5, 2, 5)
        }
        break
      }
      case 'soul': {
        if (!fx.from || !fx.to) break
        // Rises off the body, then goes home the long way round.
        const go = age * age
        const x = px(fx.from.x + (fx.to.x - fx.from.x) * go) + Math.sin(age * 9) * 4 * fade
        const y = px(fx.from.y + (fx.to.y - fx.from.y) * go) - Math.sin(age * Math.PI) * 14
        glow(ctx, x, y, 8, GRAVE_LIGHT, 0.7)
        ctx.fillStyle = '#eafff6'
        ctx.globalAlpha = 0.9
        ellipse(ctx, x, y, 1.6, 2.6)
        ctx.fill()
        ctx.globalAlpha = 1
        break
      }
      case 'gravefire': {
        if (!fx.at) break
        const x = px(fx.at.x), y = px(fx.at.y)
        const r = px(CAIRN_STRIKE) * (1 - (1 - age) ** 3)
        glow(ctx, x, y, 24 + r * 0.5, GRAVE_LIGHT, fade * 0.7)
        ctx.strokeStyle = GRAVE_LIGHT
        for (const [lag, width] of [[0, 3], [0.12, 1.4]] as const) {
          if (age <= lag) continue
          ctx.globalAlpha = fade * 0.8
          ctx.lineWidth = width
          circle(ctx, x, y, r * (1 - lag))
          ctx.stroke()
        }
        // Tongues of it standing along the front.
        ctx.fillStyle = '#d8ffec'
        for (let i = 0; i < 14; i++) {
          const a = i * 0.449
          const tall = 7 * fade * (1 + (i % 3) * 0.4)
          ellipse(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r - tall / 2, 1.8, tall)
          ctx.fill()
        }
        break
      }
      case 'dust': {
        if (!fx.at) break
        ctx.fillStyle = '#b9ae9a'
        for (let i = 0; i < 7; i++) {
          const a = (i * Math.PI * 2) / 7 + 0.4
          const d = 5 + age * 15
          ctx.globalAlpha = fade * 0.45
          circle(ctx, px(fx.at.x) + Math.cos(a) * d, px(fx.at.y) + Math.sin(a) * d * 0.7, 3 + age * 5)
          ctx.fill()
        }
        break
      }
      case 'collapse': {
        // The end of a run is the loudest beat in the game: a white flash off
        // the core, masonry thrown clear, and dust rolling across the field.
        if (!fx.at) break
        const x = px(fx.at.x), y = px(fx.at.y)
        glow(ctx, x, y, 40 + age * 170, '#ff8365', fade * 0.9)
        glow(ctx, x, y, 26 + age * 60, '#fff2cc', Math.max(0, 1 - age * 2.5))
        for (const [delay, color] of [[0, '#ffd9a0'], [0.14, '#ff8365']] as const) {
          const wave = age - delay
          if (wave <= 0) continue
          ctx.strokeStyle = color
          ctx.globalAlpha = fade * 0.7
          ctx.lineWidth = 3 * fade + 0.5
          circle(ctx, x, y, 16 + wave * 230)
          ctx.stroke()
        }
        ctx.lineWidth = 1
        if (!settings.reducedMotion) {
          for (let i = 0; i < 16; i++) {
            const throwX = -(20 + ((i * 53) % 90)) * age * 1.3 + (i % 3) * 7
            const lift = (60 + ((i * 29) % 50)) * age - 150 * age * age
            const size = 3 + (i % 4)
            ctx.globalAlpha = Math.min(1, fade * 2)
            ctx.save()
            ctx.translate(x + throwX, y - lift)
            ctx.rotate(age * (4 + (i % 5)))
            ctx.fillStyle = i % 2 ? '#7f929c' : '#566978'
            ctx.fillRect(-size / 2, -size / 2, size, size)
            ctx.restore()
          }
        }
        ctx.fillStyle = '#8d8478'
        for (let i = 0; i < 6; i++) {
          ctx.globalAlpha = fade * 0.3
          circle(ctx, x - i * 14 * age * 2, y + 16 + (i % 2) * 6, 8 + age * 20)
          ctx.fill()
        }
        break
      }
      case 'triumph': {
        // Dawn off the Spire: a pillar of light, rings rolling back down the
        // road the horde took, and embers going up like lanterns.
        if (!fx.at) break
        const x = px(fx.at.x), y = px(fx.at.y)
        const swell = Math.min(1, age * 5) * Math.min(1, fade * 3)
        const pillar = ctx.createLinearGradient(x - 26, 0, x + 26, 0)
        pillar.addColorStop(0, 'rgba(255, 224, 160, 0)')
        pillar.addColorStop(0.5, 'rgba(255, 240, 205, 0.75)')
        pillar.addColorStop(1, 'rgba(255, 224, 160, 0)')
        ctx.globalAlpha = swell
        ctx.fillStyle = pillar
        ctx.fillRect(x - 26, 0, 52, y + 10)
        glow(ctx, x, y, 90, '#ffd67a', swell * 0.8)
        if (settings.reducedMotion) break
        ctx.strokeStyle = '#ffe0a0'
        for (const delay of [0, 0.16, 0.32]) {
          const wave = (age - delay) / 0.6
          if (wave <= 0 || wave >= 1) continue
          ctx.globalAlpha = (1 - wave) * 0.6
          ctx.lineWidth = 1 + 3 * (1 - wave)
          circle(ctx, x, y, 20 + wave * CELL_PX * 24)
          ctx.stroke()
        }
        ctx.lineWidth = 1
        const board = getRunMap(session.state)
        for (let i = 0; i < 44; i++) {
          const life = age * 1.5 - ((i * 37) % 50) / 100
          if (life <= 0 || life >= 1) continue
          const ex = ((i * 149) % 100) / 100 * board.width * CELL_PX + Math.sin(life * 5 + i) * 9
          const ey = board.height * CELL_PX * (1.02 - life * (0.5 + (i % 5) * 0.1))
          ctx.globalAlpha = Math.sin(life * Math.PI)
          ctx.fillStyle = i % 3 ? '#ffd67a' : '#ff9e64'
          circle(ctx, ex, ey, 1.4 + (i % 3) * 0.7)
          ctx.fill()
          if (i % 4 === 0) glow(ctx, ex, ey, 9, '#ffb45c', 0.5)
        }
        break
      }
      case 'banner': {
        if (!fx.text) break
        const map = getRunMap(session.state)
        const mid = (map.width * CELL_PX) / 2
        const y = map.height * CELL_PX * 0.24
        const show = Math.min(1, age * 7, (1 - age) * 4)
        const slide = settings.reducedMotion ? 0 : (1 - Math.min(1, age * 7)) * 10
        const half = 230
        const band = ctx.createLinearGradient(mid - half, 0, mid + half, 0)
        band.addColorStop(0, 'rgba(9, 12, 18, 0)')
        band.addColorStop(0.25, 'rgba(9, 12, 18, 0.72)')
        band.addColorStop(0.75, 'rgba(9, 12, 18, 0.72)')
        band.addColorStop(1, 'rgba(9, 12, 18, 0)')
        ctx.globalAlpha = show
        ctx.fillStyle = band
        ctx.fillRect(mid - half, y - 21, half * 2, fx.sub ? 50 : 32)
        ctx.textAlign = 'center'
        ctx.fillStyle = fx.color ?? '#ffffff'
        ctx.font = '700 21px "Segoe UI", system-ui, sans-serif'
        ctx.fillText(fx.text.toUpperCase(), mid, y + 3 + slide)
        if (fx.sub) {
          ctx.font = '12px "Segoe UI", system-ui, sans-serif'
          ctx.fillStyle = '#d8dee9'
          ctx.fillText(fx.sub, mid, y + 20 + slide, half * 2 - 60)
        }
        ctx.textAlign = 'left'
        break
      }
      case 'heal': {
        if (!fx.at) break
        ctx.strokeStyle = '#9ece6a'
        ctx.globalAlpha = fade * 0.7
        ctx.beginPath()
        ctx.arc(px(fx.at.x), px(fx.at.y), px(1800) * age, 0, Math.PI * 2)
        ctx.stroke()
        break
      }
      case 'death': {
        if (!fx.at) break
        ctx.strokeStyle = '#ffd76e'
        ctx.globalAlpha = fade
        ctx.beginPath()
        ctx.arc(px(fx.at.x), px(fx.at.y), 4 + age * 10, 0, Math.PI * 2)
        ctx.stroke()
        break
      }
      case 'burst': {
        // The fallen comes apart: colored shards, more of them for bigger
        // creatures, shaped by what killed it.
        if (!fx.at) break
        const weight = fx.weight ?? 1
        const x = px(fx.at.x), y = px(fx.at.y)
        const color = fx.element === 'ice' ? '#c4f1ff' : fx.element === 'fire' ? '#ff9a4d' : (fx.color ?? '#ffd76e')
        const reach = [0, 15, 27, 62][weight]!
        const out = 1 - (1 - age) ** 2.4 // thrown hard, then drag
        glow(ctx, x, y, reach * (0.4 + age), color, fade * 0.7)
        const spin = fx.t0 % (Math.PI * 2)
        const count = [0, 5, 10, 22][weight]!
        for (let i = 0; i < count; i++) {
          const n = ((i * 37 + Math.floor(fx.t0)) % 17) / 17
          const a = spin + (i * Math.PI * 2) / count + n * 0.7
          const d = 3 + out * reach * (0.55 + n * 0.6)
          const sx = x + Math.cos(a) * d
          // Embers climb; feathers drift down; everything else stays flat.
          const sy = y + Math.sin(a) * d + (fx.element === 'fire' ? -age * 16 : fx.element === 'air' ? age * age * 22 : 0)
          ctx.globalAlpha = fade
          ctx.fillStyle = i % 3 === 0 && fx.color ? fx.color : color
          const size = (weight === 1 ? 2.4 : 2.6 + n * 2.2) * (0.35 + 0.65 * fade)
          if (fx.element === 'ice' || weight > 1) {
            ctx.beginPath()
            ctx.moveTo(sx + Math.cos(a) * size * 1.8, sy + Math.sin(a) * size * 1.8)
            ctx.lineTo(sx + Math.cos(a + 2.2) * size, sy + Math.sin(a + 2.2) * size)
            ctx.lineTo(sx + Math.cos(a - 2.2) * size, sy + Math.sin(a - 2.2) * size)
            ctx.closePath()
          } else circle(ctx, sx, sy, Math.max(0.5, size))
          ctx.fill()
        }
        if (weight > 1) {
          ctx.globalAlpha = fade * 0.8
          ctx.strokeStyle = color
          ctx.lineWidth = weight * fade + 0.5
          circle(ctx, x, y, 6 + out * reach * 1.1)
          ctx.stroke()
          ctx.lineWidth = 1
        }
        break
      }
      case 'spire_hit': {
        if (settings.reducedMotion) break // no full-screen flashes
        ctx.fillStyle = '#db4b4b'
        ctx.globalAlpha = fade * 0.25
        const map = getRunMap(session.state)
        ctx.fillRect(0, 0, map.width * CELL_PX, map.height * CELL_PX)
        break
      }
      case 'gold_rush': {
        if (settings.reducedMotion) break // no full-screen flashes
        ctx.fillStyle = '#ffd76e'
        ctx.globalAlpha = fade * 0.15
        const map = getRunMap(session.state)
        ctx.fillRect(0, 0, map.width * CELL_PX, map.height * CELL_PX)
        break
      }
    }
    ctx.globalAlpha = 1
  }
}

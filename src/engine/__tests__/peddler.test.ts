import { describe, expect, it } from 'vitest'
import { RELICS } from '../../data/content'
import { BOTS } from '../../harness/bots'
import { richMeta } from '../../harness/scenarios'
import { assertInvariants } from '../invariants'
import { getRunMap } from '../mapgen'
import { createMeta, createRun } from '../meta'
import { applyWare, oilTarget, peddlerArrives, peddlerDue, WARES } from '../peddler'
import { step } from '../step'
import type { GameEvent, RunState, Tower, WareId } from '../types'

function visited(seed = 'cart', wave = 8): RunState {
  const s = structuredClone(createRun(createMeta(), seed, 'verdant'))
  s.wave = wave
  s.gold = 5000
  peddlerArrives(s, [])
  return s
}

describe('the peddler', () => {
  it('comes after wave 8 and every fifth from there, but not on the crowded one, nor before rules 17', () => {
    const s = createRun(createMeta(), 'when', 'verdant')
    const waves = Array.from({ length: 34 }, (_, i) => i).filter((wave) => peddlerDue({ ...s, wave }))
    expect(waves).toEqual([8, 13, 23, 28, 33])
    expect(peddlerDue({ ...s, wave: 8, rulesVersion: 16 })).toBe(false)
  })

  it('shows three different wares, a relic first, the same for the same seed', () => {
    const s = visited()
    const wares = s.peddler!.wares
    expect(wares).toHaveLength(3)
    expect(new Set(wares.map((w) => w.ware)).size).toBe(3)
    expect(wares[0]!.ware).toBe('relic')
    expect(RELICS[wares[0]!.relic!].rarity).not.toBe('legendary')
    expect(visited().peddler).toEqual(s.peddler)
    expect(visited('cart-2').peddler).not.toEqual(s.peddler)
  })

  it('never sells a relic already held or on offer', () => {
    for (let i = 0; i < 60; i++) {
      const s = structuredClone(createRun(createMeta(), `dup-${i}`, 'verdant'))
      s.wave = 8
      s.relics = ['longsight', 'quickdraw', 'caravan']
      s.relicOffer = ['overclock', 'keen_sights', 'shatter']
      peddlerArrives(s, [])
      expect([...s.relics, ...s.relicOffer]).not.toContain(s.peddler!.wares[0]!.relic)
    }
  })

  it('draws up off the road on open ground', () => {
    for (let i = 0; i < 20; i++) {
      const s = visited(`pitch-${i}`)
      const map = getRunMap(s)
      const { cx, cy } = s.peddler!.cell
      expect(map.rocks[cy * map.width + cx]).toBeFalsy()
      expect([cx, cy]).not.toEqual([map.spire.cx, map.spire.cy])
    }
  })

  it('sells each ware once, for gold, and leaves with the next wave', () => {
    const s = visited()
    const { price, relic } = s.peddler!.wares[0]!
    const bought = step(s, [{ type: 'buy_ware', index: 0 }])
    expect(bought.state.gold).toBe(5000 - price)
    expect(bought.state.relics).toEqual([relic])
    expect(bought.state.waresBought).toBe(1)
    expect(s.peddler!.wares[0]!.sold).toBeUndefined() // the input state is untouched
    const again = step(bought.state, [{ type: 'buy_ware', index: 0 }])
    expect(again.state.gold).toBe(5000 - price)
    expect(again.events).toContainEqual(expect.objectContaining({ type: 'command_rejected' }))
    expect(step(bought.state, [{ type: 'start_wave' }]).state.peddler).toBeUndefined()
  })

  it('refuses without the gold, off the list, or with a relic waiting', () => {
    const refused = (s: RunState, index: number) => step(s, [{ type: 'buy_ware', index }]).events.some((e) => e.type === 'command_rejected')
    expect(refused({ ...visited(), gold: 10 }, 0)).toBe(true)
    expect(refused(visited(), 3)).toBe(true)
    expect(refused({ ...visited(), relicOffer: ['overclock'] }, 1)).toBe(true)
    expect(refused(createRun(createMeta(), 'none', 'verdant'), 0)).toBe(true)
  })

  it('every ware does what it says', () => {
    const use = (id: WareId) => {
      const s = visited()
      const before = structuredClone(s)
      applyWare(s, id)
      return { s, before }
    }
    const lime = use('mortar')
    expect([lime.s.spireHp, lime.s.spireMaxHp]).toEqual([lime.before.spireHp + 4, lime.before.spireMaxHp + 4])
    expect(use('hourglass').s.mods.abilityCdPct).toBe(10)
    expect(use('loaded_dice').s.mods.critChancePct).toBe(4)
    expect(use('weighted_scales').s.mods.goldPct).toBe(8)
    expect(use('signal_horn').s.mods.bonusCharges).toBe(1)
    const s = visited()
    const tower = (id: number, damageDealt: number, type: Tower['type'] = 'arrow', sworn = false) => ({ id, type, damageDealt, ...(sworn ? { sworn } : {}) }) as Tower
    s.towers = [tower(1, 50), tower(2, 900, 'arrow', true), tower(3, 400), tower(4, 9999, 'mint')]
    expect(oilTarget(s)?.id).toBe(3)
    applyWare(s, 'blessed_oil')
    expect(s.towers.map((t) => t.sworn === true)).toEqual([false, true, true, false])
    expect(Object.values(WARES).every((w) => w.pricePct > 100)).toBe(true)
  })

  it('a whole run that buys everything stays sound and replays the same', () => {
    const play = () => {
      let s = createRun(richMeta(12000), 'shopper', 'verdant')
      const bought: GameEvent[] = []
      for (let i = 0; i < 30000 && s.phase !== 'defeat' && s.wave < 15; i++) {
        const index = s.relicOffer ? -1 : (s.peddler?.wares.findIndex((w) => !w.sold && w.price <= s.gold) ?? -1)
        const r = step(s, index >= 0 ? [{ type: 'buy_ware', index }] : BOTS.balanced(s))
        s = r.state
        if (index >= 0) assertInvariants(s)
        bought.push(...r.events.filter((e) => e.type === 'ware_bought'))
      }
      return { s, bought }
    }
    const a = play()
    expect(a.bought.length).toBeGreaterThan(0)
    expect(play()).toEqual(a)
  })
})

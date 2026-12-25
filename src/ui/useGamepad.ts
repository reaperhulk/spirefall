import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { MAP_HEIGHT, MAP_WIDTH } from '../data/maps'
import type { AbilityId, CellPos, TowerType } from '../engine/types'
import { CROSS, nearestThatWay, PadReader, type PadAction } from './gamepad'
import type { GameSession } from './session'
import { settings } from './settings'
import { SPEEDS, TOWER_KEYS } from './towerCopy'

interface PadOptions {
  sessionRef: RefObject<GameSession>
  hoverRef: RefObject<CellPos | null>
  shopSelection: TowerType | null
  setRockCell: (cell: CellPos | null) => void
  setShopSelection: (type: TowerType | null) => void
  setAbilitySelection: (id: AbilityId | null) => void
  setSelectedTowerId: (id: number | null) => void
  onConnect: () => void
}

const topDialog = (): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].at(-1)

// The keyboard already plays the whole game, so a controller speaks through it.
const key = (name: string, type = 'keydown'): boolean => document.body.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true }))
const bound = (action: string): string => settings.keyBindings[action] ?? action

const KEYS: Partial<Record<PadAction, () => string>> = {
  up: () => 'ArrowUp', down: () => 'ArrowDown', left: () => 'ArrowLeft', right: () => 'ArrowRight',
  ok: () => 'Enter', menu: () => 'Escape', nextEnemy: () => ']', meteor: () => 'q', nova: () => 'w',
  beam: () => bound('b'), execute: () => bound('v'), sell: () => bound('x'), upgrade: () => bound('u'), overcharge: () => bound('o'),
}

function inDialog(dialog: HTMLElement, action: PadAction): void {
  const way = CROSS[action] ?? action
  const here = document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement) ? document.activeElement : null
  if (way === 'back' || way === 'menu') { key('Escape'); return }
  if (way === 'ok') { here?.click(); return }
  if (way !== 'up' && way !== 'down' && way !== 'left' && way !== 'right') return
  if (here instanceof HTMLInputElement && here.type === 'range' && (way === 'left' || way === 'right')) {
    if (way === 'left') here.stepDown()
    else here.stepUp()
    here.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  const items = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href], [tabindex="0"]')]
    .filter((el) => el !== here && el.getClientRects().length > 0)
  const next = items[nearestThatWay((here ?? dialog).getBoundingClientRect(), items.map((el) => el.getBoundingClientRect()), way)] ?? (here ? undefined : items[0])
  if (next) {
    next.focus()
    next.scrollIntoView({ block: 'nearest' })
  } else if (way === 'up' || way === 'down') {
    // Nothing more to choose that way: there may still be more to read.
    let box: HTMLElement | null = here ?? dialog
    while (box && box.scrollHeight <= box.clientHeight + 1) box = box.parentElement
    box?.scrollBy({ top: way === 'up' ? -90 : 90 })
  }
}

export function useGamepad(options: PadOptions): void {
  const latest = useRef(options)
  useLayoutEffect(() => { latest.current = options })
  useEffect(() => {
    let raf = 0
    const readers = new Map<number, PadReader>()

    const act = (action: PadAction): void => {
      const { sessionRef, hoverRef, shopSelection, setShopSelection, setAbilitySelection, setSelectedTowerId } = latest.current
      const dialog = topDialog()
      if (dialog) { inDialog(dialog, action); return }
      const session = sessionRef.current
      if (action === 'back') {
        latest.current.setRockCell(null)
        setShopSelection(null)
        setAbilitySelection(null)
        setSelectedTowerId(null)
      } else if (action === 'wave') key(session.state.phase === 'build' ? ' ' : 'n')
      else if (action === 'pause') session.setSpeed(session.speed === 0 ? 1 : 0)
      else if (action === 'speed') session.setSpeed(SPEEDS[(SPEEDS.indexOf(session.speed) % (SPEEDS.length - 1)) + 1] ?? 1)
      else if (action === 'nextTower' || action === 'prevTower') {
        const open = TOWER_KEYS.filter((t) => session.state.availableTowers.includes(t))
        const at = shopSelection ? open.indexOf(shopSelection) : action === 'nextTower' ? -1 : open.length
        setShopSelection(open[(at + (action === 'nextTower' ? 1 : open.length - 1)) % open.length] ?? null)
        setAbilitySelection(null)
        setSelectedTowerId(null)
        hoverRef.current ??= { cx: Math.floor(MAP_WIDTH / 2), cy: Math.floor(MAP_HEIGHT / 2) }
      } else {
        if (action === 'meteor' || action === 'nova') hoverRef.current ??= { cx: Math.floor(MAP_WIDTH / 2), cy: Math.floor(MAP_HEIGHT / 2) }
        // A button left focused by the mouse must not swallow the press.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        const name = KEYS[action]?.()
        if (name) key(name)
      }
    }

    const poll = (now: number): void => {
      const pads = navigator.getGamepads().filter((p) => p !== null && p.connected)
      raf = pads.length > 0 ? requestAnimationFrame(poll) : 0
      if (document.hidden || !document.hasFocus()) return
      for (const pad of pads) {
        let reader = readers.get(pad!.index)
        if (!reader) readers.set(pad!.index, (reader = new PadReader()))
        const { pressed, released } = reader.read(pad!, now)
        if (pressed.length > 0) document.body.classList.add('pad')
        pressed.forEach(act)
        if (released.includes('beam')) key(bound('b'), 'keyup') // for "hold beam key"
      }
    }
    const connect = (): void => {
      latest.current.onConnect()
      if (raf === 0) raf = requestAnimationFrame(poll)
    }
    const mouse = (): void => document.body.classList.remove('pad')
    window.addEventListener('gamepadconnected', connect)
    window.addEventListener('pointerdown', mouse)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('gamepadconnected', connect)
      window.removeEventListener('pointerdown', mouse)
    }
  }, [])
}

// What a controller's buttons mean, apart from the browser that reports them.
// The standard mapping: https://w3c.github.io/gamepad/#remapping

export type PadAction =
  | 'up' | 'down' | 'left' | 'right'
  | 'ok' | 'back' | 'wave' | 'beam' | 'prevTower' | 'nextTower' | 'nextEnemy' | 'execute'
  | 'speed' | 'menu' | 'pause' | 'sell' | 'upgrade' | 'overcharge' | 'meteor' | 'nova'

const BUTTONS: PadAction[] = ['ok', 'back', 'wave', 'beam', 'prevTower', 'nextTower', 'nextEnemy', 'execute', 'speed', 'menu', 'pause', 'sell', 'upgrade', 'overcharge', 'meteor', 'nova']

export const PAD_HELP: [string, string][] = [
  ['Left stick', 'Move the cursor, or the choice in a window'],
  ['A / B', 'Build, cast, select or press / put down, close'],
  ['X', 'Send the next wave, or call it early'],
  ['Y', 'Spire beam at the cursor'],
  ['LB / RB', 'Previous / next tower to build'],
  ['LT / RT', 'Next enemy / execute'],
  ['Cross ↑ / ↓', 'Upgrade / overcharge the selected tower'],
  ['Cross ← / →', 'Aim Meteor / Frost Nova'],
  ['Select / Start', 'Game speed / menu'],
  ['Stick presses', 'Left pauses, right sells the selected tower'],
]

/** In a window the cross moves the choice, as the stick does. */
export const CROSS: Partial<Record<PadAction, PadAction>> = { upgrade: 'up', overcharge: 'down', meteor: 'left', nova: 'right' }

const TILT = 0.5
const REPEAT_AFTER = 300
const REPEAT_EVERY = 75

export interface PadState {
  buttons: readonly { pressed: boolean }[]
  axes: readonly number[]
}

function tilt(axes: readonly number[]): PadAction | null {
  const [x = 0, y = 0] = axes
  if (Math.max(Math.abs(x), Math.abs(y)) < TILT) return null
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right'
  return y < 0 ? 'up' : 'down'
}

/** Turns polled states into presses and releases; a held stick repeats. */
export class PadReader {
  private held = new Set<PadAction>()
  private leaning: PadAction | null = null
  private repeatAt = 0

  read(pad: PadState, now: number): { pressed: PadAction[]; released: PadAction[] } {
    const pressed: PadAction[] = []
    const released: PadAction[] = []
    BUTTONS.forEach((action, i) => {
      const down = pad.buttons[i]?.pressed ?? false
      if (down === this.held.has(action)) return
      if (down) this.held.add(action)
      else this.held.delete(action)
      ;(down ? pressed : released).push(action)
    })
    const lean = tilt(pad.axes)
    if (lean !== this.leaning) {
      this.leaning = lean
      this.repeatAt = now + REPEAT_AFTER
      if (lean) pressed.push(lean)
    } else if (lean && now >= this.repeatAt) {
      this.repeatAt = now + REPEAT_EVERY
      pressed.push(lean)
    }
    return { pressed, released }
  }
}

export interface Box { left: number; top: number; right: number; bottom: number }

/** Which of these boxes lies that way from here? Near and in line wins. */
export function nearestThatWay(from: Box, boxes: readonly Box[], way: PadAction): number {
  const across = way === 'left' || way === 'right'
  const sign = way === 'left' || way === 'up' ? -1 : 1
  const mid = (b: Box, wide: boolean): number => (wide ? (b.left + b.right) / 2 : (b.top + b.bottom) / 2)
  let best = -1
  let least = Infinity
  boxes.forEach((box, i) => {
    const ahead = (mid(box, across) - mid(from, across)) * sign
    if (ahead < 4) return
    // Overlapping rows and columns count as in line, however wide they are.
    const gap = across
      ? Math.max(0, box.top - from.bottom, from.top - box.bottom)
      : Math.max(0, box.left - from.right, from.left - box.right)
    const score = ahead + gap * 3 + Math.abs(mid(box, !across) - mid(from, !across)) * 0.3
    if (score < least) [best, least] = [i, score]
  })
  return best
}

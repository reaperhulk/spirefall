import { useEffect, useLayoutEffect, useRef, type ComponentProps } from 'react'

const HOLD_AFTER = 380
const HOLD_EVERY = 95

/** A button that acts on a click, and goes on acting while it is held. */
export function HoldButton({ onAct, disabled, ...rest }: Omit<ComponentProps<'button'>, 'onClick'> & { onAct: () => void }) {
  const act = useRef(onAct)
  const timer = useRef(0)
  const held = useRef(false) // it has already repeated: the click at the end adds nothing
  const stop = () => { window.clearTimeout(timer.current); window.clearInterval(timer.current) }
  useLayoutEffect(() => { act.current = onAct })
  // Out of gold, or gone: stop at once, whatever the finger does.
  useEffect(() => { if (disabled) stop() }, [disabled])
  useEffect(() => stop, [])
  return (
    <button
      {...rest}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        stop()
        held.current = false
        const { currentTarget: button, pointerId } = e
        timer.current = window.setTimeout(() => {
          held.current = true
          // The panel may shift as the numbers grow: keep hold of the pointer.
          if (button.isConnected) button.setPointerCapture(pointerId)
          act.current()
          timer.current = window.setInterval(() => act.current(), HOLD_EVERY)
        }, HOLD_AFTER)
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => { if (held.current) e.preventDefault() }}
      onClick={() => {
        if (!held.current) act.current()
        held.current = false
      }}
    />
  )
}

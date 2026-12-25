import { useEffect, useRef } from 'react'
import type { BiomeId } from '../data/biomes'
import { fieldPortrait } from './render'

// A picture of a battlefield, painted by the same code that paints the board.
// Each is made once and kept. They are made one at a time, off the click that
// asked for them, because a full terrain costs a few frames.
const made = new Map<BiomeId, HTMLCanvasElement>()
const waiting: (() => void)[] = []
let busy = false

function next(): void {
  const job = waiting.shift()
  busy = job !== undefined
  if (job) setTimeout(() => { job(); next() }, 16)
}

export function FieldPortrait({ biome }: { biome: BiomeId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    const show = () => {
      const canvas = ref.current
      if (!live || !canvas) return
      let picture = made.get(biome)
      if (!picture) made.set(biome, (picture = fieldPortrait(biome)))
      canvas.width = picture.width
      canvas.height = picture.height
      canvas.getContext('2d')!.drawImage(picture, 0, 0)
      canvas.classList.add('drawn')
    }
    if (made.has(biome)) show()
    else {
      waiting.push(show)
      if (!busy) next()
    }
    return () => { live = false }
  }, [biome])
  return <canvas ref={ref} className="field-portrait" width={384} height={224} aria-hidden="true" />
}

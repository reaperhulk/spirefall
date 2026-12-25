import { describe, expect, it } from 'vitest'
import { nearestThatWay, PadReader } from '../gamepad'

const pad = (down: number[], x = 0, y = 0) => ({ buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })), axes: [x, y] })
const box = (left: number, top: number, w = 80, h = 30) => ({ left, top, right: left + w, bottom: top + h })

describe('a controller', () => {
  it('reports each press and release once, however long it is held', () => {
    const reader = new PadReader()
    expect(reader.read(pad([0, 3]), 0)).toEqual({ pressed: ['ok', 'beam'], released: [] })
    expect(reader.read(pad([0, 3]), 16)).toEqual({ pressed: [], released: [] })
    expect(reader.read(pad([0]), 32)).toEqual({ pressed: [], released: ['beam'] })
  })

  it('steps once on a lean, then repeats while the stick is held over', () => {
    const reader = new PadReader()
    const steps = (from: number, to: number) => {
      let n = 0
      for (let now = from; now < to; now += 16) n += reader.read(pad([], 0.9, 0.2), now).pressed.filter((a) => a === 'right').length
      return n
    }
    expect(steps(0, 290)).toBe(1)
    expect(steps(290, 1000)).toBeGreaterThan(6)
    expect(reader.read(pad([], 0.2, 0.1), 1001).pressed).toEqual([]) // drift is not a lean
    expect(reader.read(pad([], 0.2, -0.8), 1002).pressed).toEqual(['up'])
  })

  it('moves the choice to what lies that way, keeping to the row', () => {
    const rows = [box(100, 0), box(0, 50), box(100, 50), box(300, 50), box(100, 100)]
    const from = rows[2]!
    const to = (way: 'up' | 'down' | 'left' | 'right') => nearestThatWay(from, rows, way)
    expect([to('up'), to('left'), to('right'), to('down')]).toEqual([0, 1, 3, 4])
    expect(nearestThatWay(rows[0]!, rows, 'up')).toBe(-1)
  })
})

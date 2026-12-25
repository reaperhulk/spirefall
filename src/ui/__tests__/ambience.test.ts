import { expect, it, vi } from 'vitest'
import { BIOME_IDS } from '../../data/biomes'
import { SKY } from '../weather'
import { Ambience } from '../ambience'

// A context that only counts: every node accepts every connection, and
// sources remember whether they were ever told to stop.
function countingContext() {
  const clock = { currentTime: 1 }
  const running = new Set<object>()
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn((v: number) => expect(Number.isFinite(v)).toBe(true)),
  })
  const node = () => ({ connect: vi.fn(), gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param() })
  const source = () => {
    const s = { ...node(), start: vi.fn(() => running.add(s)), stop: vi.fn(() => running.delete(s)) }
    return s
  }
  const ctx = Object.assign(clock, {
    sampleRate: 100,
    createGain: node,
    createBiquadFilter: node,
    createStereoPanner: node,
    createOscillator: source,
    createBufferSource: source,
    createBuffer: (_channels: number, length: number, rate: number) => ({ duration: length / rate, getChannelData: () => new Float32Array(length) }),
  })
  return { ctx: ctx as unknown as BaseAudioContext, clock, running }
}

it('an hour on one battlefield, then every other, never piles up sound', () => {
  const { ctx, clock, running } = countingContext()
  const place = new Ambience()
  const out = {} as AudioNode
  place.update(ctx, out, 'verdant', 1, false)
  const oneBed = running.size
  expect(oneBed).toBeGreaterThan(0)
  for (let i = 0; i < 3600; i++) {
    clock.currentTime += 1
    place.update(ctx, out, 'verdant', 1, i % 90 > 45, (i % 300) / 300, i % 700 > 350)
  }
  expect(running.size, 'details end by themselves').toBe(oneBed)
  for (const biome of BIOME_IDS) {
    clock.currentTime += 1
    place.update(ctx, out, biome, 1, false)
    // Two layers of air, two nodes each, and a third where the weather is heard.
    expect(running.size, biome).toBe(['rain', 'dust', 'ash'].includes(SKY[biome]) ? 6 : 4)
  }
  place.update(ctx, out, 'verdant', 0, false)
  expect(running.size, 'muted means nothing left running').toBe(0)
  place.update(ctx, out, 'verdant', 0, false)
  expect(running.size).toBe(0)
})

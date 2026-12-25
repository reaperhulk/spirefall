import type { BiomeId } from '../data/biomes'
import { SKY, type Weather } from './weather'

// The place itself, under the score: a quiet moving bed of air for each
// battlefield, and now and then one small sound that belongs there. It rides
// the Sfx's context and the effects volume, steps back while the horde is on
// the field, and the birds of the lowlands stop singing altogether.
//
// UI-layer module: Math.random is fine here, the sim never sees any of it.

interface Bed {
  type: BiquadFilterType
  freq: number
  q: number
  gain: number
  /** How far the wind wanders: a fraction of `freq`, and of `gain`. */
  sway: number
  period: number // seconds for one slow breath
}

const BEDS: Record<BiomeId, readonly Bed[]> = {
  verdant: [
    { type: 'bandpass', freq: 620, q: 0.5, gain: 0.05, sway: 0.4, period: 9 },
    { type: 'highpass', freq: 5200, q: 0.3, gain: 0.006, sway: 0.2, period: 5 }, // leaves
  ],
  frostfen: [
    { type: 'bandpass', freq: 1500, q: 2.4, gain: 0.03, sway: 0.45, period: 13 },
    { type: 'lowpass', freq: 240, q: 0.4, gain: 0.055, sway: 0.3, period: 7 }, // slow water
  ],
  emberwaste: [
    { type: 'lowpass', freq: 130, q: 0.8, gain: 0.15, sway: 0.4, period: 11 }, // the ground
    { type: 'bandpass', freq: 900, q: 0.6, gain: 0.014, sway: 0.5, period: 4 },
  ],
  highlands: [
    { type: 'bandpass', freq: 430, q: 1.4, gain: 0.09, sway: 0.6, period: 8 },
    { type: 'bandpass', freq: 980, q: 7, gain: 0.03, sway: 0.35, period: 12 }, // through the rocks
  ],
  riftlands: [
    { type: 'lowpass', freq: 190, q: 5, gain: 0.07, sway: 0.35, period: 15 }, // up from the gorge
    { type: 'bandpass', freq: 700, q: 3, gain: 0.018, sway: 0.5, period: 10 },
  ],
  shore: [
    { type: 'lowpass', freq: 420, q: 0.5, gain: 0.08, sway: 0.7, period: 8 }, // surf, drawing in and out
    { type: 'highpass', freq: 3400, q: 0.3, gain: 0.01, sway: 0.7, period: 8 },
  ],
  barrows: [
    { type: 'bandpass', freq: 310, q: 2.2, gain: 0.08, sway: 0.5, period: 14 }, // wind over the mounds
    { type: 'lowpass', freq: 110, q: 1.2, gain: 0.09, sway: 0.25, period: 9 },
  ],
}

/** What the weather adds, at its heaviest. Snow and mist fall quietly. */
const SKY_BEDS: Partial<Record<Weather, Bed>> = {
  rain: { type: 'highpass', freq: 2400, q: 0.3, gain: 0.06, sway: 0.12, period: 6 },
  dust: { type: 'bandpass', freq: 760, q: 1.1, gain: 0.1, sway: 0.5, period: 5 },
  ash: { type: 'lowpass', freq: 320, q: 0.6, gain: 0.09, sway: 0.35, period: 8 },
}

/** Seconds between details, shortest and longest. */
const DETAIL_GAP: Record<BiomeId, readonly [number, number]> = {
  verdant: [3, 9],
  frostfen: [2.5, 8],
  emberwaste: [0.8, 3.5],
  highlands: [7, 16],
  riftlands: [5, 13],
  shore: [4, 11],
  barrows: [6, 14],
}

// Under the quietest shot: measured against the arrow voice, an idle bed sits
// at about its level and a detail peaks a little above it.
const LEVEL = 0.3
const BED_SHARE = 0.5
const AIR_SECONDS = 7 // long enough that nobody hears the loop come round

const between = (lo: number, hi: number): number => lo + Math.random() * (hi - lo)

function airBuffer(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * AIR_SECONDS), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

function pan(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const node = ctx.createStereoPanner()
  node.pan.value = between(-0.8, 0.8)
  node.connect(out)
  return node
}

function tone(ctx: BaseAudioContext, out: AudioNode, at: number, from: number, to: number, seconds: number, gain: number, type: OscillatorType = 'sine'): void {
  const osc = ctx.createOscillator()
  const env = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(to, at + seconds)
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + seconds * 0.25)
  env.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  osc.connect(env)
  env.connect(out)
  osc.start(at)
  osc.stop(at + seconds + 0.02)
}

function grain(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, at: number, freq: number, q: number, seconds: number, gain: number): void {
  const source = ctx.createBufferSource()
  source.buffer = noise
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = freq
  filter.Q.value = q
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + seconds * 0.2)
  env.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  source.connect(filter)
  filter.connect(env)
  env.connect(out)
  source.start(at, Math.random() * noise.duration * 0.5, seconds + 0.02)
}

/** One small sound that belongs to this place. */
export function ambientDetail(ctx: BaseAudioContext, bus: AudioNode, noise: AudioBuffer, biome: BiomeId, at: number, night = false): void {
  const out = pan(ctx, bus)
  if (night && (biome === 'verdant' || biome === 'highlands' || biome === 'shore')) {
    // After dark, crickets: short trills, answered or not.
    const pitch = between(3900, 4700)
    let t = at
    for (let trill = 1 + Math.floor(Math.random() * 3); trill > 0; trill--) {
      for (let i = 0; i < 3; i++) tone(ctx, out, t + i * 0.034, pitch, pitch * 0.98, 0.026, 0.016)
      t += between(0.24, 0.32)
    }
  } else if (biome === 'verdant') {
    // A bird: a few quick notes on its own small phrase.
    const pitch = between(2300, 3700)
    const notes = 2 + Math.floor(Math.random() * 4)
    const rise = Math.random() < 0.5
    let t = at
    for (let i = 0; i < notes; i++) {
      const f = pitch * (1 + (i % 2) * 0.16)
      tone(ctx, out, t, f, f * (rise ? 1.28 : 0.8), 0.07, 0.028)
      t += between(0.09, 0.16)
    }
  } else if (biome === 'frostfen') {
    if (Math.random() < 0.7) {
      // Meltwater into the pool.
      const f = between(700, 1200)
      tone(ctx, out, at, f, f * 1.9, 0.07, 0.05)
      if (Math.random() < 0.5) tone(ctx, out, at + 0.13, f * 1.2, f * 2.1, 0.05, 0.02)
    } else {
      // Ice settling under its own weight.
      tone(ctx, out, at, between(260, 340), 90, 0.7, 0.03, 'triangle')
      grain(ctx, out, noise, at, 2600, 6, 0.09, 0.05)
    }
  } else if (biome === 'emberwaste') {
    // Something splits in the heat.
    let t = at
    for (let i = 3 + Math.floor(Math.random() * 5); i > 0; i--) {
      grain(ctx, out, noise, t, between(1400, 4200), 3, between(0.012, 0.035), between(0.05, 0.16))
      t += between(0.02, 0.19)
    }
  } else if (biome === 'highlands') {
    // A gust that finds a gap in the stone.
    grain(ctx, out, noise, at, between(500, 760), 9, between(2.2, 3.6), 0.2)
  } else if (biome === 'shore') {
    // A gull a long way out: two or three falling cries.
    const pitch = between(1300, 1800)
    let t = at
    for (let i = 2 + Math.floor(Math.random() * 2); i > 0; i--) {
      tone(ctx, out, t, pitch * 1.25, pitch * 0.8, 0.26, 0.026, 'triangle')
      t += between(0.3, 0.42)
    }
  } else if (biome === 'barrows') {
    // An owl, twice and then a long one.
    const f = between(330, 400)
    for (const [wait, seconds] of [[0, 0.2], [0.3, 0.16], [0.62, 0.55]] as const) tone(ctx, out, at + wait, f, f * 0.93, seconds, 0.05)
  } else {
    // A stone let go over the edge: each knock further down.
    let t = at
    for (let i = 0; i < 4; i++) {
      const f = 520 - i * 70
      tone(ctx, out, t, f, f * 0.6, 0.09, 0.045 / (1 + i * 0.8), 'triangle')
      t += 0.34 + i * 0.13
    }
  }
}

export class Ambience {
  private ctx: BaseAudioContext | null = null
  private bus: GainNode | null = null
  private air: AudioBuffer | null = null
  private bed: { biome: BiomeId; fade: GainNode; nodes: AudioScheduledSourceNode[]; sky?: GainNode } | null = null
  private detailAt = 0

  /** Called a few times a second; `level` 0 is silence. */
  update(ctx: BaseAudioContext, destination: AudioNode, biome: BiomeId, level: number, fighting: boolean, weather = 0, night = false): void {
    const now = ctx.currentTime
    if (ctx !== this.ctx || !this.bus || !this.air) {
      this.ctx = ctx
      this.bed = null // the old context took its nodes with it
      this.air = airBuffer(ctx)
      this.bus = ctx.createGain()
      this.bus.gain.value = 0
      this.bus.connect(destination)
    }
    if (level <= 0) {
      this.bus.gain.setTargetAtTime(0, now, 0.1)
      this.detailAt = now + 1
      this.stopBed(now)
      return
    }
    this.bus.gain.setTargetAtTime(level * LEVEL * (fighting ? 0.4 : 1), now, 0.8)
    if (this.bed?.biome !== biome) {
      this.stopBed(now)
      this.startBed(ctx, this.air, biome)
      this.detailAt = now + between(1.5, 4)
    }
    this.bed?.sky?.gain.setTargetAtTime(weather, now, 1.5)
    if (now < this.detailAt) return
    const [lo, hi] = DETAIL_GAP[biome]
    this.detailAt = now + between(lo, hi)
    // Birds and crickets keep out of a fight, and out of the rain.
    if (!((fighting || weather > 0) && biome === 'verdant')) ambientDetail(ctx, this.bus, this.air, biome, now + 0.05, night)
  }

  private stopBed(now: number): void {
    if (!this.bed) return
    this.bed.fade.gain.setTargetAtTime(0, now, 0.5)
    for (const node of this.bed.nodes) node.stop(now + 3)
    this.bed = null
  }

  private startBed(ctx: BaseAudioContext, noise: AudioBuffer, biome: BiomeId): void {
    const now = ctx.currentTime
    const fade = ctx.createGain()
    fade.gain.value = 0
    fade.gain.setTargetAtTime(BED_SHARE, now, 1.2)
    fade.connect(this.bus!)
    const nodes: AudioScheduledSourceNode[] = []
    const skyBed = SKY_BEDS[SKY[biome]]
    const sky = skyBed ? ctx.createGain() : undefined
    if (sky) {
      sky.gain.value = 0
      sky.connect(fade)
    }
    for (const [i, layer] of [...BEDS[biome], ...(skyBed ? [skyBed] : [])].entries()) {
      const source = ctx.createBufferSource()
      source.buffer = noise
      source.loop = true
      source.playbackRate.value = 1 - i * 0.13 // two layers never loop together
      const filter = ctx.createBiquadFilter()
      filter.type = layer.type
      filter.frequency.value = layer.freq
      filter.Q.value = layer.q
      const gain = ctx.createGain()
      gain.gain.value = layer.gain
      const breath = ctx.createOscillator()
      breath.frequency.value = 1 / layer.period
      for (const [param, depth] of [[filter.frequency, layer.freq], [gain.gain, layer.gain]] as const) {
        const amount = ctx.createGain()
        amount.gain.value = depth * layer.sway
        breath.connect(amount)
        amount.connect(param)
      }
      source.connect(filter)
      filter.connect(gain)
      gain.connect(layer === skyBed ? sky! : fade)
      source.start(now)
      breath.start(now)
      nodes.push(source, breath)
    }
    this.bed = { biome, fade, nodes, ...(sky ? { sky } : {}) }
  }
}

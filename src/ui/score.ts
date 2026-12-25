import type { BiomeId } from '../data/biomes'
import type { FormationId } from '../engine/formations'

export type ScorePhase = 'preparation' | 'pressure' | 'boss' | 'sovereign' | 'victory' | 'ascension'
export const SCORE_BEAT = 60 / 88 / 2
// Scale degrees: the opening leap, falling answer and return to the Spire
// survive every variation. -1 is a deliberate rest, not a missing note.
export const PHRASES: Record<ScorePhase, readonly number[]> = {
  preparation: [
    0,-1,-1,2,3,-1,-1,-1,4,-1,3,-1,2,-1,-1,-1,
    1,-1,-1,2,0,-1,-1,-1,-1,-1,-1,-1,1,-1,2,-1,
    3,-1,-1,5,4,-1,3,-1,2,-1,-1,-1,4,-1,-1,-1,
    3,-1,2,1,-1,-1,2,-1,0,-1,-1,-1,-1,-1,-1,-1,
  ],
  pressure: [
    0,-1,0,2,3,-1,-1,2,4,-1,3,-1,2,-1,-1,1,
    2,-1,-1,1,0,-1,1,-1,2,-1,-1,-1,-1,-1,1,2,
    3,-1,3,5,6,-1,-1,5,4,-1,-1,3,2,-1,4,-1,
    3,-1,2,1,-1,2,-1,-1,0,-1,-1,-1,-1,-1,-1,-1,
    5,-1,-1,4,3,-1,2,3,4,-1,-1,5,6,-1,-1,-1,
    7,-1,6,-1,5,-1,-1,4,3,-1,4,2,-1,-1,-1,-1,
    1,-1,1,2,3,-1,2,-1,4,-1,3,-1,2,-1,1,-1,
    0,-1,-1,2,3,-1,1,-1,0,-1,-1,-1,-1,-1,-1,-1,
  ],
  boss: [
    0,-1,-1,0,1,-1,0,-1,3,-1,-1,2,1,-1,-1,-1,
    0,-1,0,1,-1,0,3,-1,4,-1,-1,3,1,-1,2,1,
    0,-1,-1,3,5,-1,4,-1,6,-1,5,4,-1,3,2,-1,
    1,-1,0,1,-1,3,2,1,0,-1,-1,-1,-1,-1,-1,-1,
  ],
  // The run's own theme, thrown back at the last boss and climbing before it
  // comes home.
  sovereign: [
    0,-1,0,2,3,-1,-1,2,4,-1,3,-1,2,-1,1,-1,
    0,-1,0,2,3,-1,5,-1,7,-1,-1,6,5,-1,4,-1,
    7,-1,7,6,5,-1,-1,4,5,-1,4,-1,3,-1,2,-1,
    3,-1,2,1,0,-1,-1,1,0,-1,-1,-1,-1,-1,-1,-1,
  ],
  victory: [
    0,-1,-1,2,3,-1,5,-1,7,-1,-1,-1,6,-1,5,-1,
    4,-1,3,2,-1,3,4,-1,5,-1,-1,-1,-1,-1,-1,-1,
  ],
  ascension: [
    0,-1,2,3,-1,5,-1,-1,4,-1,5,6,-1,7,-1,-1,
    8,-1,-1,7,6,-1,4,-1,5,-1,-1,-1,-1,-1,-1,-1,
  ],
}

// War drums under a wave, by how deep into the run it is: none while the road
// is young, a tread by the middle, a march by the end. Gains per eighth.
const DRUMS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0.24, 0, 0, 0, 0, 0.13, 0, 0],
  [0.3, 0, 0, 0.14, 0, 0.2, 0.12, 0],
]
export function drumGain(wave: number, step: number): number {
  return DRUMS[wave < 9 ? 0 : wave < 17 ? 1 : 2]![step % 8]!
}

// The call as a wave marches: chord tones from the root up, one an eighth, -1 a
// rest. Each formation has its own, so its shape is heard before it is seen.
const PLAIN_CALL: readonly number[] = [0, 1]
export const FORMATION_CALLS: Record<FormationId, readonly number[]> = {
  shield_wall: [0, 0, 0, -1, 1], // feet planted
  rearguard: [2, 1, -1, 0, 0], // the weight falls last
  escort: [1, 2, 2, 1], // closed in on both sides
  skyfall: [1, 2, 3, 4], // up and over
  two_tides: [0, 1, -1, -1, -1, 0, 1], // and again
}
export const waveCall = (formation?: FormationId): readonly number[] => (formation ? FORMATION_CALLS[formation] : PLAIN_CALL)

// Leave space before the next attack and let isolated notes sing into rests.
export function phraseDuration(phase: ScorePhase, step: number): number {
  const phrase = PHRASES[phase]
  let spacing = 1
  while (spacing < 4 && phrase[step + spacing] === -1) spacing++
  const driven = phase === 'boss' || phase === 'sovereign'
  const gate = driven ? 0.72 : 0.9
  return SCORE_BEAT * Math.min(spacing * gate, driven ? 1.55 : 3.4)
}

// A downbeat anchors each bar. Offbeats sit behind the beat to give the
// faster figures a lighter touch without shifting the underlying pulse.
export function phraseDelay(step: number): number {
  return step % 2 ? 0.018 : 0
}

export function phraseGain(phase: ScorePhase, step: number): number {
  const level = phase === 'preparation' ? 0.25 : 0.35
  const accent = step % 8 === 0 ? 1.12 : step % 2 === 0 ? 1 : 0.78
  return level * accent * (0.88 + 0.24 * Math.sin(Math.PI * (step % 32) / 32))
}

const VOICES: Record<BiomeId, {attack:number; cutoff:number; overtone:number; wet:number; partials:number[]}> = {
  verdant: {partials:[0,1,0.32,0.14,0.04,0.03], attack:0.014, cutoff:3200, overtone:2, wet:0.18}, // carved string
  frostfen: {partials:[0,1,0.04,0.16,0.02,0.08], attack:0.006, cutoff:6500, overtone:2.71, wet:0.42}, // ice bell
  emberwaste: {partials:[0,1,0.12,0.6,0.08,0.3,0.02,0.12], attack:0.055, cutoff:1350, overtone:1.006, wet:0.12}, // low reed
  highlands: {partials:[0,1,0.5,0.32,0.16,0.08], attack:0.08, cutoff:1800, overtone:3, wet:0.32}, // distant horn
  riftlands: {partials:[0,1,0.02,0.34,0.02,0.16,0.01,0.06], attack:0.03, cutoff:2300, overtone:1.5, wet:0.4}, // hollow reed
  barrows: {partials:[0,1,0.1,0.42,0.06,0.2,0.03,0.09], attack:0.045, cutoff:1700, overtone:2.4, wet:0.44}, // struck stone
  shore: {partials:[0,1,0.22,0.05,0.16,0.02,0.05], attack:0.022, cutoff:2900, overtone:2.005, wet:0.38}, // wet harp
}
// One immutable harmonic palette per biome/context, reused by every note.
const waves = new WeakMap<BaseAudioContext, Partial<Record<BiomeId, PeriodicWave>>>()
function instrumentWave(ctx:BaseAudioContext, biome:BiomeId): PeriodicWave {
  let cache = waves.get(ctx)
  if (!cache) { cache = {}; waves.set(ctx, cache) }
  return cache[biome] ??= ctx.createPeriodicWave(new Float32Array(VOICES[biome].partials.length), new Float32Array(VOICES[biome].partials))
}
export function phraseFrequency(root:number, scale:readonly number[], degree:number): number {
  return 440 * 2 ** ((root + scale[degree % scale.length]! + 12 * (1 + Math.floor(degree / scale.length)) - 69) / 12)
}
// Two bounded oscillators per note. The same authored instrument graph is
// used by the live scheduler and OfflineAudioContext's mix checks.
export function scoreVoice(ctx:BaseAudioContext, destination:AudioNode, echo:AudioNode | null, biome:BiomeId, at:number, freq:number, duration:number, gain:number): void {
  const voice = VOICES[biome]
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(voice.cutoff * (voice.attack > 0.04 ? 0.48 : 1), at)
  filter.frequency.linearRampToValueAtTime(voice.cutoff, at + voice.attack)
  filter.frequency.exponentialRampToValueAtTime(voice.cutoff * 0.45, at + duration)
  filter.Q.value = 0.45
  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0.0001, at)
  envelope.gain.linearRampToValueAtTime(gain, at + Math.min(duration * 0.3, voice.attack))
  const bowed = biome === 'highlands' || biome === 'emberwaste'
  envelope.gain.exponentialRampToValueAtTime(gain * (bowed ? 0.78 : 0.32), at + duration * (bowed ? 0.72 : 0.46))
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  filter.connect(envelope); envelope.connect(destination)
  const wet = ctx.createGain()
  wet.gain.value = voice.wet
  if (echo) { envelope.connect(wet); wet.connect(echo) }
  let remaining = 2
  for (let i = 0; i < 2; i++) {
    const osc = ctx.createOscillator(), partial = ctx.createGain()
    if (i === 0) osc.setPeriodicWave(instrumentWave(ctx, biome))
    else osc.type = 'sine'
    osc.frequency.value = freq * (i === 0 ? 1 : voice.overtone)
    if (biome === 'highlands') {
      osc.detune.setValueAtTime(-24, at)
      osc.detune.linearRampToValueAtTime(0, at + Math.min(0.1, duration / 3))
    }
    partial.gain.value = i === 0 ? 0.8 : biome === 'frostfen' ? 0.21 : 0.12
    if (i && biome === 'frostfen') {
      partial.gain.setValueAtTime(0.21, at)
      partial.gain.exponentialRampToValueAtTime(0.005, at + duration * 0.65)
    }
    osc.connect(partial); partial.connect(filter)
    osc.onended = () => {
      osc.disconnect(); partial.disconnect()
      if (--remaining === 0) { filter.disconnect(); envelope.disconnect(); wet.disconnect() }
    }
    osc.start(at); osc.stop(at + duration + 0.03)
  }
}

export async function renderScorePreview(biome:BiomeId, phase:ScorePhase): Promise<{peak:number; rms:number; tailRms:number; seconds:number}> {
  const phrase = PHRASES[phase], seconds = phrase.length * SCORE_BEAT + 2
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 22050), 22050)
  const master = ctx.createGain(); master.gain.value = 0.05; master.connect(ctx.destination)
  const scale = biome === 'verdant' ? [0,2,4,7,9] : biome === 'frostfen' ? [0,2,3,7,10] : biome === 'emberwaste' ? [0,1,5,7,10] : biome === 'riftlands' ? [0,2,3,5,7,9,10] : biome === 'shore' ? [0,2,4,6,7,9,11] : biome === 'barrows' ? [0,2,3,5,7,8,11] : [0,2,4,5,7,9,10]
  phrase.forEach((degree,i) => {
    if (degree >= 0) scoreVoice(ctx,master,null,biome,0.05+i*SCORE_BEAT+phraseDelay(i),phraseFrequency(48,scale,degree),phraseDuration(phase, i),phraseGain(phase, i))
  })
  const data = (await ctx.startRendering()).getChannelData(0)
  let peak = 0, sum = 0, tail = 0
  for (let i = 0; i < data.length; i++) {
    const value = data[i]!
    if (!Number.isFinite(value)) throw new Error('Non-finite score output')
    peak = Math.max(peak, Math.abs(value)); sum += value * value
    if (i >= data.length - 22050) tail += value * value
  }
  return {peak, rms:Math.sqrt(sum / data.length), tailRms:Math.sqrt(tail / 22050), seconds}
}

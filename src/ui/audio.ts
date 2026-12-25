import { SoundBudget } from './soundBudget'
import { AudioCues, type TacticalCue } from './audioCues'
import type { RunState } from '../engine/types'
import { measure } from './performance'
import { MAP_WIDTH } from '../data/maps'
import type { TowerSpecId } from '../data/content'
import type { EnemyType, GameEvent, TowerType } from '../engine/types'
import { settings } from './settings'
import { snapToPitchClasses, type Tonality } from './tonality'

// Synthesized SFX — WebAudio oscillators + filtered noise, no assets. Every
// tower has its own voice, abilities and cataclysms get stingers, and the
// whole mix runs through a compressor so layered combat stays punchy instead
// of clipping. Polish layer: every note gets a real attack ramp (no envelope
// clicks), tonal notes play as detuned pairs through a softening lowpass
// (synth-organ warmth instead of raw beeps), a procedurally generated
// convolution reverb adds room air, and combat sounds pan to where they
// happen on the battlefield. The AudioContext is created lazily on the first
// user gesture (browser autoplay policy), sounds are throttled per kind and
// globally so 10× speed doesn't become a wall of noise, and the mute
// preference persists.
//
// The note frequencies below are DESIGN pitches. At play time every tonal
// voice (pluck/fm/oscillator) snaps to the score's live key — melodic
// stingers to the chord sounding right now, combat ticks to the scale —
// so the battlefield rings in tune with the music (see tonality.ts; the
// Music instance publishes via Sfx.tonality). Noise voices keep their
// design center: percussion has no pitch to clash.

const MUTE_KEY = 'spirefall-muted'

type SoundKind = TacticalCue
  | 'shot_arrow'
  | 'shot_cannon'
  | 'shot_frost'
  | 'shot_tesla'
  | 'shot_sniper'
  | 'shot_lance'
  | 'shot_spikes'
  | 'shot_longbow'
  | 'shot_mortar'
  | 'shot_breaker'
  | 'shot_blizzard'
  | 'shot_permafrost'
  | 'shot_capacitor'
  | 'shot_executor'
  | 'shot_overpen'
  | 'kill_light'
  | 'kill_shell'
  | 'kill_spirit'
  | 'felled'
  | 'boss_fall'
  | 'goldback'
  | 'champion'
  | 'nemesis'
  | 'breach'
  | 'treasure'
  | 'ramp_capped'
  | 'coin'
  | 'combo'
  | 'overcharge'
  | 'execute'
  | 'kill'
  | 'spire_hit'
  | 'wave_cleared'
  | 'victory'
  | 'defeat'
  | 'relic'
  | 'place'
  | 'upgrade'
  | 'contract'
  | 'jam'
  | 'gravefire'
  | 'peddler'
  | 'rise'
  | 'rout'
  | 'sell'
  | 'rubble'
  | 'repair'
  | 'denied'
  | 'boss'
  | 'cataclysm'
  | 'meteor'
  | 'frost_nova'
  | 'gold_rush'
  | 'bulwark'
  | 'battle_standard'
  | 'rampart'
  | 'rampart_fall'
  | 'beam_hot'
  | 'shield'
  | 'carapace'
  | 'gale'

// Four synthesis voices, because plain oscillators sound like programmer
// art no matter how they're layered:
// - 'noise':  looped white noise through a bandpass at `freq` (q, sweep) —
//             cracks, booms, whooshes, air.
// - 'pluck':  Karplus-Strong — a noise burst ringing in a tuned feedback
//             delay. A physically-modelled string: real twang, not a beep.
// - 'fm':     two-operator FM — modulator depth `index` (in multiples of
//             the carrier) decaying to `indexEnd`. Bells, clinks, zaps,
//             gongs; the timbre evolves inside every single hit.
// - oscillator types: pads and drones, played as a detuned pair through a
//             softening lowpass unless `pure`.
interface Note {
  freq: number
  dur: number
  type: OscillatorType | 'noise' | 'pluck' | 'fm'
  gain: number
  sweep?: number // multiply freq (or bandpass centre) by this over the duration
  q?: number // bandpass resonance for noise notes (default 1)
  ratio?: number // fm: modulator/carrier frequency ratio (default 2)
  index?: number // fm: starting modulation depth (default 2)
  indexEnd?: number // fm: depth at the end of the note (default 5% of index)
  at?: number // seconds offset from the sound's start; notes sharing at:0 layer
  attack?: number // seconds to ramp in (default 4ms — kills envelope clicks)
  pure?: boolean // oscillators: skip the detune pair + lowpass softening
}

// Layered recipes. Notes with an explicit `at` are placed at that offset so a
// click transient can sit on top of a body tone; notes without `at` chain
// sequentially (each starting at 90% of the previous note's duration) for
// melodic figures like the victory arpeggio.
const SOUNDS: Record<SoundKind, Note[]> = {
  execute_ready: [{freq:880,dur:0.07,type:'pluck',gain:0.025}, {freq:1320,dur:0.12,type:'fm',gain:0.022,ratio:2,index:0.5}],
  core_open: [{freq:330,dur:0.13,type:'fm',gain:0.05,ratio:2,index:1}, {freq:660,dur:0.23,type:'fm',gain:0.04,ratio:2,index:0.5}],
  // Construction voices: a rising pair for investment, a falling one for a
  // sale, two mallet knocks for the repair crew, and a soft dull thud when
  // the engine refuses — informative, never a scolding buzzer.
  upgrade: [
    { freq: 440, dur: 0.12, type: 'pluck', gain: 0.045, at: 0 },
    { freq: 660, dur: 0.16, type: 'pluck', gain: 0.045, at: 0.07 },
    { freq: 1320, dur: 0.3, type: 'fm', gain: 0.02, ratio: 2, index: 0.6, at: 0.14 },
  ],
  // Contract met: three rising bells and a low answer, a seal pressed home.
  contract: [
    { freq: 659, dur: 0.3, type: 'fm', gain: 0.034, ratio: 2, index: 0.9, at: 0 },
    { freq: 880, dur: 0.3, type: 'fm', gain: 0.034, ratio: 2, index: 0.9, at: 0.11 },
    { freq: 1319, dur: 0.6, type: 'fm', gain: 0.036, ratio: 2, index: 0.9, at: 0.22 },
    { freq: 220, dur: 0.35, type: 'pluck', gain: 0.045, at: 0.22 },
  ],
  // Jam: a fizzing thud, power draining down out of the tower.
  jam: [
    { freq: 1900, dur: 0.12, type: 'noise', gain: 0.03, q: 5, sweep: 0.4, at: 0 },
    { freq: 330, dur: 0.24, type: 'sawtooth', gain: 0.022, sweep: 0.35, at: 0.03 },
  ],
  // A cairn wakes: a struck stone, a breath up out of the ground, a low bell.
  gravefire: [
    { freq: 98, dur: 0.9, type: 'fm', gain: 0.075, ratio: 1.41, index: 2.4, at: 0 },
    { freq: 420, dur: 0.7, type: 'noise', gain: 0.045, q: 1.6, sweep: 3.2, at: 0.03, attack: 0.12 },
    { freq: 392, dur: 0.8, type: 'fm', gain: 0.022, ratio: 2.4, index: 1.1, at: 0.1 },
  ],
  // The peddler: harness bells coming up the road, and a latch let down.
  peddler: [
    { freq: 1568, dur: 0.22, type: 'fm', gain: 0.02, ratio: 2.76, index: 0.8, at: 0 },
    { freq: 1760, dur: 0.2, type: 'fm', gain: 0.018, ratio: 2.76, index: 0.8, at: 0.13 },
    { freq: 1568, dur: 0.22, type: 'fm', gain: 0.022, ratio: 2.76, index: 0.8, at: 0.34 },
    { freq: 2093, dur: 0.4, type: 'fm', gain: 0.02, ratio: 2.76, index: 0.7, at: 0.47 },
    { freq: 196, dur: 0.12, type: 'pluck', gain: 0.05, at: 0.72 },
  ],
  // A Wight gets up: the same figure as its fall, the wrong way round.
  rise: [
    { freq: 150, dur: 0.4, type: 'triangle', gain: 0.045, sweep: 1.7, at: 0, attack: 0.09 },
    { freq: 500, dur: 0.3, type: 'noise', gain: 0.02, q: 3, sweep: 1.8, at: 0.05, attack: 0.1 },
  ],
  // Rout: the horn cracks and falls away.
  rout: [
    { freq: 392, dur: 0.22, type: 'sawtooth', gain: 0.03, attack: 0.02, at: 0 },
    { freq: 294, dur: 0.5, type: 'sawtooth', gain: 0.034, attack: 0.02, sweep: 0.55, at: 0.18 },
  ],
  // Rubble: a crack, the weight coming down, then stones settling.
  rubble: [
    { freq: 1500, dur: 0.05, type: 'noise', gain: 0.05, q: 1.2, at: 0 },
    { freq: 85, dur: 0.24, type: 'sine', gain: 0.06, sweep: 0.55, at: 0.05, pure: true },
    { freq: 420, dur: 0.2, type: 'noise', gain: 0.045, q: 0.9, sweep: 0.5, at: 0.05 },
    { freq: 900, dur: 0.06, type: 'noise', gain: 0.02, q: 2, at: 0.24 },
    { freq: 700, dur: 0.07, type: 'noise', gain: 0.014, q: 2, at: 0.33 },
  ],
  sell: [
    { freq: 587, dur: 0.11, type: 'pluck', gain: 0.04, at: 0 },
    { freq: 392, dur: 0.16, type: 'pluck', gain: 0.04, at: 0.075 },
    { freq: 3200, dur: 0.09, type: 'noise', gain: 0.016, q: 4, at: 0.08 },
  ],
  repair: [
    { freq: 900, dur: 0.05, type: 'fm', gain: 0.035, ratio: 1.41, index: 2.5, at: 0 },
    { freq: 900, dur: 0.05, type: 'fm', gain: 0.03, ratio: 1.41, index: 2.5, at: 0.13 },
    { freq: 523, dur: 0.3, type: 'sine', gain: 0.03, at: 0.22, attack: 0.02 },
  ],
  denied: [
    { freq: 175, dur: 0.09, type: 'triangle', gain: 0.05, sweep: 0.8, at: 0 },
    { freq: 600, dur: 0.03, type: 'noise', gain: 0.02, q: 0.8, at: 0 },
  ],
  beam_warning: [{freq:740,dur:0.08,type:'triangle',gain:0.025}, {freq:740,dur:0.08,type:'triangle',gain:0.025,at:0.16}],
  beam_hot: [{ freq: 600, dur: 0.35, type: 'noise', gain: 0.035, sweep: 0.3, q: 2 }, { freq: 440, dur: 0.2, type: 'sine', gain: 0.02, sweep: 0.5 }],
  shield: [{ freq: 1600, dur: 0.07, type: 'fm', gain: 0.025, ratio: 1.4, index: 5 }],
  // Arrow: a short pluck followed by a breath of air.
  shot_arrow: [
    { freq: 395, dur: 0.13, type: 'pluck', gain: 0.027, at: 0 },
    { freq: 2300, dur: 0.085, type: 'noise', gain: 0.022, q: 1.5, sweep: 0.48, at: 0.008 },
  ],
  // Cannon: kick-drum physics — click transient, pitch-dropping sine body,
  // low noise boom.
  shot_cannon: [
    { freq: 2600, dur: 0.012, type: 'noise', gain: 0.04, q: 0.5, at: 0 },
    { freq: 150, dur: 0.27, type: 'sine', gain: 0.065, sweep: 0.32, at: 0.006, pure: true, attack: 0.002 },
    { freq: 340, dur: 0.32, type: 'noise', gain: 0.055, q: 0.6, sweep: 0.45, at: 0.024 },
  ],
  // Frost: icy FM chime with a breath of air — crystalline, not beepy.
  shot_frost: [
    { freq: 1175, dur: 0.19, type: 'fm', gain: 0.024, ratio: 2.71, index: 1.1, at: 0 },
    { freq: 5000, dur: 0.1, type: 'noise', gain: 0.012, q: 1, at: 0 },
  ],
  // Tesla: FM zap — high modulation depth collapsing fast reads as electric
  // discharge; resonant crackle on top.
  shot_tesla: [
    { freq: 620, dur: 0.09, type: 'fm', gain: 0.035, ratio: 1.417, index: 4.5, indexEnd: 0.2, at: 0 },
    { freq: 1350, dur: 0.044, type: 'noise', gain: 0.023, q: 3, sweep: 2, at: 0.056 },
    { freq: 2200, dur: 0.05, type: 'noise', gain: 0.028, q: 6, sweep: 0.4, at: 0 },
  ],
  // Sniper: rifle crack + thin whistle tail.
  shot_sniper: [
    { freq: 3200, dur: 0.06, type: 'noise', gain: 0.055, q: 0.8, sweep: 0.35, at: 0 },
    { freq: 1480, dur: 0.28, type: 'sine', gain: 0.011, sweep: 0.25, attack: 0.018, at: 0.033, pure: true },
  ],
  // Lance: a taut string-snap with a rising ring — the thrust, and the
  // promise that the next one lands harder.
  shot_lance: [
    { freq: 660, dur: 0.105, type: 'pluck', gain: 0.028, at: 0 },
    { freq: 1400, dur: 0.1, type: 'sine', gain: 0.014, sweep: 1.35, at: 0.015, pure: true },
  ],
  // Spikes: a spring let go under the road, and iron through the boards.
  shot_spikes: [
    { freq: 150, dur: 0.09, type: 'sine', gain: 0.034, sweep: 0.5, at: 0 },
    { freq: 2600, dur: 0.05, type: 'noise', gain: 0.021, q: 1.6, sweep: 0.5, at: 0.004 },
    { freq: 880, dur: 0.12, type: 'fm', gain: 0.009, ratio: 2.76, index: 3, at: 0.01 },
  ],
  // Specialized towers change their voice along with their shape.
  // Longbow: a deeper string and a longer flight.
  shot_longbow: [
    { freq: 262, dur: 0.2, type: 'pluck', gain: 0.05, at: 0 },
    { freq: 1900, dur: 0.18, type: 'noise', gain: 0.022, q: 2, sweep: 0.35, at: 0.012 },
  ],
  // Mortar: a hollow thump out of the pot, and the shell landing after it.
  shot_mortar: [
    { freq: 210, dur: 0.12, type: 'sine', gain: 0.045, sweep: 0.5, at: 0, pure: true, attack: 0.002 },
    { freq: 90, dur: 0.32, type: 'sine', gain: 0.042, sweep: 0.4, at: 0.16, pure: true, attack: 0.002 },
    { freq: 260, dur: 0.36, type: 'noise', gain: 0.055, q: 0.5, sweep: 0.4, at: 0.16 },
  ],
  // Breaker: steel driven into steel.
  shot_breaker: [
    { freq: 130, dur: 0.2, type: 'sine', gain: 0.065, sweep: 0.4, at: 0, pure: true, attack: 0.002 },
    { freq: 330, dur: 0.2, type: 'fm', gain: 0.034, ratio: 1.93, index: 5, indexEnd: 0.3, at: 0.01 },
  ],
  // Blizzard: a gust with ice in it.
  shot_blizzard: [
    { freq: 1500, dur: 0.3, type: 'noise', gain: 0.028, q: 1.4, sweep: 2.2, attack: 0.05, at: 0 },
    { freq: 1568, dur: 0.14, type: 'fm', gain: 0.013, ratio: 2.71, index: 1, at: 0.1 },
  ],
  // Permafrost: a lake cracking.
  shot_permafrost: [
    { freq: 2800, dur: 0.05, type: 'noise', gain: 0.03, q: 3, sweep: 0.4, at: 0 },
    { freq: 587, dur: 0.26, type: 'fm', gain: 0.026, ratio: 2.71, index: 2, sweep: 0.8, at: 0.01 },
  ],
  // Capacitor: everything it saved, at once.
  shot_capacitor: [
    { freq: 1700, dur: 0.12, type: 'noise', gain: 0.04, q: 2, sweep: 0.3, at: 0 },
    { freq: 220, dur: 0.24, type: 'fm', gain: 0.045, ratio: 1.417, index: 7, indexEnd: 0.3, sweep: 0.6, at: 0 },
  ],
  // Executor: a heavier rifle with a long, cold report.
  shot_executor: [
    { freq: 2400, dur: 0.07, type: 'noise', gain: 0.06, q: 0.7, sweep: 0.3, at: 0 },
    { freq: 120, dur: 0.18, type: 'sine', gain: 0.05, sweep: 0.5, at: 0, pure: true, attack: 0.002 },
    { freq: 900, dur: 0.4, type: 'noise', gain: 0.014, q: 1, sweep: 0.4, at: 0.06 },
  ],
  // Overpenetration: rails, not powder. A whine that is already gone.
  shot_overpen: [
    { freq: 330, dur: 0.22, type: 'sine', gain: 0.03, sweep: 5, at: 0, pure: true },
    { freq: 5200, dur: 0.16, type: 'noise', gain: 0.03, q: 2.5, sweep: 0.25, at: 0.03 },
  ],
  // Ramp capped: the climb tops out — three quick plucks up the ladder,
  // the shot_lance voice arriving where it was always promising to go.
  ramp_capped: [
    { freq: 700, dur: 0.08, type: 'pluck', gain: 0.05 },
    { freq: 1050, dur: 0.08, type: 'pluck', gain: 0.05 },
    { freq: 1575, dur: 0.22, type: 'pluck', gain: 0.055 },
  ],
  // Coin: a bright little chink — the mint paying out, physically.
  coin: [
    { freq: 1320, dur: 0.06, type: 'pluck', gain: 0.035 },
    { freq: 1980, dur: 0.09, type: 'sine', gain: 0.012, at: 0.02, pure: true },
  ],
  // Overcharge arm: a capacitor whine winding up — the promise of the shot.
  overcharge: [
    { freq: 500, dur: 0.16, type: 'sine', gain: 0.03, sweep: 2.6, pure: true },
    { freq: 2200, dur: 0.08, type: 'noise', gain: 0.015, q: 5, sweep: 1.4, at: 0.04 },
  ],
  // Execute: a heavy blade-fall — deeper and final compared to a kill.
  execute: [
    { freq: 130, dur: 0.16, type: 'sine', gain: 0.06, sweep: 0.45, pure: true, attack: 0.002 },
    { freq: 2600, dur: 0.05, type: 'noise', gain: 0.04, q: 1.2, sweep: 0.3, at: 0 },
    { freq: 660, dur: 0.12, type: 'fm', gain: 0.04, ratio: 2.756, index: 4, at: 0.02 },
  ],
  // Combo milestone: two quick FM bells a fifth apart — momentum, audibly.
  combo: [
    { freq: 880, dur: 0.12, type: 'fm', gain: 0.045, ratio: 3.51, index: 1.2 },
    { freq: 1320, dur: 0.2, type: 'fm', gain: 0.05, ratio: 3.51, index: 1.2, at: 0.07 },
  ],
  // Kill: metallic clink over a body thud — a "chunk", not a chirp.
  kill: [
    { freq: 820, dur: 0.1, type: 'fm', gain: 0.045, ratio: 2.756, index: 3, at: 0 },
    { freq: 170, dur: 0.12, type: 'sine', gain: 0.04, sweep: 0.5, at: 0, pure: true },
  ],
  // Small bodies pop, plated ones clang, and the ones that were never quite
  // solid let out a breath.
  kill_light: [
    { freq: 1100, dur: 0.06, type: 'fm', gain: 0.042, ratio: 2.756, index: 2, at: 0 },
    { freq: 1500, dur: 0.05, type: 'noise', gain: 0.022, q: 1.4, sweep: 0.5, at: 0 },
  ],
  kill_shell: [
    { freq: 392, dur: 0.24, type: 'fm', gain: 0.045, ratio: 1.93, index: 4.5, indexEnd: 0.3, at: 0 },
    { freq: 130, dur: 0.16, type: 'sine', gain: 0.05, sweep: 0.5, at: 0, pure: true },
    { freq: 2600, dur: 0.12, type: 'noise', gain: 0.018, q: 3, sweep: 0.7, at: 0.05 },
  ],
  kill_spirit: [
    { freq: 784, dur: 0.34, type: 'sine', gain: 0.028, sweep: 0.5, attack: 0.02, at: 0 },
    { freq: 1300, dur: 0.3, type: 'noise', gain: 0.02, q: 2, sweep: 1.9, attack: 0.05, at: 0 },
  ],
  // Many at one blow: a drum under two bells.
  felled: [
    { freq: 100, dur: 0.3, type: 'sine', gain: 0.075, sweep: 0.45, at: 0, pure: true, attack: 0.002 },
    { freq: 523, dur: 0.22, type: 'fm', gain: 0.04, ratio: 2, index: 1.4, at: 0.05 },
    { freq: 784, dur: 0.4, type: 'fm', gain: 0.042, ratio: 2, index: 1.4, at: 0.13 },
  ],
  // A boss comes down: the ground takes the weight, the bell says it is over.
  boss_fall: [
    { freq: 80, dur: 0.7, type: 'sine', gain: 0.095, sweep: 0.35, at: 0, pure: true, attack: 0.002 },
    { freq: 300, dur: 0.8, type: 'noise', gain: 0.055, q: 0.6, sweep: 0.3, at: 0.02 },
    { freq: 98, dur: 0.6, type: 'sawtooth', gain: 0.05, sweep: 0.4, at: 0.04 },
    { freq: 392, dur: 0.9, type: 'fm', gain: 0.042, ratio: 2.01, index: 1.6, at: 0.42 },
    { freq: 587, dur: 1, type: 'fm', gain: 0.036, ratio: 2.01, index: 1.4, at: 0.56 },
  ],
  // The Spire failing: its own pulse, twice.
  spire_low: [
    { freq: 73, dur: 0.18, type: 'sine', gain: 0.1, sweep: 0.7, at: 0, pure: true },
    { freq: 73, dur: 0.26, type: 'sine', gain: 0.085, sweep: 0.6, at: 0.2, pure: true },
    { freq: 233, dur: 0.6, type: 'triangle', gain: 0.03, sweep: 0.94, attack: 0.05, at: 0.05 },
  ],
  // Spire hit: deep impact + dissonant metal clang + debris.
  spire_hit: [
    { freq: 980, dur: 0.27, type: 'noise', gain: 0.032, q: 0.8, attack: 0.026, sweep: 0.26, at: 0.11 },
    { freq: 105, dur: 0.3, type: 'sine', gain: 0.09, sweep: 0.36, at: 0, pure: true, attack: 0.002 },
    { freq: 260, dur: 0.22, type: 'fm', gain: 0.045, ratio: 1.93, index: 5, at: 0.01 },
    { freq: 400, dur: 0.18, type: 'noise', gain: 0.03, q: 0.7, sweep: 0.4, at: 0 },
  ],
  // Wave cleared: two FM bells, rising.
  wave_cleared: [
    { freq: 660, dur: 0.35, type: 'fm', gain: 0.05, ratio: 3.51, index: 1.5 },
    { freq: 990, dur: 0.5, type: 'fm', gain: 0.05, ratio: 3.51, index: 1.5 },
  ],
  // Victory: a bell fanfare — same figure, real bells now.
  victory: [
    { freq: 523, dur: 0.3, type: 'fm', gain: 0.06, ratio: 3.01, index: 1.2 },
    { freq: 659, dur: 0.3, type: 'fm', gain: 0.06, ratio: 3.01, index: 1.2 },
    { freq: 784, dur: 0.3, type: 'fm', gain: 0.06, ratio: 3.01, index: 1.2 },
    { freq: 1046, dur: 0.7, type: 'fm', gain: 0.065, ratio: 3.01, index: 1.4 },
  ],
  defeat: [
    { freq: 330, dur: 0.18, type: 'sawtooth', gain: 0.06 },
    { freq: 262, dur: 0.18, type: 'sawtooth', gain: 0.06 },
    { freq: 165, dur: 0.85, type: 'triangle', gain: 0.062, attack: 0.025 },
  ],
  // Relic: glass bell with a shimmer partial — treasure, not a doorbell.
  relic: [
    { freq: 1320, dur: 0.6, type: 'fm', gain: 0.05, ratio: 3.53, index: 1.8, at: 0 },
    { freq: 1980, dur: 0.4, type: 'fm', gain: 0.028, ratio: 2.0, index: 0.8, at: 0.06 },
  ],
  // Place: planting a post — low pluck plus a soft ground thud.
  place: [
    { freq: 410, dur: 0.11, type: 'noise', gain: 0.038, q: 1.6, sweep: 0.68, at: 0.064 },
    { freq: 180, dur: 0.22, type: 'pluck', gain: 0.06, at: 0 },
    { freq: 90, dur: 0.08, type: 'sine', gain: 0.035, sweep: 0.7, at: 0, pure: true },
  ],
  // Boss: saw drone with an FM sub-growl underneath.
  boss: [
    { freq: 290, dur: 0.46, type: 'noise', gain: 0.04, q: 1.8, attack: 0.16, sweep: 3, at: 0 },
    { freq: 98, dur: 0.3, type: 'sawtooth', gain: 0.08, sweep: 0.8, at: 0 },
    { freq: 73, dur: 0.5, type: 'sawtooth', gain: 0.08, sweep: 0.9, at: 0.25 },
    { freq: 55, dur: 0.6, type: 'fm', gain: 0.05, ratio: 0.5, index: 6, indexEnd: 2, at: 0 },
  ],
  // Cataclysm: rumble + a dissonant iron toll.
  cataclysm: [
    { freq: 55, dur: 0.7, type: 'sawtooth', gain: 0.07, sweep: 0.7, at: 0 },
    { freq: 160, dur: 0.6, type: 'noise', gain: 0.04, q: 0.6, sweep: 0.4, at: 0.05 },
    { freq: 110, dur: 0.8, type: 'fm', gain: 0.05, ratio: 1.19, index: 7, indexEnd: 0.5, at: 0.1 },
  ],
  // Meteor: whistle-down, then a real impact — thud + debris.
  meteor: [
    { freq: 1760, dur: 0.26, type: 'noise', gain: 0.027, q: 1.2, sweep: 0.32, at: 0.31 },
    { freq: 1800, dur: 0.28, type: 'noise', gain: 0.032, q: 3, sweep: 0.2, at: 0 },
    { freq: 85, dur: 0.3, type: 'sine', gain: 0.075, sweep: 0.45, at: 0.24, pure: true, attack: 0.002 },
    { freq: 180, dur: 0.2, type: 'noise', gain: 0.05, q: 0.6, sweep: 0.4, at: 0.24 },
  ],
  // Frost nova: glassy FM bloom sweeping upward with shimmer.
  frost_nova: [
    { freq: 1320, dur: 0.38, type: 'fm', gain: 0.024, ratio: 2.71, index: 0.85, at: 0.14 },
    { freq: 900, dur: 0.3, type: 'fm', gain: 0.05, ratio: 3.02, index: 2, sweep: 1.8, at: 0 },
    { freq: 3600, dur: 0.3, type: 'noise', gain: 0.02, q: 1.2, sweep: 1.6, at: 0.04 },
  ],
  // Champion: two horns out of the dark, the second one nearer.
  champion: [
    { freq: 147, dur: 0.4, type: 'sawtooth', gain: 0.045, attack: 0.05, at: 0 },
    { freq: 196, dur: 0.7, type: 'sawtooth', gain: 0.055, attack: 0.05, at: 0.32 },
    { freq: 73, dur: 0.9, type: 'fm', gain: 0.05, ratio: 0.5, index: 4, indexEnd: 1, at: 0 },
  ],
  // Nemesis: the champion's two horns again, but the answer comes in a
  // tritone off, and stays. You have heard this one before.
  nemesis: [
    { freq: 147, dur: 0.35, type: 'sawtooth', gain: 0.045, attack: 0.04, at: 0 },
    { freq: 196, dur: 0.35, type: 'sawtooth', gain: 0.05, attack: 0.04, at: 0.3 },
    { freq: 139, dur: 1.2, type: 'sawtooth', gain: 0.055, attack: 0.08, sweep: 0.94, at: 0.62 },
    { freq: 98, dur: 1.3, type: 'fm', gain: 0.055, ratio: 1.41, index: 5, indexEnd: 0.6, at: 0.62 },
    { freq: 49, dur: 0.5, type: 'sine', gain: 0.08, sweep: 0.6, at: 0.62, pure: true },
  ],
  // Breach: stone dragged on stone, a wall going over, wind through the gap.
  breach: [
    { freq: 240, dur: 0.55, type: 'noise', gain: 0.05, q: 2.4, sweep: 0.6, attack: 0.08, at: 0 },
    { freq: 62, dur: 0.6, type: 'sine', gain: 0.08, sweep: 0.5, at: 0.5, pure: true },
    { freq: 150, dur: 0.5, type: 'noise', gain: 0.06, q: 0.6, sweep: 0.4, at: 0.5 },
    { freq: 110, dur: 0.9, type: 'sawtooth', gain: 0.04, attack: 0.12, sweep: 0.9, at: 0.75 },
    { freq: 700, dur: 0.9, type: 'noise', gain: 0.018, q: 3, sweep: 1.7, attack: 0.3, at: 0.8 },
  ],
  // Goldback: something shiny skitters in, twice, quick.
  goldback: [
    { freq: 1568, dur: 0.05, type: 'fm', gain: 0.04, ratio: 3, index: 1, at: 0 },
    { freq: 2093, dur: 0.05, type: 'fm', gain: 0.04, ratio: 3, index: 1, at: 0.07 },
    { freq: 1568, dur: 0.05, type: 'fm', gain: 0.04, ratio: 3, index: 1, at: 0.2 },
    { freq: 2637, dur: 0.16, type: 'fm', gain: 0.045, ratio: 3, index: 1, at: 0.27 },
  ],
  // Treasure: the shell bursts and pays out.
  treasure: [
    { freq: 2600, dur: 0.14, type: 'noise', gain: 0.03, q: 2, sweep: 0.5, at: 0 },
    { freq: 1047, dur: 0.12, type: 'fm', gain: 0.045, ratio: 3, index: 1.2, at: 0 },
    { freq: 1319, dur: 0.12, type: 'fm', gain: 0.045, ratio: 3, index: 1.2, at: 0.08 },
    { freq: 1568, dur: 0.12, type: 'fm', gain: 0.045, ratio: 3, index: 1.2, at: 0.16 },
    { freq: 2093, dur: 0.4, type: 'fm', gain: 0.05, ratio: 3, index: 1.2, at: 0.24 },
  ],
  // Gold rush: coin tinks — tiny bright FM bells, rising.
  gold_rush: [
    { freq: 1567, dur: 0.07, type: 'fm', gain: 0.045, ratio: 3.0, index: 1 },
    { freq: 1975, dur: 0.07, type: 'fm', gain: 0.045, ratio: 3.0, index: 1 },
    { freq: 2349, dur: 0.13, type: 'fm', gain: 0.05, ratio: 3.0, index: 1 },
  ],
  // Carapace: iron shell slamming shut — dissonant FM clang.
  carapace: [
    { freq: 220, dur: 0.35, type: 'fm', gain: 0.055, ratio: 1.93, index: 6, indexEnd: 0.4, at: 0 },
    { freq: 2400, dur: 0.03, type: 'noise', gain: 0.03, q: 1.5, at: 0 },
  ],
  // Gale: a rising wind whoosh.
  gale: [
    { freq: 270, dur: 0.65, type: 'noise', gain: 0.045, q: 0.75, attack: 0.12, sweep: 0.55, at: 0.06 },
    { freq: 700, dur: 0.45, type: 'noise', gain: 0.04, q: 1.2, sweep: 2.4, at: 0, attack: 0.08 },
  ],
  // Battle Standard: the pole strikes home, then a short rising call.
  battle_standard: [
    { freq: 120, dur: 0.16, type: 'fm', gain: 0.07, ratio: 1.4, index: 4, indexEnd: 0.2, at: 0 },
    { freq: 392, dur: 0.14, type: 'sawtooth', gain: 0.026, attack: 0.02, at: 0.09 },
    { freq: 523, dur: 0.14, type: 'sawtooth', gain: 0.028, attack: 0.02, at: 0.2 },
    { freq: 784, dur: 0.42, type: 'sawtooth', gain: 0.032, attack: 0.03, at: 0.31 },
  ],
  // Rampart: stone out of the ground, block by block, and home.
  rampart: [
    { freq: 210, dur: 0.12, type: 'noise', gain: 0.05, q: 0.9, sweep: 0.6, at: 0 },
    { freq: 250, dur: 0.12, type: 'noise', gain: 0.055, q: 0.9, sweep: 0.6, at: 0.09 },
    { freq: 300, dur: 0.14, type: 'noise', gain: 0.06, q: 0.9, sweep: 0.5, at: 0.18 },
    { freq: 74, dur: 0.4, type: 'fm', gain: 0.075, ratio: 1.3, index: 3, indexEnd: 0.1, at: 0.2 },
  ],
  rampart_fall: [
    { freq: 420, dur: 0.34, type: 'noise', gain: 0.045, q: 0.6, sweep: 0.35, at: 0 },
    { freq: 60, dur: 0.24, type: 'fm', gain: 0.04, ratio: 1.3, index: 2, indexEnd: 0.1, at: 0.02 },
  ],
  // Bulwark: a real FM gong — inharmonic partials that bloom then settle.
  bulwark: [
    { freq: 98, dur: 1.0, type: 'fm', gain: 0.07, ratio: 1.4, index: 5, indexEnd: 0.3, at: 0 },
    { freq: 196, dur: 0.7, type: 'fm', gain: 0.03, ratio: 2.01, index: 2, at: 0.02 },
    { freq: 1200, dur: 0.04, type: 'noise', gain: 0.02, q: 2, at: 0 },
  ],
}

const SHOT_BY_TOWER: Partial<Record<TowerType, SoundKind>> = {
  arrow: 'shot_arrow',
  cannon: 'shot_cannon',
  frost: 'shot_frost',
  tesla: 'shot_tesla',
  sniper: 'shot_sniper',
  lance: 'shot_lance',
  spikes: 'shot_spikes',
  // mint/beacon never fire projectiles
}

const SHOT_BY_SPEC: Partial<Record<TowerSpecId, SoundKind>> = {
  longbow: 'shot_longbow',
  mortar: 'shot_mortar',
  breaker: 'shot_breaker',
  blizzard: 'shot_blizzard',
  permafrost: 'shot_permafrost',
  capacitor: 'shot_capacitor',
  executor: 'shot_executor',
  overpen: 'shot_overpen',
  // The third paths borrow the voice nearest theirs.
  skyhook: 'shot_longbow',
  thunderclap: 'shot_mortar',
  glacier: 'shot_permafrost',
  backlash: 'shot_capacitor',
}

const KILL_BY_ENEMY: Partial<Record<EnemyType, SoundKind>> = {
  runner: 'kill_light',
  swarmling: 'kill_light',
  splitling: 'kill_light',
  flier: 'kill_light',
  shieldbearer: 'kill_shell',
  sapper: 'kill_shell',
  wraith: 'kill_spirit',
  healer: 'kill_spirit',
  goldback: 'treasure',
  rimestrider: 'kill_shell',
  shellback: 'kill_shell',
  slagback: 'kill_shell',
  riftshade: 'kill_spirit',
  wight: 'kill_spirit',
}

/** What a tower sounds like: its specialization's voice, else its type's. */
export function shotSound(tower: TowerType, spec?: TowerSpecId | null): SoundKind | undefined {
  return (spec && SHOT_BY_SPEC[spec]) || SHOT_BY_TOWER[tower]
}

export function killSound(enemy: EnemyType): SoundKind {
  return enemy.startsWith('boss') ? 'boss_fall' : KILL_BY_ENEMY[enemy] ?? 'kill'
}

// Per-kind minimum gap (ms). Heavy sounds repeat slower so they stay special.
const MIN_GAP: Partial<Record<SoundKind, number>> = {
  execute_ready: 1500, core_open: 1000, beam_warning: 1800,
  shot_arrow: 70,
  shot_frost: 90,
  shot_tesla: 90,
  shot_lance: 80,
  shot_spikes: 130,
  shot_cannon: 120,
  shot_sniper: 120,
  shot_mortar: 200,
  shot_blizzard: 260,
  kill: 90,
  kill_light: 80,
  felled: 700,
  spire_low: 4000,
  boss: 800,
  denied: 220,
  carapace: 400,
  gale: 400,
  cataclysm: 800,
  bulwark: 400,
  ramp_capped: 600,
  coin: 120,
  combo: 500,
  overcharge: 150,
  execute: 200,
}
const DEFAULT_MIN_GAP = 140

// Reverb send per kind: stingers get room air, rapid combat stays dry-ish so
// 10x speed doesn't smear into wash. Values are the wet-path gain share.
const REVERB_SEND: Partial<Record<SoundKind, number>> = {
  shot_arrow: 0.05,
  shot_cannon: 0.1,
  shot_frost: 0.09,
  shot_tesla: 0.05,
  shot_sniper: 0.12,
  kill: 0.06,
  boss_fall: 0.3,
  felled: 0.18,
  kill_spirit: 0.2,
  shot_executor: 0.2,
  shot_mortar: 0.14,
  spire_hit: 0.12,
  wave_cleared: 0.22,
  victory: 0.25,
  defeat: 0.2,
  relic: 0.22,
  place: 0.06,
  boss: 0.18,
  cataclysm: 0.28,
  carapace: 0.16,
  gale: 0.2,
  rout: 0.16,
  meteor: 0.2,
  frost_nova: 0.22,
  gold_rush: 0.16,
  goldback: 0.2,
  champion: 0.3,
  nemesis: 0.28,
  breach: 0.26,
  treasure: 0.2,
  bulwark: 0.3,
  battle_standard: 0.24,
  ramp_capped: 0.18,
}

// Millicell x-position -> stereo pan. The battlefield runs left (portal) to
// right (spire); sounds happen where you look for them.
function panFromX(xMillicells: number): number {
  const frac = xMillicells / (MAP_WIDTH * 1000)
  return Math.max(-0.8, Math.min(0.8, (frac - 0.5) * 1.3))
}

// Musical stingers land on CHORD tones — they're the sounds that read as
// phrases of the score. Everything else tonal snaps to the wider scale so
// rapid fire gets melodic variety without leaving the key.
const CHORD_SNAPPED: ReadonlySet<SoundKind> = new Set([
  'coin',
  'combo',
  'kill',
  'felled',
  'boss_fall',
  'ramp_capped',
  'wave_cleared',
  'victory',
  'relic',
  'place',
  'upgrade',
  'contract',
  'sell',
  'rubble',
  'gold_rush',
  'goldback',
  'treasure',
  'bulwark',
])

// Combat percussion gets a little random pitch drift so rapid fire doesn't
// sound like a machine stamping the same sample. UI layer — Math.random is
// fine here; the engine never sees it. (Tonal voices skip the jitter when
// a live key is published — detuning a quantized note defeats the point.)
const JITTERED: ReadonlySet<SoundKind> = new Set([
  'shot_arrow',
  'shot_cannon',
  'shot_frost',
  'shot_tesla',
  'shot_sniper',
  'kill',
  'spire_hit',
])

export class Sfx {
  private cues = new AudioCues()
  observe(state:RunState, identity:number): void {
    for (const cue of this.cues.observe(state,identity)) this.play(cue)
  }
  private ctx: AudioContext | null = null
  private master: DynamicsCompressorNode | null = null
  private reverb: ConvolverNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private lastPlayed: Partial<Record<SoundKind, number>> = {}
  private budget = new SoundBudget()
  private voiceEnds: number[] = []
  get musicDuck(): number { return this.budget.duck(performance.now()) }
  private reviveGeneration = 0
  private probeGeneration = 0
  private liveFlag = false
  private statusListeners = new Set<() => void>()
  muted: boolean
  // The score (music.ts) publishes its live key here; null = no music yet,
  // sounds play at their design pitch.
  tonality: (() => Tonality | null) | null = null

  constructor() {
    try { this.muted = localStorage.getItem(MUTE_KEY) === '1' } catch { this.muted = false }
  }

  // Attach the gesture and visibility listeners; the returned function
  // removes them (React effect cleanup). Outside the constructor so a
  // discarded instance (StrictMode double init, HMR) never holds listeners
  // that would spin up an AudioContext of its own.
  listen(): () => void {
    const controller = new AbortController()
    const { signal } = controller
    // Browsers require a user gesture before audio can start — and can
    // suspend a running context at any time (tab switch, OS interruption).
    // The listeners stay attached for the whole session so every gesture is
    // a chance to create OR revive the context; a one-shot unlock would
    // leave a later-suspended context dead until reload.
    //
    // Which events actually grant activation differs by input: a MOUSE
    // pointerdown counts, but a TOUCH pointerdown does not — touch grants
    // on pointerup/touchend/click. pointerdown alone left phones silent.
    const revive = () => this.ensureRunning(true)
    window.addEventListener('pointerdown', revive, { signal })
    window.addEventListener('pointerup', revive, { signal })
    window.addEventListener('touchend', revive, { passive: true, signal })
    window.addEventListener('click', revive, { signal })
    window.addEventListener('keydown', revive, { signal })
    // iOS mutes Web Audio while the ringer switch is on silent unless the
    // page declares itself a playback app (Safari 16.4+). A game's audio
    // should behave like game audio; the in-app mute button still rules.
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
    } catch {
      // best-effort — older Safari simply keeps the OS default
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.ensureRunning(false)
    }, { signal })
    return () => { controller.abort() }
  }

  // The generative score (music.ts) rides this context so autoplay-unlock
  // and zombie-revival live in exactly one place.
  musicDestination(): AudioNode | null { return this.master }

  currentContext(): AudioContext | null {
    return this.ctx
  }

  currentNoiseBuffer(): AudioBuffer | null {
    return this.noiseBuffer
  }

  // Has audio been OBSERVED working? Browsers gate audio behind a user
  // gesture — and disagree about which events count, whether resume()'s
  // promise ever settles, and whether a 'running' context is actually
  // progressing. So this is never assumed: it flips true only after a
  // probe sees the clock advance, and drops if the context dies later.
  // The UI renders sound state from this, not from hope.
  get live(): boolean {
    return this.liveFlag
  }

  // Subscribe to liveness changes; returns the unsubscribe.
  onStatusChange(cb: () => void): () => void {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }

  private setLive(v: boolean): void {
    if (this.liveFlag === v) return
    this.liveFlag = v
    for (const cb of this.statusListeners) cb()
  }

  // Ground truth, browser-agnostic: a context that is 'running' AND whose
  // currentTime advances is rendering audio. (resume() resolving is not
  // proof — Safari can leave a 'running' zombie; some browsers never
  // settle the promise at all.) One probe per attempt; a later attempt
  // supersedes an in-flight one.
  private probe(ctx: AudioContext): void {
    const gen = ++this.probeGeneration
    const t0 = ctx.currentTime
    setTimeout(() => {
      if (gen !== this.probeGeneration || this.ctx !== ctx) return
      this.setLive(ctx.state === 'running' && ctx.currentTime > t0)
    }, 200)
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0')
    } catch {
      // unsaved preference is fine
    }
    return this.muted
  }

  /** The one cue that belongs to the account rather than the run's events. */
  contractMet(): void {
    this.play('contract')
  }

  handleEvents(events: GameEvent[], specOf?: (towerId: number) => TowerSpecId | null | undefined): void {
    // The same five the board counts as one blow (session.ts).
    if (events.filter((e) => e.type === 'enemy_killed').length >= 5) this.play('felled')
    for (const e of events) {
      switch (e.type) {
        case 'tower_fired': {
          if (e.blocked) this.play('shield', panFromX(e.to.x))
          const kind = shotSound(e.tower, specOf?.(e.id))
          if (kind) this.play(kind, panFromX(e.from.x))
          break
        }
        case 'enemy_killed':
          this.play(killSound(e.enemy), panFromX(e.at.x))
          break
        case 'enemy_reached_spire':
          // The Spire sits on the right edge of every battlefield.
          this.play('spire_hit', 0.5)
          break
        case 'wave_cleared':
          this.play('wave_cleared')
          break
        case 'victory_achieved':
          this.play('victory')
          break
        case 'run_ended':
          this.play(e.outcome === 'victory' ? 'victory' : 'defeat')
          break
        case 'relic_chosen':
          if (e.relic !== null) this.play('relic')
          break
        case 'bond_formed':
          this.play('contract')
          break
        case 'doctrine_trigger':
          this.play(e.doctrine === 'shatter' ? 'shot_frost' : e.doctrine === 'storm' ? 'overcharge' : e.doctrine === 'siege' ? 'shot_sniper' : 'coin', panFromX(e.at.x))
          break
        case 'tower_specialized':
          this.play('relic') // a commitment chime — same glass bell as a relic
          break
        case 'tower_placed':
          this.play('place', panFromX((e.cell.cx + 0.5) * 1000))
          break
        case 'tower_upgraded':
        case 'tower_enhanced':
          this.play('upgrade')
          break
        case 'rock_cleared':
          this.play('rubble', panFromX((e.cell.cx + 0.5) * 1000))
          if (e.cache) this.play('treasure', panFromX((e.cell.cx + 0.5) * 1000))
          break
        case 'tower_moved':
          this.play('repair', panFromX((e.from.cx + 0.5) * 1000))
          this.play('place', panFromX((e.cell.cx + 0.5) * 1000))
          break
        case 'tower_sold':
          this.play('sell')
          break
        case 'spire_repaired':
          this.play('repair', 0.5)
          break
        case 'command_rejected':
          // Double-sent waves and steering commands are not mistakes.
          if (e.command.type !== 'start_wave') this.play('denied')
          break
        case 'enemy_spawned':
          if (e.enemy.startsWith('boss')) this.play('boss')
          else if (e.enemy === 'goldback') this.play('goldback')
          break
        case 'ability_cast':
          this.play(e.ability)
          break
        case 'cataclysm_struck':
          this.play('cataclysm')
          break
        case 'beam_overheated':
          this.play('beam_hot')
          break
        case 'boss_warning':
          this.play('boss')
          break
        case 'shrine_resolved':
          this.play(e.won ? 'relic' : 'spire_hit')
          break
        case 'boss_carapace':
          this.play('carapace')
          break
        case 'tower_jammed':
          this.play('jam', panFromX(e.to.x))
          break
        case 'peddler_arrived':
          this.play('peddler', panFromX(e.at.x))
          break
        case 'ware_bought':
          this.play('sell')
          break
        case 'cairn_woke':
          this.play('gravefire', panFromX(e.at.x))
          break
        case 'wight_rose':
          this.play('rise', panFromX(e.at.x))
          break
        case 'jam_cleared':
          this.play('overcharge', panFromX(e.at.x))
          break
        case 'horde_routed':
          this.play('rout', panFromX(e.at.x))
          break
        case 'boss_gale':
          this.play('gale')
          break
        case 'ramp_capped':
          this.play('ramp_capped', panFromX((e.cell.cx + 0.5) * 1000))
          break
        case 'mint_income':
          this.play('coin')
          break
        case 'combo_milestone':
          this.play('combo')
          break
        case 'tower_overcharged':
          this.play('overcharge', panFromX((e.cell.cx + 0.5) * 1000))
          break
        case 'champion_arrived':
          this.play(e.nemesis ? 'nemesis' : 'champion')
          break
        case 'champion_felled':
          this.play('boss_fall', panFromX(e.at.x))
          break
        case 'rampart_fell':
          this.play('rampart_fall', panFromX(e.at.x))
          break
        case 'vow_taken':
          this.play('boss')
          break
        case 'assault_chosen':
          this.play(e.assault === 'second_front' ? 'breach' : 'boss')
          break
        case 'assault_reward':
          this.play('contract')
          break
        case 'boon_chosen':
          this.play('relic') // same glass bell — a blessing accepted
          break
        case 'enemy_executed':
          this.play('execute', panFromX(e.at.x))
          break
        case 'coin_collected':
          this.play('coin', panFromX(e.to.x))
          break
        default:
          break
      }
    }
  }

  private ensureRunning(fromGesture: boolean): void {
    if (this.ctx && this.ctx.state === 'closed') this.ctx = null
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
        this.buildChain(this.ctx)
        this.prime(this.ctx)
      } catch {
        this.ctx = null
        return
      }
    }
    const ctx = this.ctx
    if (ctx.state === 'running') {
      if (!this.liveFlag) this.probe(ctx)
      return
    }
    // 'suspended' (and Safari's 'interrupted') contexts usually revive on
    // resume() — but after app switches, mobile browsers sometimes leave a
    // zombie that never resumes (or resumes mute). A resume issued from a
    // REAL user gesture must take; if it hasn't shortly after, scrap the
    // context and build a fresh one, which the same gesture authorizes.
    // The probe (not the promise) decides whether audio is actually live.
    void ctx
      .resume()
      .then(() => this.prime(ctx))
      .catch(() => {})
    this.probe(ctx)
    if (fromGesture) {
      const gen = ++this.reviveGeneration
      setTimeout(() => {
        if (gen !== this.reviveGeneration) return // a newer attempt owns recovery
        if (this.ctx !== ctx || ctx.state === 'running') return
        void ctx.close().catch(() => {})
        try {
          this.ctx = new AudioContext()
          this.buildChain(this.ctx)
          this.prime(this.ctx)
        } catch {
          this.ctx = null
        }
      }, 250)
    }
  }

  // Master bus: everything routes through a gentle compressor so dozens of
  // overlapping shots duck each other instead of clipping the output. Also
  // pre-renders the shared white-noise buffer the percussion voices loop.
  private buildChain(ctx: AudioContext): void {
    // Track this context's fate: probe when it (re)starts running, demote
    // liveness the moment it stops — the sound button must never claim
    // audio that isn't rendering.
    ctx.onstatechange = () => {
      if (this.ctx !== ctx) return
      if (ctx.state === 'running') this.probe(ctx)
      else this.setLive(false)
    }
    this.probe(ctx)
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.knee.value = 24
    comp.ratio.value = 6
    comp.attack.value = 0.003
    comp.release.value = 0.2
    comp.connect(ctx.destination)
    this.master = comp

    // Procedural room reverb: a short stereo noise burst with an exponential
    // decay as the impulse response — no assets, built once.
    try {
      const irLen = Math.floor(ctx.sampleRate * 0.9)
      const ir = ctx.createBuffer(2, irLen, ctx.sampleRate)
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch)
        for (let i = Math.floor(ctx.sampleRate * (0.014 + ch * 0.003)); i < irLen; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.8)
        }
      }
      const rev = ctx.createConvolver()
      rev.buffer = ir
      const air = ctx.createBiquadFilter()
      air.type = 'lowpass'
      air.frequency.value = 4200
      rev.connect(air)
      const cut = ctx.createBiquadFilter()
      cut.type = 'highpass'
      cut.frequency.value = 175
      air.connect(cut)
      cut.connect(comp)
      this.reverb = rev
    } catch {
      this.reverb = null // dry-only is fine
    }

    const len = Math.floor(ctx.sampleRate * 0.5)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    this.noiseBuffer = buf
  }

  // Play a silent one-sample buffer: re-primes the output path. Without
  // this, iOS can report a 'running' context that stays mute after an
  // interruption (phone call, app switch, route change).
  private prime(ctx: AudioContext): void {
    try {
      const src = ctx.createBufferSource()
      src.buffer = ctx.createBuffer(1, 1, 22050)
      src.connect(ctx.destination)
      src.start(0)
    } catch {
      // priming is best-effort
    }
  }

  private play(kind: SoundKind, pan = 0): void {
    if (this.muted || !this.ctx || !this.master || !this.noiseBuffer) return
    if (this.ctx.state !== 'running') {
      // Kick off an async revival; this sound is lost but the next one plays.
      this.ensureRunning(false)
      return
    }
    const now = performance.now()

    // Per-kind cooldown plus a global cap keep fast-forward bearable.
    const minGap = MIN_GAP[kind] ?? DEFAULT_MIN_GAP
    if (now - (this.lastPlayed[kind] ?? Number.NEGATIVE_INFINITY) < minGap) return
    const admitted = this.budget.admit(kind, now, settings.quietAudio)
    if (!admitted) return
    const {urgent} = admitted
    this.lastPlayed[kind] = now

    const ctx = this.ctx
    // Per-sound bus: notes -> (panner) -> master, with a parallel send into
    // the shared convolution reverb. Panning places combat on the
    // battlefield; the send amount decides how much room a sound gets.
    let bus: AudioNode = this.master
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner()
      panner.pan.value = pan
      panner.connect(this.master)
      bus = panner
    }
    let wet: GainNode | null = null
    if (this.reverb) {
      wet = ctx.createGain()
      wet.gain.value = REVERB_SEND[kind] ?? 0.08
      wet.connect(this.reverb)
    }
    const connect = (node: AudioNode) => {
      node.connect(bus)
      if (wet) node.connect(wet)
    }

    const base = ctx.currentTime
    const tonal = this.tonality?.() ?? null
    const pitch = JITTERED.has(kind) ? 1 + (Math.random() * 2 - 1) * 0.04 : 1
    let chained = 0 // running offset for notes without an explicit `at`
    for (const note of SOUNDS[kind]) {
      const at = base + (note.at ?? chained)
      if (note.at === undefined) chained += note.dur * 0.9
      const scaled = (note.gain * (!urgent && this.budget.duck(now) < 1 ? 0.5 : 1) * (settings.quietAudio && !urgent ? 0.55 : 1) * Math.max(0, Math.min(100, settings.volume))) / 100
      if (scaled <= 0) continue
      this.voiceEnds = this.voiceEnds.filter(end => end > ctx.currentTime)
      this.voiceEnds.push(at + note.dur + 0.02)
      measure('sfxVoices', this.voiceEnds.length)
      const gain = ctx.createGain()
      // Real attack ramp: starting a gain at full value clicks. A few ms of
      // linear rise reads as the same transient without the pop.
      const attack = Math.min(note.attack ?? 0.004, note.dur * 0.4)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.linearRampToValueAtTime(scaled, at + attack)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + note.dur)
      connect(gain)
      // Noise keeps its (jittered) design center — a bandpass sweep isn't a
      // pitch. Tonal voices fall into the live key when the score has one.
      let freq = note.freq
      if (note.type === 'noise' || tonal === null) {
        freq *= pitch
      } else {
        freq = snapToPitchClasses(freq, CHORD_SNAPPED.has(kind) ? tonal.chordPCs : tonal.scalePCs)
      }
      if (note.type === 'pluck' && ctx.sampleRate / freq < 144) {
        // Feedback cycles have a minimum delay of one render quantum.
        // Above that pitch a short triangle gives a more accurate string.
        const string = ctx.createOscillator()
        string.type = 'triangle'
        string.frequency.setValueAtTime(freq * 1.025, at)
        string.frequency.exponentialRampToValueAtTime(freq, at + 0.012)
        string.connect(gain)
        string.start(at)
        string.stop(at + note.dur + 0.02)
      } else if (note.type === 'pluck') {
        // Karplus-Strong: a 2-period noise burst excites a tuned feedback
        // delay; a lowpass in the loop damps it like a real string. The
        // feedback gain is derived so the string rings for exactly `dur`.
        const period = 1 / freq
        const src = ctx.createBufferSource()
        src.buffer = this.noiseBuffer
        src.loop = true
        const burst = ctx.createGain()
        burst.gain.setValueAtTime(1, at)
        burst.gain.exponentialRampToValueAtTime(0.001, at + period * 2)
        const fc = Math.min(12000, freq * 6)
        const delay = ctx.createDelay(0.05)
        // The in-loop damping filter adds ~1/(2π·fc) of group delay, which
        // rings the string ~45 cents FLAT of the commanded pitch. Arbitrary
        // design pitches hid that; key-quantized ones can't — shorten the
        // line by the filter delay so the pluck sounds at pitch.
        delay.delayTime.value = Math.max(period / 2, period - 1 / (2 * Math.PI * fc))
        const damp = ctx.createBiquadFilter()
        damp.type = 'lowpass'
        damp.frequency.value = fc
        damp.Q.value = 1 // pinned: the tuning compensation above assumes it
        const fb = ctx.createGain()
        fb.gain.setValueAtTime(Math.pow(0.001, period / note.dur), at)
        src.connect(burst)
        burst.connect(delay)
        delay.connect(damp)
        damp.connect(fb)
        fb.connect(delay) // the string loop
        damp.connect(gain)
        src.start(at)
        src.stop(at + period * 2 + 0.01)
        // Cut the loop once the note ends so the feedback graph dies.
        fb.gain.setValueAtTime(fb.gain.value, at + note.dur)
        fb.gain.linearRampToValueAtTime(0, at + note.dur + 0.05)
      } else if (note.type === 'fm') {
        // Two-operator FM: modulator depth starts at `index` carriers and
        // collapses toward `indexEnd`, so the timbre evolves inside the hit
        // (bright metallic attack -> clean ring) like a struck object.
        const carrier = ctx.createOscillator()
        carrier.type = 'sine'
        carrier.frequency.setValueAtTime(freq, at)
        if (note.sweep) carrier.frequency.exponentialRampToValueAtTime(freq * note.sweep, at + note.dur)
        const mod = ctx.createOscillator()
        mod.type = 'sine'
        mod.frequency.setValueAtTime(freq * (note.ratio ?? 2), at)
        if (note.sweep) mod.frequency.exponentialRampToValueAtTime(freq * (note.ratio ?? 2) * note.sweep, at + note.dur)
        const depth = ctx.createGain()
        const index = note.index ?? 2
        depth.gain.setValueAtTime(freq * index, at)
        depth.gain.exponentialRampToValueAtTime(Math.max(0.01, freq * (note.indexEnd ?? index * 0.05)), at + note.dur)
        mod.connect(depth)
        depth.connect(carrier.frequency)
        carrier.connect(gain)
        mod.start(at)
        carrier.start(at)
        mod.stop(at + note.dur + 0.02)
        carrier.stop(at + note.dur + 0.02)
      } else if (note.type === 'noise') {
        const src = ctx.createBufferSource()
        src.buffer = this.noiseBuffer
        src.loop = true
        const bp = ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.setValueAtTime(freq, at)
        bp.Q.value = note.q ?? 1
        if (note.sweep) bp.frequency.exponentialRampToValueAtTime(freq * note.sweep, at + note.dur)
        src.connect(bp)
        bp.connect(gain)
        src.start(at, Math.random() * this.noiseBuffer.duration)
        src.stop(at + note.dur + 0.02)
      } else {
        // Tonal notes play as a detuned pair through a softening lowpass:
        // the chorus thickens thin oscillators and the filter shaves the
        // raw-synth harshness off saws and squares.
        const startOsc = (detuneCents: number, g: number) => {
          const osc = ctx.createOscillator()
          osc.type = note.type as OscillatorType
          osc.frequency.setValueAtTime(freq, at)
          osc.detune.value = detuneCents
          if (note.sweep) osc.frequency.exponentialRampToValueAtTime(freq * note.sweep, at + note.dur)
          const into = ctx.createGain()
          into.gain.value = g
          osc.connect(into)
          osc.start(at)
          osc.stop(at + note.dur + 0.02)
          return into
        }
        if (note.pure) {
          startOsc(0, 1).connect(gain)
        } else {
          const lp = ctx.createBiquadFilter()
          lp.type = 'lowpass'
          lp.frequency.value = Math.min(12000, Math.max(1400, freq * 3.2))
          lp.frequency.setValueAtTime(lp.frequency.value, at)
          lp.frequency.exponentialRampToValueAtTime(Math.max(450, freq * 1.3), at + note.dur)
          lp.Q.value = 0.5
          startOsc(-6, 0.55).connect(lp)
          startOsc(6, 0.55).connect(lp)
          lp.connect(gain)
        }
      }
    }
  }
}

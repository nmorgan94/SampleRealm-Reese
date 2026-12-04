// What the rope's shaders are given, from the sound and the settings
import type { Uniforms } from '@samplerealm/modules/editor/ShaderCanvas.tsx';
import { UPDATE_HZ } from '@samplerealm/modules/editor/meter.ts';
import { MAX_VOICES, type Live } from '../backend.ts';

export const SETTING_IDS = [
  'oscAWave', 'oscBWave', 'unisonVoices', 'detune', 'sub', 'drive', 'cutoff', 'resonance', 'filter24db', 'lfoDepth',
] as const;
export type Settings = Record<(typeof SETTING_IDS)[number], number>;

export type Sound = Pick<Live, 'frequency' | 'level' | 'lfoPhase' | 'driftsA' | 'driftsB'>;

// E1, about where a Reese is played
const USUAL_FREQUENCY = 41.2;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smoothstep = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

// A voice's tuning, as ReeseVoice::setParameters
export const centsOf = ({ unisonVoices, detune }: Pick<Settings, 'unisonVoices' | 'detune'>, voice: number, isB: boolean) => {
  const spread = unisonVoices > 1 ? (voice / (unisonVoices - 1) - 0.5) * 2 : 0;
  return (isB ? spread + 0.5 : spread) * detune;
};

// Drifting faster than the frames can show is drawn as a full turn of haze that stays where it is
const hazeOf = (frequency: number, cents: number) =>
  smoothstep(0.2, 0.45, (frequency * Math.abs(2 ** (cents / 1200) - 1)) / UPDATE_HZ);

const toNearest = (drift: number) => drift - Math.round(drift);

const RESONANCE = { min: 0.1, range: 1.1 };

// The cutoff's whole range shows. The LFO moves this more than it moves the filter, or it wouldn't
const sharpnessOf = ({ cutoff, lfoDepth, filter24db }: Settings, { frequency, lfoPhase }: Sound) => {
  const open = clamp(Math.log2(cutoff / frequency) / 8.2 + 0.26 * lfoDepth * Math.sin(2 * Math.PI * lfoPhase));
  return filter24db ? open ** 2 : open;
};

// A's voices, each followed by B's
const interleaved = (value: (voice: number, isB: boolean) => number) =>
  Array.from({ length: 2 * MAX_VOICES }, (_, i) => value(i >> 1, i % 2 === 1));

const uniformsFor = (settings: Settings, sound: Sound, offsets: number[], hazes: number[]): Uniforms => ({
  offsets,
  hazes,
  voices: settings.unisonVoices,
  waves: [settings.oscAWave, settings.oscBWave],
  level: sound.level,
  sharpness: sharpnessOf(settings, sound),
  ringing: 0.34 * clamp((settings.resonance - RESONANCE.min) / RESONANCE.range) ** 1.3 * (settings.filter24db ? 1.25 : 1),
  winding: clamp(2.1 * (sound.frequency / USUAL_FREQUENCY) ** 0.8, 1.1, 5.2),
  drive: settings.drive,
  sub: settings.sub,
});

export function ropeUniforms(settings: Settings, heard: Sound): Uniforms {
  const sound = { ...heard, frequency: heard.frequency || USUAL_FREQUENCY };
  const hazes = interleaved((voice, isB) => hazeOf(sound.frequency, centsOf(settings, voice, isB)));
  const offsets = interleaved((voice, isB) => toNearest((isB ? sound.driftsB : sound.driftsA)[voice] ?? 0));
  return uniformsFor(settings, sound, offsets.map((offset, i) => offset * (1 - hazes[i]!)), hazes);
}

// Cycles for each cent. The furthest two voices can be tuned apart, 100 cents, is then well under half a cycle, so a
// picture that keeps still never looks like voices out of phase
const STILL_CYCLES_PER_CENT = 0.0025;

// While the UI keeps still: not a moment of the sound but the settings, each strand as far out as its voice is tuned
export function stillUniforms(settings: Settings): Uniforms {
  const offsets = interleaved((voice, isB) => centsOf(settings, voice, isB) * STILL_CYCLES_PER_CENT);
  const sound = { frequency: USUAL_FREQUENCY, level: 0.85, lfoPhase: 0, driftsA: [], driftsB: [] };
  return uniformsFor(settings, sound, offsets, offsets.map(() => 0));
}

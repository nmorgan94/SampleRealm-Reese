import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ropeUniforms, SETTING_IDS, stillUniforms, type Settings, type Sound } from '../src/rope/scene.ts';
import { param } from './engine.ts';

const settings = (changed: Partial<Settings> = {}): Settings => ({
  oscAWave: 1, oscBWave: 1, unisonVoices: 1, detune: 12, sub: 0.35, drive: 0.15, cutoff: 1800, resonance: 0.2, filter24db: 0, lfoDepth: 0.25, ...changed,
});

const sound = (changed: Partial<Sound> = {}): Sound => ({
  frequency: 41.2, level: 1, lfoPhase: 0, driftsA: new Array(8).fill(0), driftsB: new Array(8).fill(0), ...changed,
});

const numbers = (value: unknown) => {
  assert.ok(Array.isArray(value));
  return value.map(Number);
};
const sharpness = (changedSettings: Partial<Settings>, changedSound: Partial<Sound> = {}) =>
  Number(ropeUniforms(settings(changedSettings), sound(changedSound)).sharpness);

// The voices that play, A's first
const offsetsOf = (uniforms: { offsets?: unknown }, unisonVoices: number) => {
  const offsets = numbers(uniforms.offsets).slice(0, 2 * unisonVoices);
  return { a: offsets.filter((_, i) => i % 2 === 0), b: offsets.filter((_, i) => i % 2 === 1) };
};

test('each strand is as far round as its voice has drifted', () => {
  const driftsA = [0, 0.25, 0.9];
  const driftsB = [0.1, 0.4, 0.75];
  const { a, b } = offsetsOf(ropeUniforms(settings({ unisonVoices: 3 }), sound({ driftsA, driftsB })), 3);
  [0, 0.25, -0.1].forEach((offset, i) => assert.ok(Math.abs(a[i]! - offset) < 1e-9, `A ${a[i]}`));
  [0.1, 0.4, -0.25].forEach((offset, i) => assert.ok(Math.abs(b[i]! - offset) < 1e-9, `B ${b[i]}`));
});

test('a voice drifting too fast for the frames is a haze that stays where it is', () => {
  const at = (frequency: number, drift: number) =>
    ropeUniforms(settings({ unisonVoices: 8, detune: 40 }), sound({ frequency, driftsB: new Array(8).fill(drift) }));

  assert.ok(numbers(at(41.2, 0.4).hazes).every((haze) => haze === 0));
  assert.equal(numbers(at(1000, 0.4).hazes)[15], 1);
  assert.equal(numbers(at(1000, 0.4).offsets)[15], numbers(at(1000, 0.1).offsets)[15]);
});

test('the whole of the cutoff shows, the LFO sweeps it, and 24dB is softer', () => {
  const opens = [40, 200, 1000, 5000, 18000].map((cutoff) => sharpness({ cutoff, lfoDepth: 0 }));
  for (let i = 1; i < opens.length; i++) assert.ok(opens[i]! > opens[i - 1]! + 0.1, opens.join(' '));

  assert.ok(sharpness({}, { lfoPhase: 0.25 }) > sharpness({}, { lfoPhase: 0 }));
  assert.ok(sharpness({}, { lfoPhase: 0.75 }) < sharpness({}, { lfoPhase: 0 }));
  assert.equal(sharpness({ lfoDepth: 0 }, { lfoPhase: 0.25 }), sharpness({ lfoDepth: 0 }));
  assert.ok(sharpness({ filter24db: 1 }) < sharpness({}));
});

test('resonance rings from none to its most over the whole of its knob', () => {
  const { min, max } = param('resonance');
  const ringing = (resonance: number) => Number(ropeUniforms(settings({ resonance }), sound()).ringing);
  assert.equal(ringing(min), 0);
  assert.ok(ringing(max - 0.05) < ringing(max));
});

test('before the first note, which has no pitch yet, the rope is one that can be drawn', () => {
  const uniforms = ropeUniforms(settings(), sound({ frequency: 0, level: 0 }));
  assert.deepEqual(uniforms, ropeUniforms(settings(), sound({ level: 0 })));
});

test('the still rope has every voice in step without detune', () => {
  const { a, b } = offsetsOf(stillUniforms(settings({ unisonVoices: 8, detune: 0 })), 8);
  assert.ok([...a, ...b].every((offset) => Math.abs(offset) < 1e-9));
});

test('the still rope has its strands in order of tuning, and never out of phase', () => {
  const { min, max } = param('detune');

  for (const unisonVoices of [1, 2, 5, 8]) {
    for (const detune of [min, 12, max]) {
      const { a, b } = offsetsOf(stillUniforms(settings({ unisonVoices, detune })), unisonVoices);
      const all = [...a, ...b];
      assert.ok(Math.max(...all) - Math.min(...all) <= 0.25 + 1e-9, `${unisonVoices} ${detune}`);
      if (detune === 0) continue;
      for (let i = 1; i < unisonVoices; i++) assert.ok(a[i]! > a[i - 1]! && b[i]! > b[i - 1]!);
      a.forEach((offset, i) => assert.ok(b[i]! > offset));
    }
  }
});

test('the still rope answers every setting but the LFO, which it holds at its middle', () => {
  const start = settings({ unisonVoices: 2 });
  const changed: Settings = { oscAWave: 0, oscBWave: 2, unisonVoices: 5, detune: 30, sub: 0.9, drive: 0.8, cutoff: 400, resonance: 0.9, filter24db: 1, lfoDepth: 1 };

  for (const id of SETTING_IDS) {
    const isSame = JSON.stringify(stillUniforms({ ...start, [id]: changed[id] })) === JSON.stringify(stillUniforms(start));
    assert.equal(isSame, id === 'lfoDepth', id);
  }
});

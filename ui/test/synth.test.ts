// The engine's notes and sound. The plugin's Catch2 tests cover parameters, state and finite output
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockSize, maxError, rms, sampleRate } from '@samplerealm/modules/testing/engine.ts';
import { EnvelopeStage } from '../src/backend.ts';
import { shapeProgress } from '../src/curves.ts';
import { toLive } from '../src/live.ts';
import { centsOf } from '../src/rope/scene.ts';
import { engine as monoEngine, info } from './engine.ts';

const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;
const PITCH_WHEEL = 0xe0;
const VELOCITY = 100;
const UNPREPARED_RATE = 44100;

// Played a block at a time, as the demo's worklet plays it. Null: never prepared, so at the engine's default rate
function synth(rate: number | null = sampleRate) {
  const { engine, set, renderBlocks } = monoEngine(rate);
  const blocksOf = (seconds: number) => Math.round((seconds * (rate ?? UNPREPARED_RATE)) / blockSize);
  const play = (seconds: number) => Array.from(renderBlocks(blocksOf(seconds) * blockSize)[0]!);

  return {
    engine,
    set,
    setAll: (values: Record<string, number>) => Object.entries(values).forEach(([id, value]) => set(id, value)),
    block: () => Array.from(renderBlocks(blockSize)[0]!),
    play,
    noteOn: (note: number) => engine.midi(NOTE_ON, note, VELOCITY),
    noteOff: (note: number) => engine.midi(NOTE_OFF, note, 0),
    live: () => toLive(Array.from(new Float32Array(engine.memory.buffer, engine.live(), engine.liveSize()))),
  };
}

// No detune, sub or drive: one clean waveform, without beating
function plain() {
  const plainSynth = synth();
  plainSynth.set('detune', 0);
  plainSynth.set('sub', 0);
  plainSynth.set('drive', 0);
  return plainSynth;
}

// Triangles through a wide open filter, so zero crossings give the pitch
function pureTone() {
  const toneSynth = plain();
  toneSynth.set('oscAWave', 2);
  toneSynth.set('oscBWave', 2);
  toneSynth.set('lfoDepth', 0);
  toneSynth.set('cutoff', 18000);
  return toneSynth;
}

const peak = (samples: number[]) => Math.max(...samples.map(Math.abs));


// From the first to the last rising zero crossing, each placed between its two samples
const frequency = (samples: number[]) => {
  const crossings: number[] = [];
  for (let index = 1; index < samples.length; index++) {
    const before = samples[index - 1]!;
    const after = samples[index]!;
    if (before < 0 && after >= 0) crossings.push(index - 1 + before / (before - after));
  }
  return ((crossings.length - 1) * sampleRate) / (crossings.at(-1)! - crossings[0]!);
};

const semitones = (ratio: number) => 12 * Math.log2(ratio);

// Note 48, two octaves down
const C1 = 440 * 2 ** ((24 - 69) / 12);

// Radix-2 FFT of a power-of-two length, as the level in each bin
const spectrum = (samples: number[]) => {
  const length = samples.length;
  const real = Float64Array.from(samples);
  const imaginary = new Float64Array(length);

  for (let index = 1, swapWith = 0; index < length; index++) {
    let bit = length >> 1;
    for (; swapWith & bit; bit >>= 1) swapWith ^= bit;
    swapWith ^= bit;
    if (index < swapWith) {
      [real[index], real[swapWith]] = [real[swapWith]!, real[index]!];
    }
  }

  for (let size = 2; size <= length; size *= 2) {
    for (let step = 0; step < size / 2; step++) {
      const cos = Math.cos((2 * Math.PI * step) / size);
      const sin = -Math.sin((2 * Math.PI * step) / size);
      for (let first = step; first < length; first += size) {
        const second = first + size / 2;
        const rotatedReal = real[second]! * cos - imaginary[second]! * sin;
        const rotatedImaginary = real[second]! * sin + imaginary[second]! * cos;
        real[second] = real[first]! - rotatedReal;
        imaginary[second] = imaginary[first]! - rotatedImaginary;
        real[first] = real[first]! + rotatedReal;
        imaginary[first] = imaginary[first]! + rotatedImaginary;
      }
    }
  }

  return real.map((value, bin) => Math.hypot(value, imaginary[bin]!));
};

// The loudest tone below the limit that is no harmonic of the note, in dB against its fundamental
const loudestAlias = (samples: number[], fundamental: number, limitHz: number) => {
  const binWidth = sampleRate / samples.length;
  const windowed = samples.map((sample, index) => sample * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / samples.length)));

  // The fundamental sits between bins, so it is measured at its own frequency
  let fundamentalReal = 0;
  let fundamentalImaginary = 0;
  windowed.forEach((sample, index) => {
    const angle = (2 * Math.PI * fundamental * index) / sampleRate;
    fundamentalReal += sample * Math.cos(angle);
    fundamentalImaginary += sample * Math.sin(angle);
  });

  const levels = spectrum(windowed);
  let loudest = 0;
  for (let bin = Math.ceil(40 / binWidth); bin * binWidth < limitHz; bin++) {
    const fromHarmonic = Math.abs(bin * binWidth - fundamental * Math.round((bin * binWidth) / fundamental));
    // Clear of each harmonic's own spread in the window
    if (fromHarmonic > 16 * binWidth) loudest = Math.max(loudest, levels[bin]!);
  }
  return 20 * Math.log10(loudest / Math.hypot(fundamentalReal, fundamentalImaginary));
};

// Cycles of the level's movement, from the RMS of 40 ms windows
const modulationCycles = (samples: number[]) => {
  const window = sampleRate / 25;
  const levels: number[] = [];
  for (let start = 0; start + window <= samples.length; start += window) levels.push(rms(samples.slice(start, start + window)));
  const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  let rising = 0;
  for (let index = 1; index < levels.length; index++) if (levels[index - 1]! < mean && levels[index]! >= mean) rising++;
  return rising;
};

test('the ui info carries the version, the commit and the build type', () => {
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.match(info.commit, /^([0-9a-f]{7,}(-local)?|unknown)$/);
  assert.match(info.build, /^(Debug|Release)$/);
});

test('notes play two octaves down', () => {
  const played = pureTone();

  played.noteOn(69);
  played.play(0.1);

  assert.ok(Math.abs(semitones(frequency(played.play(1)) / 110)) < 0.01);
});

test('the pitch wheel bends up to two semitones either way', () => {
  for (const [lsb, msb, expected] of [[0x7f, 0x7f, 2], [0, 0, -2]] as const) {
    const played = pureTone();

    played.noteOn(69);
    played.engine.midi(PITCH_WHEEL, lsb, msb);
    played.play(0.1);

    assert.ok(Math.abs(semitones(frequency(played.play(1)) / 110) - expected) < 0.01, `bend to ${expected}`);
  }
});

test('output scales the level', () => {
  const render = (output: number) => {
    const played = synth();
    played.set('output', output);
    played.noteOn(48);
    return peak(played.play(0.3));
  };

  assert.ok(Math.abs(render(0.5) / render(1) - 0.5) < 1e-6);
});

test('the 24 dB filter is darker than the 12 dB one', () => {
  const render = (filter24db: number) => {
    const played = synth();
    played.set('cutoff', 300);
    played.set('lfoDepth', 0);
    played.set('filter24db', filter24db);
    played.noteOn(60);
    played.play(0.1);
    return rms(played.play(0.5));
  };

  assert.ok(render(1) < 0.8 * render(0));
});

test('a synced LFO follows the tempo', () => {
  const cycles = (bpm?: number) => {
    const played = plain();
    played.set('cutoff', 400);
    played.set('lfoDepth', 1);
    played.set('lfoSync', 1);
    played.set('lfoSyncRate', 6); // 1/4
    if (bpm) played.engine.setTransport(bpm, true, 0);
    played.noteOn(72);
    played.play(0.1);
    return modulationCycles(played.play(2));
  };

  // A quarter note: once a second at 60 BPM
  for (const [bpm, expected] of [[60, 2], [120, 4], [240, 8]]) {
    const counted = cycles(bpm);
    assert.ok(Math.abs(counted - expected!) <= 1, `${counted} cycles at ${bpm} BPM`);
  }

  // 174 BPM until the page sets one
  const counted = cycles();
  assert.ok(Math.abs(counted - 5.8) <= 1, `${counted} cycles at the default tempo`);
});

test('bad input is ignored', () => {
  const played = synth();

  played.engine.setParam(-1, 1);
  played.engine.setParam(1000, 1);
  played.engine.midi(0x40, 60, 100);
  played.engine.midi(0xf8, 0, 0);
  assert.equal(peak(played.play(0.1)), 0);

  played.noteOn(48);
  assert.doesNotThrow(() => played.engine.render(100000));
  assert.doesNotThrow(() => played.engine.render(-5));
  assert.ok(peak(played.play(0.1)) > 0);
});

const hz = (note: number) => 440 * 2 ** ((note - 24 - 69) / 12);
const near = (actual: number, note: number) => Math.abs(semitones(actual / hz(note))) < 0.05;

test('the filter stays stable when the cutoff is above Nyquist', () => {
  for (const slope of [0, 1]) {
    const played = synth(22050);
    played.set('cutoff', 18000);
    played.set('lfoDepth', 1);
    played.set('resonance', 1.2);
    played.set('filter24db', slope);

    played.noteOn(48);
    const level = peak(played.play(0.5));
    assert.ok(level > 0.05 && level < 2, `peak ${level} with filter24db ${slope}`);
  }
});

test('rendering before prepare matches a 44.1 kHz engine', () => {
  const render = (played: ReturnType<typeof synth>) => {
    played.set('filter24db', 1);
    played.noteOn(48);
    return played.block();
  };

  assert.deepEqual(render(synth(null)), render(synth(UNPREPARED_RATE)));
});

test('saw and square stay clean high up the keyboard', () => {
  for (const [note, limitHz, ceiling] of [[96, 5000, -50], [127, 18000, -33]] as const) {
    for (const wave of [0, 1]) {
      const played = plain();
      played.set('oscAWave', wave);
      played.set('oscBWave', wave);
      played.set('lfoDepth', 0);
      played.set('cutoff', 18000);

      played.noteOn(note);
      played.play(0.2);
      const alias = loudestAlias(played.play(1).slice(0, 2 ** 15), hz(note), limitHz);
      assert.ok(alias < ceiling, `${alias.toFixed(1)} dB with wave ${wave} at note ${note}`);
    }
  }
});

test('a note played while another is held glides to it without restarting the envelope', () => {
  const played = pureTone();
  played.set('glideTime', 0.1);

  played.noteOn(60);
  const before = played.play(0.3);
  played.noteOn(67);
  const after = played.play(0.01);
  const gliding = played.play(0.05);
  played.play(1);
  const settled = played.play(0.5);

  assert.ok(rms(after) > 0.8 * rms(before.slice(-480)), 'the level carries on');
  const midGlide = frequency(gliding);
  assert.ok(midGlide > hz(60) * 1.01 && midGlide < hz(67) * 0.99, `${midGlide} Hz mid glide`);
  assert.ok(near(frequency(settled), 67));
});

const TIME = 0;
const RATE = 1;

// Played from 48, as semitones above it
function slide(glideMode: number, glideTime: number) {
  const played = synth();
  played.set('glideMode', glideMode);
  played.set('glideTime', glideTime);
  played.noteOn(48);
  played.play(0.1);
  return { ...played, at: () => semitones(played.live().frequency / C1) };
}

const isAt = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.15, `${actual} semitones, not ${expected}`);

test('in Time mode every slide takes the glide time, straight in pitch', () => {
  for (const interval of [3, 12, -24]) {
    const { noteOn, play, at } = slide(TIME, 0.4);
    noteOn(48 + interval);
    play(0.1);
    isAt(at(), interval / 4);
    play(0.2);
    isAt(at(), (interval * 3) / 4);
    play(0.11);
    assert.ok(Math.abs(at() - interval) < 1e-3);
  }
});

test('in Rate mode the glide time is for an octave', () => {
  for (const interval of [6, 12, -24]) {
    const { noteOn, play, at } = slide(RATE, 0.4);
    noteOn(48 + interval);
    play(0.1);
    isAt(at(), 3 * Math.sign(interval));
    play((0.4 * Math.abs(interval)) / 12 - 0.1 + 0.01);
    assert.ok(Math.abs(at() - interval) < 1e-3);
  }
});

test('a note played or let go mid-slide slides on from where the pitch is', () => {
  const { noteOn, noteOff, play, at } = slide(TIME, 0.4);
  noteOn(60);
  play(0.2);
  isAt(at(), 6);
  noteOn(72);
  play(0.2);
  isAt(at(), 15);
  noteOff(72);
  play(0.2);
  isAt(at(), 13.5);
  play(0.21);
  assert.ok(Math.abs(at() - 12) < 1e-3);
});

test('playing the new note again mid-slide, or letting go of the old one, leaves the slide alone', () => {
  for (const mode of [TIME, RATE]) {
    const { noteOn, noteOff, play, at } = slide(mode, 0.4);
    noteOn(60);
    play(0.1);
    noteOn(60);
    play(0.1);
    isAt(at(), 6);
    noteOff(48);
    play(0.1);
    isAt(at(), 9);
    play(0.11);
    assert.ok(Math.abs(at() - 12) < 1e-3);
  }
});

test('without glide a held note changes pitch at once', () => {
  for (const mode of [TIME, RATE]) {
    const { noteOn, block, at } = slide(mode, 0);
    noteOn(60);
    block();
    assert.ok(Math.abs(at() - 12) < 1e-3);
  }
});

test('a note played with none held starts at its pitch, with no glide', () => {
  const played = pureTone();
  played.set('glideTime', 1);
  played.set('release', 0.5);

  played.noteOn(60);
  played.play(0.2);
  played.noteOff(60);
  played.play(0.05);
  played.noteOn(67);

  assert.ok(near(frequency(played.play(0.1)), 67));
});

test('releasing the newest note returns to the one still held', () => {
  const played = pureTone();

  played.noteOn(60);
  played.noteOn(67);
  played.play(0.2);
  played.noteOff(67);
  played.play(0.05);

  const returned = played.play(0.5);
  assert.ok(peak(returned) > 0.05, 'still sounding');
  assert.ok(near(frequency(returned), 60));
});

test('the sound releases only when the last held note goes', () => {
  const played = pureTone();
  played.set('release', 0.05);

  played.noteOn(60);
  played.noteOn(67);
  played.play(0.2);
  played.noteOff(60);
  played.play(0.2);

  const stillHeld = played.play(0.2);
  assert.ok(peak(stillHeld) > 0.05, 'still sounding');
  assert.ok(near(frequency(stillHeld), 67));

  played.noteOff(67);
  played.play(0.3);
  assert.equal(peak(played.play(0.05)), 0);
});

test('All Notes Off releases every held note', () => {
  const played = synth();
  played.set('release', 0.05);

  played.noteOn(60);
  played.noteOn(67);
  played.play(0.2);
  played.engine.midi(0xb0, 123, 0);
  played.play(0.3);
  assert.equal(peak(played.play(0.05)), 0);

  // Nothing is left held to come back
  played.noteOn(48);
  played.noteOff(48);
  played.play(0.3);
  assert.equal(peak(played.play(0.05)), 0);
});

test('the one channel reads back for any channel the worklet asks for, and only the first has a level', () => {
  const played = synth();
  played.noteOn(48);
  played.play(0.1);

  assert.equal(played.engine.channel(1), played.engine.channel(0));
  assert.equal(played.engine.peak(1), 0);
  assert.ok(played.engine.peak(0) > 0);
});

const CYCLES_APART = 0.002;
const isSamePlace = (a: number, b: number) => Math.abs(a - b - Math.round(a - b)) < CYCLES_APART;

test('each live voice drifts from the note at the speed it is tuned away from it', () => {
  const played = synth();
  const tuning = { unisonVoices: 5, detune: 30 };
  played.setAll(tuning);
  played.noteOn(48);
  played.play(0.1);
  const before = played.live();
  const seconds = played.play(1).length / sampleRate;
  const after = played.live();

  const drift = (cents: number) => C1 * (2 ** (cents / 1200) - 1) * seconds;
  for (let voice = 0; voice < 5; voice++) {
    assert.ok(isSamePlace(after.driftsA[voice]! - before.driftsA[voice]!, drift(centsOf(tuning, voice, false))), `A ${voice}`);
    assert.ok(isSamePlace(after.driftsB[voice]! - before.driftsB[voice]!, drift(centsOf(tuning, voice, true))), `B ${voice}`);
  }
});

test('live voices keep in step without detune', () => {
  const played = synth();
  played.set('unisonVoices', 8);
  played.set('detune', 0);
  played.noteOn(48);
  played.play(2);
  const { driftsA, driftsB } = played.live();
  for (const drift of [...driftsA, ...driftsB]) assert.equal(drift, driftsA[0]);
  // The sub's phase rounds a little differently
  assert.ok(Math.abs(driftsA[0]!) < 0.01, `${driftsA[0]}`);
});

test('the live frequency is the one heard, through a glide and a bend', () => {
  const played = synth();
  played.set('glideTime', 0.2);
  played.noteOn(48);
  played.play(0.1);
  assert.ok(Math.abs(played.live().frequency - C1) < 0.01);

  played.noteOn(60);
  played.play(0.1);
  const sliding = played.live().frequency;
  assert.ok(sliding > C1 * 1.1 && sliding < C1 * 1.9, `${sliding}`);

  played.play(3);
  played.engine.midi(PITCH_WHEEL, 0x7f, 0x7f);
  played.play(0.1);
  assert.ok(Math.abs(semitones(played.live().frequency / C1) - 14) < 0.01);
});

test('the live envelope names its stage, and keeps where a note was let go', () => {
  const played = synth();
  played.set('attack', 0.1);
  played.set('decay', 0.1);
  played.set('sustain', 0.5);
  played.set('release', 0.1);
  const stages: number[] = [played.live().stage];
  const playTo = (seconds: number) => {
    played.play(seconds);
    stages.push(played.live().stage);
  };

  played.noteOn(48);
  playTo(0.05);
  assert.ok(Math.abs(played.live().level - (0.5 * VELOCITY) / 127) < 0.03, `${played.live().level}`);
  playTo(0.1);
  playTo(0.1);
  assert.equal(played.live().envelope, 0.5);
  played.noteOff(48);
  playTo(0.05);
  assert.equal(played.live().releasedFrom, 0.5);
  playTo(0.1);

  const { Idle, Attack, Decay, Sustain, Release } = EnvelopeStage;
  assert.deepEqual(stages, [Idle, Attack, Decay, Sustain, Release, Idle]);
  assert.equal(played.live().level, 0);
});

test('each curve bends its own stage, which takes as long', () => {
  for (const curve of [-0.6, 0, 0.6]) {
    const played = synth();
    const { attack, decay, sustain, release } = { attack: 0.1, decay: 0.4, sustain: 0.5, release: 0.4 };
    played.setAll({ attack, decay, sustain, release });
    // Each other than the rest
    const curves = { attackCurve: curve, decayCurve: -curve, releaseCurve: curve / 2 };
    played.setAll(curves);

    const midway = (seconds: number, expected: number) => {
      played.play(seconds / 2);
      const { envelope } = played.live();
      assert.ok(Math.abs(envelope - expected) < 0.02, `${curve}: ${envelope}, not ${expected}`);
      played.play(seconds / 2);
    };

    played.noteOn(48);
    midway(attack, shapeProgress(0.5, curves.attackCurve));
    midway(decay, 1 + (sustain - 1) * shapeProgress(0.5, curves.decayCurve));
    played.play(0.02);
    assert.equal(played.live().stage, EnvelopeStage.Sustain);
    played.noteOff(48);
    midway(release, sustain * (1 - shapeProgress(0.5, curves.releaseCurve)));
    played.play(0.02);
    assert.equal(played.live().stage, EnvelopeStage.Idle);
  }
});

test('a release takes its own time, wherever the note was let go', () => {
  for (const held of [0.02, 0.1, 0.5]) {
    for (const sustain of [0, 0.5]) {
      const played = synth();
      played.setAll({ attack: 0.05, decay: 0.2, sustain, release: 0.2 });
      played.noteOn(48);
      played.play(held);
      played.noteOff(48);
      played.play(0.1);
      const { envelope, releasedFrom } = played.live();
      assert.ok(Math.abs(envelope - releasedFrom / 2) < 0.01, `held ${held}, sustain ${sustain}: ${envelope} from ${releasedFrom}`);
      played.play(0.09);
      if (releasedFrom > 0) assert.equal(played.live().stage, EnvelopeStage.Release, `held ${held}, sustain ${sustain}`);
      played.play(0.02);
      assert.equal(played.live().stage, EnvelopeStage.Idle, `held ${held}, sustain ${sustain}`);
    }
  }
});

test('a note-off during the release leaves it alone', () => {
  const played = synth();
  played.setAll({ attack: 0.01, sustain: 1, release: 0.4 });
  played.noteOn(48);
  played.play(0.1);
  played.noteOff(48);
  played.play(0.2);
  played.noteOff(48);
  played.play(0.1);
  assert.ok(Math.abs(played.live().envelope - 0.25) < 0.01, `${played.live().envelope}`);
  played.engine.midi(0xb0, 123, 0);
  played.play(0.11);
  assert.equal(played.live().stage, EnvelopeStage.Idle);
});

test("a curve or Sustain moved while a note plays doesn't jump the envelope", () => {
  const moves = [['attackCurve', 0.05], ['decayCurve', 0.2], ['sustain', 0.2], ['sustain', 0.6], ['releaseCurve', 1]] as const;

  for (const [id, at] of moves) {
    const played = synth();
    played.setAll({ attack: 0.1, decay: 0.3, sustain: 0.8, release: 0.5 });
    played.noteOn(48);
    played.play(Math.min(at, 0.9));
    if (at >= 0.9) {
      played.noteOff(48);
      played.play(0.1);
    }

    const before = played.live().envelope;
    played.set(id, id === 'sustain' ? 0.2 : 0.5);
    played.block();
    const jump = Math.abs(played.live().envelope - before);
    assert.ok(jump < 0.15, `${id} at ${at}: ${jump}`);
  }
});

// Detuned, so that where the voices are is heard
function detuned(retrig: number) {
  const played = synth();
  played.setAll({ retrig, unisonVoices: 5, detune: 30, lfoDepth: 0, release: 0.05 });
  return played;
}

test('with Retrig every note from silence is the same, and without it none are', () => {
  for (const retrig of [0, 1]) {
    const played = detuned(retrig);
    played.noteOn(48);
    const first = played.play(0.3);

    for (const silence of [0.1, 0.13, 0.17]) {
      played.noteOff(48);
      played.play(silence);
      played.noteOn(48);
      const difference = maxError(played.play(0.3), first);
      assert.ok(retrig ? difference === 0 : difference > 0.1, `${difference} with Retrig ${retrig}`);
    }
  }
});

test('Retrig starts a new note with the voices in step, but not one that is slid to', () => {
  const played = detuned(1);
  const furthest = () => Math.max(...[...played.live().driftsA.slice(0, 5), ...played.live().driftsB.slice(0, 5)].map((drift) => Math.abs(drift - Math.round(drift))));

  played.noteOn(48);
  played.play(0.3);
  assert.ok(furthest() > 0.1);

  played.noteOn(55);
  played.block();
  assert.ok(furthest() > 0.1);

  played.noteOff(55);
  played.noteOff(48);
  played.noteOn(48);
  played.block();
  assert.ok(furthest() < 0.01, `${furthest()}`);
});

test('a restart while the last note still rings does not click, however soon the next', () => {
  const steepest = (samples: number[]) => Math.max(...samples.slice(1).map((sample, index) => Math.abs(sample - samples[index]!)));

  const pure = () => {
    const played = pureTone();
    played.setAll({ retrig: 1, release: 2, sustain: 1 });
    played.noteOn(60);
    return played;
  };
  const held = steepest(pure().play(0.5));

  for (const apart of [0.0027, 0.008, 0.021, 0.1]) {
    const played = pure();
    const out = played.play(0.1);
    for (let restart = 0; restart < 8; restart++) {
      played.noteOff(60);
      played.noteOn(60);
      out.push(...played.play(apart));
    }
    assert.ok(steepest(out) < 2 * held, `${apart}: ${steepest(out)}, against ${held}`);
  }
});

test('nothing the editor shows changes in silence', () => {
  const played = synth();
  played.set('unisonVoices', 8);
  played.set('release', 0.05);
  const unplayed = played.live();
  played.play(0.5);
  assert.deepEqual(played.live(), unplayed);

  played.noteOn(48);
  played.play(0.2);
  played.noteOff(48);
  played.play(0.2);
  const silent = played.live();
  assert.notDeepEqual(silent, unplayed);
  played.play(0.5);
  assert.deepEqual(played.live(), silent);
});

test('a held note that has decayed to nothing changes nothing the editor shows', () => {
  const played = synth();
  played.setAll({ unisonVoices: 8, decay: 0.1, sustain: 0 });
  played.noteOn(48);
  played.play(0.3);
  const silent = played.live();
  assert.equal(silent.stage, EnvelopeStage.Sustain);
  played.play(0.5);
  assert.deepEqual(played.live(), silent);

  played.set('sustain', 0.5);
  played.play(0.1);
  assert.notDeepEqual(played.live().driftsA, silent.driftsA);
});

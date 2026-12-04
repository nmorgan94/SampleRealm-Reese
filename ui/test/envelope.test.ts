import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnvelopeStage } from '../src/backend.ts';
import { curveThrough, middleOf, shapeProgress } from '../src/curves.ts';
import { draggedMiddle, draggedTo, envelopeShape, notePosition, pointOn, type Curves } from '../src/envelope.ts';

const WIDTH = 262;
const HEIGHT = 68;
const ENVELOPE = { attack: 0.3, decay: 0.6, sustain: 0.3, release: 0.4 };
const STRAIGHT = { attack: 0, decay: 0, release: 0 };
const BENT = { attack: 0.4, decay: -0.5, release: 0.8 };
const STAGES = ['attack', 'decay', 'release'] as const;
const shape = envelopeShape(ENVELOPE, STRAIGHT, WIDTH, HEIGHT);

const closeTo = (actual: number | undefined, expected: number) => assert.ok(actual !== undefined && Math.abs(actual - expected) < 1e-9, `${actual} isn't ${expected}`);

test('the graph fits whatever the settings, its corners in order', () => {
  for (const value of [0, 1]) {
    const { start, peak, sustainStart, sustainEnd, end } = envelopeShape({ attack: value, decay: value, sustain: value, release: value }, STRAIGHT, WIDTH, HEIGHT);
    const across = [start, peak, sustainStart, sustainEnd, end].map(({ x }) => x);
    assert.deepEqual(across, [...across].sort((a, b) => a - b));
    assert.deepEqual([across[0], across[4]], [0, WIDTH]);
  }
});

test('a corner dragged to where it is keeps its values', () => {
  closeTo(draggedTo('attack', shape.peak, shape), ENVELOPE.attack);
  closeTo(draggedTo('decay', shape.sustainStart, shape), ENVELOPE.decay);
  closeTo(draggedTo('sustain', shape.sustainStart, shape), ENVELOPE.sustain);
  closeTo(draggedTo('sustain', shape.sustainEnd, shape), ENVELOPE.sustain);
  closeTo(draggedTo('release', shape.sustainEnd, shape), ENVELOPE.release);
});

test('the note rides the line through each stage', () => {
  const at = (stage: EnvelopeStage, envelope: number, releasedFrom = 0) => notePosition(shape, { stage, envelope, releasedFrom });
  const isAt = (point: ReturnType<typeof at>, { x, y }: { x: number; y: number }) => {
    closeTo(point?.x, x);
    closeTo(point?.y, y);
  };

  assert.equal(at(EnvelopeStage.Idle, 0), null);
  isAt(at(EnvelopeStage.Attack, 0), shape.start);
  isAt(at(EnvelopeStage.Attack, 1), shape.peak);
  isAt(at(EnvelopeStage.Decay, 1), shape.peak);
  isAt(at(EnvelopeStage.Decay, ENVELOPE.sustain), shape.sustainStart);
  isAt(at(EnvelopeStage.Sustain, ENVELOPE.sustain), { x: (shape.sustainStart.x + shape.sustainEnd.x) / 2, y: shape.sustainStart.y });
  isAt(at(EnvelopeStage.Release, ENVELOPE.sustain, ENVELOPE.sustain), shape.sustainEnd);
  isAt(at(EnvelopeStage.Release, 0, ENVELOPE.sustain), shape.end);
});

test('the note rides a bent line, as far along it as it is in time', () => {
  const bent = envelopeShape(ENVELOPE, BENT, WIDTH, HEIGHT);
  const { Attack, Decay, Release } = EnvelopeStage;
  const ends = { attack: [Attack, 0, 1], decay: [Decay, 1, ENVELOPE.sustain], release: [Release, ENVELOPE.sustain, 0] } as const;

  for (const stage of STAGES) {
    const [number, from, to] = ends[stage];
    for (const progress of [0.05, 0.3, 0.5, 0.8]) {
      const envelope = from + (to - from) * shapeProgress(progress, BENT[stage]);
      const note = notePosition(bent, { stage: number, envelope, releasedFrom: ENVELOPE.sustain })!;
      const drawn = pointOn(bent.lines[stage], progress);
      assert.ok(Math.hypot(note.x - drawn.x, note.y - drawn.y) < 1e-6, `${stage} at ${progress}`);
      const { from: start, to: end } = bent.lines[stage];
      closeTo(drawn.x, start.x + (end.x - start.x) * progress);
    }
  }
});

test("a dragged line's middle follows the pointer, whichever way the line goes", () => {
  const middleY = (curves: Curves, stage: keyof Curves) => pointOn(envelopeShape({ ...ENVELOPE, sustain: 1 }, curves, WIDTH, HEIGHT).lines[stage], 0.5).y;
  const tall = envelopeShape({ ...ENVELOPE, sustain: 1 }, BENT, WIDTH, HEIGHT);

  for (const [stage, dy] of [['attack', 10], ['attack', -5], ['release', -4], ['release', -20]] as const) {
    const curve = curveThrough(draggedMiddle(middleOf(BENT[stage]), dy, tall.lines[stage]));
    const moved = middleY({ ...BENT, [stage]: curve }, stage) - middleY(BENT, stage);
    assert.ok(Math.abs(moved - dy) < 1e-6, `${stage} moved ${moved}, not ${dy}`);
  }

  // Flat, so there's nothing to follow, but it still bends
  const flat = draggedMiddle(0.5, 10, tall.lines.decay);
  assert.ok(flat > 0.5 && flat < 1);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveThrough, middleOf, progressOf, shapeProgress } from '../src/curves.ts';
import { engine as freshEngine } from './engine.ts';

const { engine } = freshEngine();

// The C++ uses floats
const close = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 1e-5, message ?? `${a}, not ${b}`);
const grid = Array.from({ length: 21 }, (_, i) => i / 20);
const tensions = [-1, -0.5, -0.001, -0.0004, 0, 0.3, 1];

test('the graph bends each line exactly as the engine does', () => {
  for (const progress of grid) {
    for (const tension of tensions) close(shapeProgress(progress, tension), engine.shapeProgress(progress, tension) as number, `progress ${progress}, tension ${tension}`);
  }
});

test('the progress is found again from where it is on the curve', () => {
  for (const progress of grid) {
    for (const tension of tensions) close(progressOf(shapeProgress(progress, tension), tension), progress, `progress ${progress}, tension ${tension}`);
  }
});

test("a dragged line's middle gives back the curve it's drawn with", () => {
  for (const curve of [-1, -0.4, 0, 0.3, 1]) close(curveThrough(middleOf(curve)), curve);
  assert.deepEqual([curveThrough(-0.2), curveThrough(0.5), curveThrough(1.2)], [-1, 0, 1]);
});

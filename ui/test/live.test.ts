import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveState } from '../src/live.ts';

test('only changes are told of, and a late listener hears the last', () => {
  const live = liveState();
  const told: number[] = [];
  live.onLive(({ frequency }) => told.push(frequency));
  for (const frequency of [40, 40, 50, 50, 50]) live.update([frequency, 1]);
  assert.deepEqual(told, [0, 40, 50]);

  live.onLive(({ frequency }) => told.push(frequency));
  assert.deepEqual(told, [0, 40, 50, 50]);
});

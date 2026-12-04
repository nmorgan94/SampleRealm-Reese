// What both backends do with ReeseSynth::Live::values
import { EnvelopeStage, listenerSet, MAX_VOICES, type Live } from './backend.ts';

const STAGES = Object.values(EnvelopeStage);

export const toLive = (values: readonly number[]): Live => {
  const [frequency = 0, level = 0, stage = 0, envelope = 0, releasedFrom = 0, lfoPhase = 0, ...drifts] = values;
  return {
    frequency,
    level,
    stage: STAGES[stage] ?? EnvelopeStage.Idle,
    envelope,
    releasedFrom,
    lfoPhase,
    driftsA: drifts.slice(0, MAX_VOICES),
    driftsB: drifts.slice(MAX_VOICES),
  };
};

// Tells its listeners only of changes. Keeps the last values for a listener that comes later
export function liveState(initial: readonly number[] = []) {
  const listeners = listenerSet<[live: Live]>();
  let values = initial;
  let live = toLive(initial);

  return {
    update: (next: readonly number[]) => {
      if (next.every((value, i) => value === values[i])) return;
      values = next;
      live = toLive(next);
      listeners.notify(live);
    },
    onLive: (listener: (live: Live) => void) => {
      listener(live);
      return listeners.add(listener);
    },
  };
}

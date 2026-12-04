// Source/dsp/Curve.h's maths, checked against the engine in test/curves.test.ts
import { clamp01 } from '@samplerealm/modules/editor/params.ts';

const MINIMUM_TENSION = 0.0005;
const MAXIMUM_RATE = 10;

const isStraight = (progress: number, tension: number) => progress <= 0 || progress >= 1 || Math.abs(tension) < MINIMUM_TENSION;

export const shapeProgress = (progress: number, tension: number) => {
  if (isStraight(progress, tension)) return clamp01(progress);
  const rate = tension * MAXIMUM_RATE;
  return Math.expm1(-rate * progress) / Math.expm1(-rate);
};

// Undoes shapeProgress
export const progressOf = (shaped: number, tension: number) => {
  if (isStraight(shaped, tension)) return clamp01(shaped);
  const rate = tension * MAXIMUM_RATE;
  return -Math.log1p(shaped * Math.expm1(-rate)) / rate;
};

// How far on the middle of a stage is
export const middleOf = (tension: number) => shapeProgress(0.5, tension);

// Undoes middleOf. Beyond what a curve can reach it's the most it can bend
export const curveThrough = (middle: number) => {
  const between = clamp01(middle);
  return Math.min(1, Math.max(-1, (2 * Math.log(between / (1 - between))) / MAXIMUM_RATE));
};

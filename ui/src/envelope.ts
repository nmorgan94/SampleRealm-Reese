// The envelope graph's shape. Each stage's width is its knob's position, so short ones can still be seen
import { EnvelopeStage, type Live } from './backend.ts';
import { progressOf, shapeProgress } from './curves.ts';

export interface Point {
  x: number;
  y: number;
}

// As proportions of each knob's travel, but for the sustain
interface Envelope {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

// From -1 to 1, 0 for a straight line
export interface Curves {
  attack: number;
  decay: number;
  release: number;
}

export interface Line {
  from: Point;
  to: Point;
  curve: number;
}

// Each stage has this part of the width at most, and keeps this much of that at its shortest
const PART = 0.3;
const SHORTEST = { attack: 0.2, decay: 0.3, release: 0.3 };
const LONGEST = { attack: 0.8, decay: 1, release: 1 };

const span = (stage: keyof typeof SHORTEST, proportion: number) => SHORTEST[stage] + (LONGEST[stage] - SHORTEST[stage]) * proportion;
const proportionOf = (stage: keyof typeof SHORTEST, width: number) => (width - SHORTEST[stage]) / (LONGEST[stage] - SHORTEST[stage]);

export function envelopeShape({ attack, decay, sustain, release }: Envelope, curves: Curves, width: number, height: number) {
  const part = PART * width;
  const start: Point = { x: 0, y: height };
  const peak: Point = { x: part * span('attack', attack), y: 0 };
  const sustainStart: Point = { x: peak.x + part * span('decay', decay), y: height * (1 - sustain) };
  const sustainEnd: Point = { x: width - part * span('release', release), y: sustainStart.y };
  const end: Point = { x: width, y: height };

  return {
    start,
    peak,
    sustainStart,
    sustainEnd,
    end,
    lines: {
      attack: { from: start, to: peak, curve: curves.attack },
      decay: { from: peak, to: sustainStart, curve: curves.decay },
      release: { from: sustainEnd, to: end, curve: curves.release },
    },
  };
}

type EnvelopeShape = ReturnType<typeof envelopeShape>;

// What a corner dragged here sets this to, as a proportion that may be past an end
export function draggedTo(setting: keyof Envelope, { x, y }: Point, { peak, end }: EnvelopeShape): number {
  const part = PART * end.x;
  switch (setting) {
    case 'attack':
      return proportionOf('attack', x / part);
    case 'decay':
      return proportionOf('decay', (x - peak.x) / part);
    case 'sustain':
      return 1 - y / end.y;
    case 'release':
      return proportionOf('release', (end.x - x) / part);
  }
}

export const pointOn = ({ from, to, curve }: Line, progress: number): Point => ({
  x: from.x + (to.x - from.x) * progress,
  y: from.y + (to.y - from.y) * shapeProgress(progress, curve),
});

const STEPS = 48;

export const pointsAlong = (line: Line) => Array.from({ length: STEPS + 1 }, (_, i) => pointOn(line, i / STEPS));

// A line this flat is dragged as if it were this tall
const LEAST_DRAG_HEIGHT = 60;

// How far on the line's middle is, once moved with the pointer, dy pixels down
export const draggedMiddle = (middle: number, dy: number, { from, to }: Line) => {
  const height = to.y - from.y;
  return middle + dy / (Math.sign(height || 1) * Math.max(LEAST_DRAG_HEIGHT, Math.abs(height)));
};

// Where the playing note is on the line: null in silence
export function notePosition(
  { sustainStart, sustainEnd, end, lines }: EnvelopeShape,
  { stage, envelope, releasedFrom }: Pick<Live, 'stage' | 'envelope' | 'releasedFrom'>
): Point | null {
  const y = end.y * (1 - envelope);
  const onLine = (line: Line, done: number) => pointOn(line, progressOf(done, line.curve));

  switch (stage) {
    case EnvelopeStage.Idle:
      return null;
    case EnvelopeStage.Attack:
      return onLine(lines.attack, envelope);
    case EnvelopeStage.Decay:
      return sustainStart.y > 0 ? onLine(lines.decay, y / sustainStart.y) : sustainStart;
    case EnvelopeStage.Sustain:
      return { x: (sustainStart.x + sustainEnd.x) / 2, y: sustainStart.y };
    case EnvelopeStage.Release:
      return { x: releasedFrom > 0 ? onLine(lines.release, 1 - envelope / releasedFrom).x : end.x, y };
  }
}

import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useParam } from '@samplerealm/modules/editor/hooks.ts';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { fromProportion, snap, toProportion } from '@samplerealm/modules/editor/params.ts';
import type { ReeseBackend } from './backend.ts';
import { curveThrough, middleOf } from './curves.ts';
import { draggedMiddle, draggedTo, envelopeShape, notePosition, pointOn, pointsAlong, type Line, type Point } from './envelope.ts';
import { useLiveDrawing } from './LiveLayer.tsx';

const pathThrough = (points: readonly Point[]) => `M ${points.map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L ')}`;

const CORNERS = [
  { corner: 'peak', stages: ['attack'] },
  { corner: 'sustainStart', stages: ['decay', 'sustain'] },
  { corner: 'sustainEnd', stages: ['release', 'sustain'] },
] as const;

const LINES = ['attack', 'decay', 'release'] as const;

const CORNER_RADIUS = 5;
const BEND_RADIUS = 3;
// As wide as the line is to the pointer
const GRAB_WIDTH = 16;
// With Cmd or Ctrl held, as the knobs
const FINE_DRAG = 0.1;
// Unlike the corners, as it can't be dragged
const NOTE_RADIUS = 3;
const NOTE_GLOW = 7;

interface BendProps {
  backend: ReeseBackend;
  line: Line;
  curve: ReturnType<typeof useParam>;
  // The demo scales the editor down to fit
  scale: () => number;
}

// Drag the line up or down to bend it
function Bend({ backend, line, curve: { param, value, set, commit }, scale }: BendProps) {
  const drag = useRef<{ pointer: number; y: number; middle: number } | null>(null);
  const middle = pointOn(line, 0.5);

  const release = (e: ReactPointerEvent) => {
    if (drag.current?.pointer !== e.pointerId) return;
    backend.endGesture(param.id);
    drag.current = null;
  };

  return (
    <g className="group">
      <path
        className="cursor-ns-resize touch-none"
        d={pathThrough(pointsAlong(line))}
        fill="none"
        stroke="transparent"
        strokeWidth={GRAB_WIDTH}
        pointerEvents="stroke"
        onPointerDown={(e) => {
          if (e.button !== 0 || drag.current) return;
          if (e.altKey) return commit(param.defaultValue);
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { pointer: e.pointerId, y: e.clientY, middle: middleOf(value) };
          backend.beginGesture(param.id);
        }}
        onPointerMove={(e) => {
          if (drag.current?.pointer !== e.pointerId) return;
          const dy = ((e.clientY - drag.current.y) / scale()) * (e.metaKey || e.ctrlKey ? FINE_DRAG : 1);
          drag.current = { ...drag.current, y: e.clientY, middle: draggedMiddle(drag.current.middle, dy, line) };
          const next = snap(param, curveThrough(drag.current.middle));
          if (next !== value) set(next);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onDoubleClick={() => commit(param.defaultValue)}
      />
      <circle className="pointer-events-none fill-background stroke-accent group-hover:fill-white group-hover:stroke-white" cx={middle.x} cy={middle.y} r={BEND_RADIUS} strokeWidth={1.4} />
    </g>
  );
}

// Its corners can be dragged and its lines bent. The playing note rides the line
export function EnvelopeGraph({ backend, bounds }: { backend: ReeseBackend; bounds: Rect }) {
  const { width, height } = bounds;
  const params = {
    attack: useParam(backend, 'attack'),
    decay: useParam(backend, 'decay'),
    sustain: useParam(backend, 'sustain'),
    release: useParam(backend, 'release'),
  };
  const curves = {
    attack: useParam(backend, 'attackCurve'),
    decay: useParam(backend, 'decayCurve'),
    release: useParam(backend, 'releaseCurve'),
  };
  const display = useRef<HTMLDivElement>(null);
  // Grabbed this far from its centre
  const dragged = useRef<((typeof CORNERS)[number] & { pointer: number; off: Point }) | null>(null);

  const positionOf = ({ param, value }: (typeof params)['attack']) => toProportion(param, value);
  const shape = envelopeShape(
    { attack: positionOf(params.attack), decay: positionOf(params.decay), sustain: positionOf(params.sustain), release: positionOf(params.release) },
    { attack: curves.attack.value, decay: curves.decay.value, release: curves.release.value },
    width,
    height
  );
  const outline = pathThrough(LINES.flatMap((stage) => pointsAlong(shape.lines[stage])));

  useLiveDrawing(display, (live) => {
    const note = notePosition(shape, live);
    if (!note) return null;
    const { x, y } = note;
    const reach = NOTE_GLOW + 1;
    return {
      key: `${x.toFixed(1)} ${y.toFixed(1)}`,
      area: { left: x - reach, top: y - reach, width: 2 * reach, height: 2 * reach },
      draw: (context) => {
        context.fillStyle = '#fff';
        for (const [radius, alpha] of [[NOTE_GLOW, 0.2], [NOTE_GLOW - 2, 0.35], [NOTE_RADIUS, 1]] as const) {
          context.globalAlpha = alpha;
          context.beginPath();
          context.arc(x, y, radius, 0, 2 * Math.PI);
          context.fill();
        }
      },
    };
  });

  const scale = () => display.current!.getBoundingClientRect().width / width;

  const positionIn = (e: ReactPointerEvent): Point => {
    const box = display.current!.getBoundingClientRect();
    return { x: (e.clientX - box.left) / scale(), y: (e.clientY - box.top) / scale() };
  };

  const drag = (e: ReactPointerEvent) => {
    if (dragged.current?.pointer !== e.pointerId) return;
    const { stages, off } = dragged.current;
    const at = positionIn(e);
    const to = { x: at.x - off.x, y: at.y - off.y };

    for (const stage of stages) {
      const { param, value, set } = params[stage];
      const next = fromProportion(param, draggedTo(stage, to, shape));
      if (next !== value) set(next);
    }
  };

  const release = (e: ReactPointerEvent) => {
    if (dragged.current?.pointer !== e.pointerId) return;
    dragged.current.stages.forEach((stage) => backend.endGesture(stage));
    dragged.current = null;
  };

  return (
    <div ref={display} className="absolute" style={bounds} role="img" aria-label="Envelope">
      <svg className="absolute inset-0 overflow-visible" width={width} height={height} aria-hidden>
        <path d={`M 0 ${height} H ${width}`} stroke="var(--color-line)" />
        <path d={outline} fill="var(--color-accent)" fillOpacity={0.1} stroke="var(--color-accent)" strokeWidth={1.6} strokeLinejoin="round" />
        {LINES.map((stage) => (
          <Bend key={stage} backend={backend} line={shape.lines[stage]} curve={curves[stage]} scale={scale} />
        ))}
        {CORNERS.map((each) => (
          <circle
            key={each.corner}
            className="cursor-grab touch-none fill-accent hover:fill-white"
            cx={shape[each.corner].x}
            cy={shape[each.corner].y}
            r={CORNER_RADIUS}
            onPointerDown={(e) => {
              if (e.button !== 0 || dragged.current) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const at = positionIn(e);
              dragged.current = { ...each, pointer: e.pointerId, off: { x: at.x - shape[each.corner].x, y: at.y - shape[each.corner].y } };
              each.stages.forEach((stage) => backend.beginGesture(stage));
            }}
            onPointerMove={drag}
            onPointerUp={release}
            onPointerCancel={release}
            onDoubleClick={() => each.stages.forEach((stage) => params[stage].commit(params[stage].param.defaultValue))}
          />
        ))}
      </svg>
    </div>
  );
}

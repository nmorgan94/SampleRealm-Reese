import { useId } from 'react';
import { useParam } from '@samplerealm/modules/editor/hooks.ts';
import { arcPath, LabeledSlider, pointAt, ROTARY_END, ROTARY_START, rotaryAngle, type RotaryProps } from '@samplerealm/modules/editor/LabeledSlider.tsx';
import { formatValue } from '@samplerealm/modules/editor/params.ts';
import type { EditorBackend } from './backend.ts';

// Detune is both oscillators', so its ring goes from one's colour to the other's
function RingRotary({ width, height, proportion, param }: RotaryProps) {
  const id = useId();
  const size = Math.min(width, height);
  const isDetune = param.id === 'detune';
  const centre = size / 2;
  const radius = centre - 2;
  const angle = rotaryAngle(proportion);
  const [x1, y1] = pointAt(centre, centre, radius - (isDetune ? 20 : 13), angle);
  const [x2, y2] = pointAt(centre, centre, radius - 5, angle);

  return (
    <svg className="overflow-visible" width={size} height={size} aria-hidden>
      {isDetune && (
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={size}>
          <stop stopColor="var(--color-cyan)" />
          <stop offset="1" stopColor="var(--color-magenta)" />
        </linearGradient>
      )}
      <circle cx={centre} cy={centre} r={radius - 4} fill="var(--color-knob)" />
      <path d={arcPath(centre, centre, radius, ROTARY_START, ROTARY_END)} fill="none" stroke="var(--color-line)" strokeWidth={1.5} />
      {proportion > 0 && (
        <path d={arcPath(centre, centre, radius, ROTARY_START, angle)} fill="none" stroke={isDetune ? `url(#${id})` : 'currentColor'} strokeWidth={isDetune ? 3 : 2} strokeLinecap="round" />
      )}
      <path d={`M ${x1} ${y1} L ${x2} ${y2}`} stroke="#fff" strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}

// 11 pixels
const NAME_HEIGHT = 13.8;
const NAME = 'whitespace-nowrap text-dim group-hover:text-fg';

interface KnobProps {
  backend: EditorBackend;
  id: string;
  name: string;
  // Its centre
  x: number;
  y: number;
  size: number;
  labelHeight?: number;
  colour?: string;
}

export function Knob({ backend, id, name, x, y, size, labelHeight = 22, colour = 'var(--color-accent)' }: KnobProps) {
  const width = Math.max(size, 74);

  return (
    <div className="group absolute" style={{ left: x - width / 2, top: y - size / 2, color: colour }}>
      <LabeledSlider
        backend={backend}
        id={id}
        label={name}
        width={width}
        height={size + labelHeight}
        labelHeight={labelHeight}
        nameHeight={NAME_HEIGHT}
        labelClassName={NAME}
        pixelsForFullDrag={180}
        rotary={RingRotary}
        valueOnHover
      />
    </div>
  );
}

// By the choice's index: square, saw and triangle
const WAVE_ICONS = ['M 2 12 V 3 H 11 V 12 H 20', 'M 2 12 L 11 3 V 12 L 20 3', 'M 2 12 L 6.5 3 L 15.5 12 L 20 3'];

const SWITCH = 'flex cursor-pointer items-center justify-center leading-none';

// Under the oscillator's name, centred on x
export function WavePicker({ backend, id, name, x, y, colour }: { backend: EditorBackend; id: string; name: string; x: number; y: number; colour: string }) {
  const { value, commit, param } = useParam(backend, id);

  return (
    <div className="absolute flex w-16 -translate-x-1/2 flex-col items-center gap-1" style={{ left: x, top: y }} role="group" aria-label={param.name}>
      <div className="mb-1 text-[11px] leading-none" style={{ color: colour }}>
        {name}
      </div>
      {WAVE_ICONS.map((icon, wave) => (
        <button
          key={wave}
          type="button"
          className={`${SWITCH} h-6 w-9 ${wave === value ? '' : 'text-dim hover:text-fg'}`}
          style={wave === value ? { color: colour } : undefined}
          aria-label={formatValue(param, wave)}
          aria-pressed={wave === value}
          onClick={() => commit(wave)}
        >
          <svg width={22} height={15} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={icon} />
          </svg>
        </button>
      ))}
    </div>
  );
}

// Every choice, the one picked lit. Centred on x
export function Choice({ backend, id, order, x, y }: { backend: EditorBackend; id: string; order: readonly number[]; x: number; y: number }) {
  const { value, commit, param } = useParam(backend, id);

  return (
    <div className="absolute flex h-5.5 -translate-x-1/2" style={{ left: x, top: y }} role="group" aria-label={param.name}>
      {order.map((choice) => (
        <button
          key={choice}
          type="button"
          className={`${SWITCH} px-1.5 text-[11px] ${choice === value ? 'text-white' : 'text-dim hover:text-fg'}`}
          aria-pressed={choice === value}
          onClick={() => commit(choice)}
        >
          {formatValue(param, choice)}
        </button>
      ))}
    </div>
  );
}

// For an Off / On parameter, centred on x
export function Toggle({ backend, id, text, x, y }: { backend: EditorBackend; id: string; text: string; x: number; y: number }) {
  const { value, commit, param } = useParam(backend, id);
  const on = value >= 0.5;

  return (
    <button
      type="button"
      className={`${SWITCH} absolute h-5.5 w-12 -translate-x-1/2 text-[11px] ${on ? 'text-white' : 'text-dim hover:text-fg'}`}
      style={{ left: x, top: y }}
      aria-label={param.name}
      aria-pressed={on}
      onClick={() => commit(on ? 0 : 1)}
    >
      {text}
    </button>
  );
}

// The editor, in the plugin's WebView and in the demo
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { EditorRootContext } from '@samplerealm/modules/editor/editorRoot.ts';
import { HeaderBar, type HeaderLayout } from '@samplerealm/modules/editor/HeaderBar.tsx';
import { useParam } from '@samplerealm/modules/editor/hooks.ts';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { BAR_WIDTH, LevelMeter } from '@samplerealm/modules/editor/LevelMeter.tsx';
import { useManual } from '@samplerealm/modules/editor/ManualOverlay.tsx';
import { usePrompt } from '@samplerealm/modules/editor/PromptOverlay.tsx';
import manualText from '../../Assets/Manual.md?raw';
import type { ReeseBackend } from './backend.ts';
import { Choice, Knob, Toggle, WavePicker } from './controls.tsx';
import { EnvelopeGraph } from './EnvelopeGraph.tsx';
import { EDITOR_HEIGHT, EDITOR_WIDTH } from './layout.ts';
import { createLiveLayer, LiveLayerCanvas, LiveLayerContext, useLiveDrawing, type Drawing } from './LiveLayer.tsx';
import { RopePicture } from './rope/RopePicture.tsx';

const OUTPUT_WIDTH = 74;

const HEADER_LAYOUT: HeaderLayout = {
  height: 56,
  edge: 22,
  titleWidth: 190,
  titleHeight: 22,
  gap: 44,
  controlsHeight: 26,
  // The Output knob and the meter
  meterWidth: 148,
  meterInset: 7,
};

// Between the menu and the Output knob
const TEMPO: Rect = { left: 678, top: 0, width: 100, height: HEADER_LAYOUT.height };

const MIDDLE = EDITOR_WIDTH / 2;
// The oscillators' sides
const SIDE = 50;

const TONE_Y = 478;
const SWITCHES_Y = 428;
const ENVELOPE_LEFT = 584;
const ENVELOPE_STEP = 78;

function Title({ bounds }: { bounds: Rect }) {
  return (
    <h1 className="absolute flex items-center gap-2 text-[11px] font-normal whitespace-nowrap text-dim" style={bounds}>
      SampleRealm <span className="text-[17px] font-bold text-title">REESE</span>
    </h1>
  );
}

function Tempo({ backend }: { backend: ReeseBackend }) {
  const [bpm, setBpm] = useState(0);
  useEffect(() => backend.onBpm(setBpm), [backend]);

  return (
    <div className="absolute flex items-center justify-center text-[11px] whitespace-nowrap text-dim" style={TEMPO}>
      {bpm > 0 ? bpm.toFixed(1) : '--'} BPM
    </div>
  );
}

function Meter({ backend, bounds }: { backend: ReeseBackend; bounds: Rect }) {
  const { width, height } = bounds;
  const place = useRef<HTMLDivElement>(null);
  const paints = useRef(0);
  const drawing = useRef<Drawing | null>(null);
  const refresh = useLiveDrawing(place, () => drawing.current);

  return (
    <div ref={place} className="absolute" style={bounds}>
      <LevelMeter
        backend={backend}
        x={0}
        y={0}
        width={width}
        height={height}
        channels={1}
        onPaint={(draw) => {
          drawing.current = { key: String(++paints.current), area: { left: 0, top: 0, width, height }, draw };
          refresh();
        }}
      />
    </div>
  );
}

function OutputSection({ backend, bounds }: { backend: ReeseBackend; bounds: Rect }) {
  const meter = { ...bounds, left: bounds.left + bounds.width - BAR_WIDTH, width: BAR_WIDTH };

  return (
    <>
      <Knob backend={backend} id="output" name="Output" x={meter.left - OUTPUT_WIDTH / 2} y={bounds.top + 15} size={30} labelHeight={14} />
      <Meter backend={backend} bounds={meter} />
    </>
  );
}

function Lfo({ backend }: { backend: ReeseBackend }) {
  const isSynced = useParam(backend, 'lfoSync').value >= 0.5;
  const rate = isSynced ? { id: 'lfoSyncRate', name: 'LFO Sync' } : { id: 'lfoRate', name: 'LFO Rate' };

  return (
    <>
      <Toggle backend={backend} id="lfoSync" text="Sync" x={224} y={SWITCHES_Y} />
      <Knob key={rate.id} backend={backend} {...rate} x={224} y={TONE_Y} size={50} />
      <Knob backend={backend} id="lfoDepth" name="LFO Depth" x={300} y={TONE_Y} size={50} />
    </>
  );
}

export const ReeseEditor = memo(function ReeseEditor({ backend }: { backend: ReeseBackend }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const { prompt, overlay } = usePrompt();
  const manual = useManual(manualText);
  const liveLayer = useMemo(() => createLiveLayer(backend), [backend]);

  return (
    <EditorRootContext.Provider value={root}>
      <div
        ref={setRoot}
        className="relative overflow-hidden bg-background font-bold text-fg select-none"
        style={{ width: EDITOR_WIDTH, height: EDITOR_HEIGHT }}
        onContextMenu={(e) => e.target instanceof HTMLInputElement || e.preventDefault()}
      >
        <RopePicture backend={backend} />

        <LiveLayerContext.Provider value={liveLayer}>
          {/* One layer over the picture, not one for each control */}
          <div className="absolute inset-0 isolate">
            <HeaderBar
              title={(bounds) => <Title bounds={bounds} />}
              width={EDITOR_WIDTH}
              layout={HEADER_LAYOUT}
              backend={backend}
              prompt={prompt}
              showManual={manual.showManual}
              meter={(bounds) => <OutputSection backend={backend} bounds={bounds} />}
            />

            <Tempo backend={backend} />

            <WavePicker backend={backend} id="oscAWave" name="Osc A" x={SIDE} y={104} colour="var(--color-cyan)" />
            <Knob backend={backend} id="sub" name="Sub" x={SIDE} y={256} size={46} colour="var(--color-cyan)" />
            <WavePicker backend={backend} id="oscBWave" name="Osc B" x={EDITOR_WIDTH - SIDE} y={104} colour="var(--color-magenta)" />
            <Knob backend={backend} id="drive" name="Drive" x={EDITOR_WIDTH - SIDE} y={256} size={46} colour="var(--color-magenta)" />

            <Toggle backend={backend} id="retrig" text="Retrig" x={MIDDLE - 92} y={354} />
            <Knob backend={backend} id="unisonVoices" name="Unison" x={MIDDLE - 92} y={404} size={46} />
            <Knob backend={backend} id="detune" name="Detune" x={MIDDLE} y={398} size={74} />
            <Choice backend={backend} id="glideMode" order={[1, 0]} x={MIDDLE + 92} y={354} />
            <Knob backend={backend} id="glideTime" name="Glide" x={MIDDLE + 92} y={404} size={46} />

            <Choice backend={backend} id="filter24db" order={[0, 1]} x={60} y={SWITCHES_Y} />
            <Knob backend={backend} id="cutoff" name="Cutoff" x={60} y={TONE_Y} size={50} />
            <Knob backend={backend} id="resonance" name="Resonance" x={136} y={TONE_Y} size={50} />
            <Lfo backend={backend} />

            <EnvelopeGraph backend={backend} bounds={{ left: ENVELOPE_LEFT, top: 376, width: 262, height: 68 }} />
            <Knob backend={backend} id="attack" name="Attack" x={ENVELOPE_LEFT} y={486} size={42} />
            <Knob backend={backend} id="decay" name="Decay" x={ENVELOPE_LEFT + ENVELOPE_STEP} y={486} size={42} />
            <Knob backend={backend} id="sustain" name="Sustain" x={ENVELOPE_LEFT + 2 * ENVELOPE_STEP} y={486} size={42} />
            <Knob backend={backend} id="release" name="Release" x={ENVELOPE_LEFT + 3 * ENVELOPE_STEP} y={486} size={42} />
          </div>

          <LiveLayerCanvas layer={liveLayer} />
        </LiveLayerContext.Provider>
        {overlay}
        {manual.overlay}
      </div>
    </EditorRootContext.Provider>
  );
});

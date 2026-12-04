// A strand for each voice, cyan for A and magenta for B: in step they lie together, and as they drift they unwind
import { memo, useMemo } from 'react';
import { useParam, usePixelRatio } from '@samplerealm/modules/editor/hooks.ts';
import { ShaderCanvas, type OnChange, type Uniforms } from '@samplerealm/modules/editor/ShaderCanvas.tsx';
import type { Live, ReeseBackend } from '../backend.ts';
import { EDITOR_WIDTH } from '../layout.ts';
import { ropeUniforms, SETTING_IDS, stillUniforms, type Settings } from './scene.ts';
import { ROPE_FRAGMENT, ROPE_HEIGHT, ROPE_MESH } from './shaders.ts';

// It's soft enough to be drawn a little coarser than a Retina screen, with about half the pixels
const MAX_PIXEL_RATIO = 1.5;

const settingsOf = (valueOf: (id: (typeof SETTING_IDS)[number]) => number): Settings => ({
  oscAWave: valueOf('oscAWave'),
  oscBWave: valueOf('oscBWave'),
  unisonVoices: valueOf('unisonVoices'),
  detune: valueOf('detune'),
  sub: valueOf('sub'),
  drive: valueOf('drive'),
  cutoff: valueOf('cutoff'),
  resonance: valueOf('resonance'),
  filter24db: valueOf('filter24db'),
  lfoDepth: valueOf('lfoDepth'),
});

function createRope(backend: ReeseBackend) {
  let live: Live | undefined;
  let drawn = '';

  const uniforms = (): Uniforms | null => {
    if (!live) return null;
    const next = ropeUniforms(settingsOf(backend.getValue), live);
    const key = JSON.stringify(next);
    if (key === drawn) return null;
    drawn = key;
    return next;
  };

  const onChange: OnChange = (listener) => {
    const stops = SETTING_IDS.map((id) => backend.subscribe(id, listener));
    stops.push(
      backend.onLive((next) => {
        live = next;
        listener();
      })
    );
    return () => stops.forEach((stop) => stop());
  };

  return { uniforms, onChange };
}

export const RopePicture = memo(function RopePicture({ backend }: { backend: ReeseBackend }) {
  const rope = useMemo(() => createRope(backend), [backend]);
  const settings = settingsOf((id) => useParam(backend, id).value);
  const shrink = Math.min(1, MAX_PIXEL_RATIO / usePixelRatio());

  return (
    <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `scale(${1 / shrink})` }}>
      <ShaderCanvas
        className="block"
        width={EDITOR_WIDTH * shrink}
        height={ROPE_HEIGHT * shrink}
        mesh={ROPE_MESH}
        fragment={ROPE_FRAGMENT}
        uniforms={rope.uniforms}
        onChange={rope.onChange}
        restingUniforms={stillUniforms(settings)}
      />
    </div>
  );
});

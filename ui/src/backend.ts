import type { PluginBackend } from '@samplerealm/modules/backend.ts';

export * from '@samplerealm/modules/backend.ts';

// As CurvedADSR::Stage
export const EnvelopeStage = { Idle: 0, Attack: 1, Decay: 2, Sustain: 3, Release: 4 } as const;
export type EnvelopeStage = (typeof EnvelopeStage)[keyof typeof EnvelopeStage];

// As ReeseVoice::maxUnisonVoices
export const MAX_VOICES = 8;

// ReeseSynth::Live
export interface Live {
  // In Hz, after the glide and bend. 0 before the first note
  frequency: number;
  // The envelope with the note's velocity
  level: number;
  stage: EnvelopeStage;
  envelope: number;
  // The envelope when the last release began
  releasedFrom: number;
  lfoPhase: number;
  // How far each voice is ahead of the note's own phase, in cycles from 0 to 1
  driftsA: readonly number[];
  driftsB: readonly number[];
}

export interface ReeseBackend extends PluginBackend {
  // The tempo the LFO syncs to, 0 until known. Called with the one there is, then when it changes
  onBpm(listener: (bpm: number) => void): () => void;
  // Called with the values there are, then when they change
  onLive(listener: (live: Live) => void): () => void;
}

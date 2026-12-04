#pragma once

#include <array>
#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_dsp/juce_dsp.h>
#include "CurvedADSR.h"
#include "Glide.h"

//==============================================================================
class ReeseVoice
{
public:
    struct Params
    {
        float detune {}, sub {}, cutoff {}, resonance {}, drive {}, lfoRate {}, lfoDepth {};
        bool lfoSync {}, filter24db {};
        int lfoSyncRate {};
        float glideTime {};
        GlideMode glideMode {};
        int unisonVoices {}, oscAWave {}, oscBWave {};
        bool retrig {};
        CurvedADSR::Parameters envelope;
    };

    static constexpr size_t maxUnisonVoices = 8;

    ReeseVoice();

    void setParameters (const Params& newParams);
    void setBpm (double newBpm) { bpm = newBpm; }

    void prepare (double sampleRate);

    /** Starts the envelope from where it is, at this pitch, and with Retrig the oscillators from their beginning. */
    void noteOn (int midiNoteNumber, float velocity);
    /** Glides to this pitch, keeping the envelope and level. */
    void legatoTo (int midiNoteNumber);
    void noteOff();
    /** 0..16383 */
    void setPitchWheel (int value);

    void renderNextBlock (juce::AudioBuffer<float>& outputBuffer, int startSample, int numSamples);

    // For the editor's picture

    /** With the glide and the pitch wheel. */
    float getFrequency() const { return soundingFrequencyHz; }
    /** The envelope with the note's velocity: 0 in silence. */
    float getLevel() const { return ampEnvelope.getLevel() * level; }
    CurvedADSR::Stage getEnvelopeStage() const { return ampEnvelope.getStage(); }
    /** The envelope, without the velocity. */
    float getEnvelopeValue() const { return ampEnvelope.getLevel(); }
    /** The envelope when the last release began. */
    float getReleasedFrom() const { return ampEnvelope.getReleasedFrom(); }
    float getLfoPhase() const { return lfoPhase; }
    int getUnisonVoices() const { return params.unisonVoices; }
    /** How far each voice has drifted from the note's own phase, in cycles from 0 to 1. */
    float getDriftA (size_t unisonVoice) const { return driftOf (unisonPhasesA[unisonVoice]); }
    float getDriftB (size_t unisonVoice) const { return driftOf (unisonPhasesB[unisonVoice]); }

private:
    float renderSample();
    float getLFORate() const;
    void restartOscillators();
    float withoutClick (float oscillators);
    // The sub runs at exactly half the note
    float driftOf (float phase) const { const auto drift = phase - 2.0f * subPhase; return drift - std::floor (drift); }

    Params params;
    double bpm {};

    CurvedADSR ampEnvelope;
    // Channel 1 is the second stage of the 24 dB slope
    juce::dsp::StateVariableTPTFilter<float> filter;
    double currentSampleRate { 44100.0 };
    float level { 0.0f };
    GlideProcessor glide;
    float pitchBendSemitones { 0.0f };
    float subPhase { 0.0f };
    float lfoPhase { 0.0f };

    std::array<float, maxUnisonVoices> unisonPhasesA {};
    std::array<float, maxUnisonVoices> unisonPhasesB {};

    // Each voice's frequency over its oscillator's, and B's over A's
    std::array<float, maxUnisonVoices> unisonRatios {};
    float ratioB { 1.0f };

    // A restart's jump, which fades out while the last note is still heard
    bool hasJumped { false };
    float lastOscillators { 0.0f };
    float jump { 0.0f };
    float jumpGain { 0.0f };

    float soundingFrequencyHz { 0.0f };
};

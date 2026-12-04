#include "ReeseVoice.h"

//==============================================================================
namespace
{
constexpr auto twoPi = juce::MathConstants<float>::twoPi;

// Smooths a step up at phase 0
float polyBlep (float t, float increment)
{
    if (t < increment)
    {
        t /= increment;
        return t + t - t * t - 1.0f;
    }

    if (t > 1.0f - increment)
    {
        t = (t - 1.0f) / increment;
        return t * t + t + t + 1.0f;
    }

    return 0.0f;
}

// Waveform generation functions
float makeBipolarSaw (float phase, float increment)
{
    return (2.0f * phase) - 1.0f - polyBlep (phase, increment);
}

float makeBipolarSquare (float phase, float increment)
{
    const auto firstHalf = phase < 0.5f;
    const auto halfCycleLater = firstHalf ? phase + 0.5f : phase - 0.5f;

    return (firstHalf ? -1.0f : 1.0f) - polyBlep (phase, increment) + polyBlep (halfCycleLater, increment);
}

float makeBipolarTriangle (float phase)
{
    return (phase < 0.5f) ? (4.0f * phase - 1.0f) : (3.0f - 4.0f * phase);
}

float generateWaveform (float phase, float increment, int waveType)
{
    switch (waveType)
    {
        case 0: return makeBipolarSquare (phase, increment);
        case 1: return makeBipolarSaw (phase, increment);
        case 2: return makeBipolarTriangle (phase);
        default: return makeBipolarSaw (phase, increment);
    }
}

// Two octaves down
constexpr auto transpose = -2.0f * semitonesPerOctave;

constexpr auto jumpFadeSeconds = 0.01f;
}

//==============================================================================
ReeseVoice::ReeseVoice()
{
    prepare (currentSampleRate);
    setPitchWheel (0x2000);
}

void ReeseVoice::setParameters (const Params& newParams)
{
    params = newParams;
    filter.setResonance (params.resonance);
    ampEnvelope.setParameters (params.envelope);

    ratioB = std::pow (2.0f, (params.detune * 0.5f) / 1200.0f);

    const auto unisonVoices = static_cast<size_t> (params.unisonVoices);

    for (size_t i = 0; i < unisonVoices; ++i)
    {
        // From -1 to 1
        const float voiceDetune = (unisonVoices > 1)
            ? ((float) i / (float) (unisonVoices - 1) - 0.5f) * 2.0f
            : 0.0f;

        unisonRatios[i] = std::pow (2.0f, voiceDetune * params.detune / 1200.0f);
    }
}

void ReeseVoice::noteOn (int midiNoteNumber, float velocity)
{
    level = velocity;
    glide.startNote ((float) midiNoteNumber, false, params.glideTime, params.glideMode);

    if (params.retrig)
        restartOscillators();

    ampEnvelope.noteOn();
}

void ReeseVoice::restartOscillators()
{
    unisonPhasesA.fill (0.0f);
    unisonPhasesB.fill (0.0f);
    subPhase = 0.0f;
    hasJumped = ampEnvelope.isActive();
    jumpGain = 0.0f;

    // It still holds the end of the last note
    if (! ampEnvelope.isActive())
        filter.reset();
}

float ReeseVoice::withoutClick (float oscillators)
{
    if (hasJumped)
    {
        jump = lastOscillators - oscillators;
        jumpGain = 1.0f;
        hasJumped = false;
    }

    lastOscillators = oscillators + jump * jumpGain;
    jumpGain = std::max (0.0f, jumpGain - 1.0f / (jumpFadeSeconds * (float) currentSampleRate));
    return lastOscillators;
}

void ReeseVoice::legatoTo (int midiNoteNumber)
{
    glide.startNote ((float) midiNoteNumber, true, params.glideTime, params.glideMode);
}

void ReeseVoice::noteOff()
{
    ampEnvelope.noteOff();
}

void ReeseVoice::setPitchWheel (int value)
{
    pitchBendSemitones = juce::jmap ((float) value, 0.0f, 16383.0f, -2.0f, 2.0f);
}

void ReeseVoice::prepare (double sampleRate)
{
    currentSampleRate = sampleRate;
    ampEnvelope.setSampleRate (sampleRate);
    glide.prepare (sampleRate);

    filter.prepare ({ sampleRate, 1, 2 });
}

float ReeseVoice::getLFORate() const
{
    if (! params.lfoSync)
        return params.lfoRate;

    // Beats per cycle for each timing option
    // T = Triplet (2/3 of normal), D = Dotted (1.5x normal)
    const float beatsPerCycle[] = {
        0.25f,                  // 1/16
        0.25f * 2.0f / 3.0f,    // 1/16T
        0.25f * 1.5f,           // 1/16D
        0.5f,                   // 1/8
        0.5f * 2.0f / 3.0f,     // 1/8T
        0.5f * 1.5f,            // 1/8D
        1.0f,                   // 1/4
        1.0f * 2.0f / 3.0f,     // 1/4T
        1.0f * 1.5f,            // 1/4D
        2.0f,                   // 1/2
        2.0f * 2.0f / 3.0f,     // 1/2T
        2.0f * 1.5f,            // 1/2D
        4.0f,                   // 1 Bar
        8.0f,                   // 2 Bars
        16.0f                   // 4 Bars
    };
    const float beats = beatsPerCycle[params.lfoSyncRate];

    return static_cast<float>((bpm / 60.0) / beats);
}

float ReeseVoice::renderSample()
{
    const auto frequencyA = noteNumberToFrequencyHz (glide.getNextNoteNumber() + transpose + pitchBendSemitones);
    soundingFrequencyHz = frequencyA;
    const auto frequencyB = frequencyA * ratioB;
    const auto subFrequency = 0.5f * frequencyA;
    const auto sampleRateFloat = (float) currentSampleRate;
    
    const auto unisonVoices = static_cast<size_t>(params.unisonVoices);
    const int oscAWaveType = params.oscAWave;
    const int oscBWaveType = params.oscBWave;
    
    // Render unison oscillators
    float unisonSum = 0.0f;
    
    for (size_t i = 0; i < unisonVoices; ++i)
    {
        const auto unisonFreqA = frequencyA * unisonRatios[i];
        const auto unisonFreqB = frequencyB * unisonRatios[i];
        
        // Update phases for this unison voice
        const auto incrementA = unisonFreqA / sampleRateFloat;
        const auto incrementB = unisonFreqB / sampleRateFloat;

        unisonPhasesA[i] += incrementA;
        unisonPhasesB[i] += incrementB;
        
        unisonPhasesA[i] -= std::floor (unisonPhasesA[i]);
        unisonPhasesB[i] -= std::floor (unisonPhasesB[i]);
        
        const auto waveA = generateWaveform (unisonPhasesA[i], incrementA, oscAWaveType);
        const auto waveB = generateWaveform (unisonPhasesB[i], incrementB, oscBWaveType);
        
        unisonSum += (waveA + waveB) * 0.5f;
    }
    
    // Normalize by number of voices to prevent volume increase
    unisonSum /= (float) unisonVoices;

    subPhase += subFrequency / sampleRateFloat;
    lfoPhase += getLFORate() / sampleRateFloat;

    subPhase -= std::floor (subPhase);
    lfoPhase -= std::floor (lfoPhase);

    const auto sub = std::sin (twoPi * subPhase) * params.sub;
    const auto lfo = std::sin (twoPi * lfoPhase) * params.lfoDepth;
    const auto dry = withoutClick (unisonSum + sub);
    const auto driven = std::tanh (dry * (1.0f + params.drive * 6.0f));
    const auto envelope = ampEnvelope.getNextSample();

    const auto maxCutoff = juce::jmin (18000.0f, 0.49f * sampleRateFloat);
    const auto modulatedCutoff = juce::jlimit (40.0f, maxCutoff,
                                               params.cutoff * (1.0f + (0.35f * lfo)));
    filter.setCutoffFrequency (modulatedCutoff);
    
    auto filtered = filter.processSample (0, driven * envelope * level);
    
    if (params.filter24db)
        filtered = filter.processSample (1, filtered);
    
    return filtered;
}

void ReeseVoice::renderNextBlock (juce::AudioBuffer<float>& outputBuffer, int startSample, int numSamples)
{
    if (! ampEnvelope.isActive())
        return;

    for (int sample = 0; sample < numSamples; ++sample)
    {
        const auto value = renderSample();

        for (int channel = 0; channel < outputBuffer.getNumChannels(); ++channel)
            outputBuffer.addSample (channel, startSample + sample, value);

        if (! ampEnvelope.isActive())
            break;
    }
}

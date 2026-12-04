#pragma once

#include <array>
#include <atomic>
#include <juce_audio_basics/juce_audio_basics.h>
#include <vector>
#include "ReeseVoice.h"
#include <samplerealm/Transport.h>

//==============================================================================
/** Mono, last-note priority: a note played while another is held glides to it. */
class ReeseSynth
{
public:
    struct Settings
    {
        ReeseVoice::Params voice;
        float output {};
    };

    // Written at the end of each block, for the editor
    struct Live
    {
        // As toLive in ui/src/live.ts
        enum Index : size_t
        {
            frequency, level, stage, envelope, releasedFrom, lfoPhase,
            driftsA,
            driftsB = driftsA + ReeseVoice::maxUnisonVoices,
            numValues = driftsB + ReeseVoice::maxUnisonVoices
        };

        using Values = std::array<float, numValues>;

        Values values() const;
        Values silentValues() const;

        std::array<std::atomic<float>, std::tuple_size_v<Values>> current {};
        std::atomic<juce::uint32> blocks { 0 };
    };

    ReeseSynth();

    void prepare (double sampleRate);
    void setSettings (const Settings& newSettings);

    void process (juce::AudioBuffer<float>& buffer, const juce::MidiBuffer& midi, const Transport& transport);

    const Live& getLive() const noexcept { return live; }

private:
    void handleMidiEvent (const juce::MidiMessage& message);
    void removeHeldNote (int note);
    void updateLive();

    ReeseVoice voice;
    std::vector<int> heldNotes;
    Settings settings;
    Live live;
};

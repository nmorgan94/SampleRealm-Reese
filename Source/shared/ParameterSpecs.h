#pragma once

#include <samplerealm/ParameterSpec.h>

//==============================================================================
namespace ParameterSpecs
{
    inline constexpr const char* offOn[] { "Off", "On" };

    inline constexpr const char* filterSlopes[] { "12dB", "24dB" };

    inline constexpr const char* syncRates[] {
        "1/16", "1/16T", "1/16D",
        "1/8", "1/8T", "1/8D",
        "1/4", "1/4T", "1/4D",
        "1/2", "1/2T", "1/2D",
        "1 Bar", "2 Bars", "4 Bars"
    };

    inline constexpr const char* glideModes[] { "Time", "Rate" };

    inline constexpr const char* waves[] { "Square", "Saw", "Tri" };

    inline constexpr Spec output       { "output",    "Output",    Kind::real, 0.0f,  1.0f,     0.75f,   0.01f };
    inline constexpr Spec detune       { "detune",    "Detune",    Kind::real, 0.0f,  40.0f,    12.0f,   0.01f };
    inline constexpr Spec sub          { "sub",       "Sub",       Kind::real, 0.0f,  1.0f,     0.35f,   0.001f };
    inline constexpr Spec cutoff       { "cutoff",    "Cutoff",    Kind::real, 40.0f, 18000.0f, 1800.0f, 0.01f, 0.35f };
    inline constexpr Spec resonance    { "resonance", "Resonance", Kind::real, 0.1f,  1.2f,     0.2f,    0.001f };
    inline constexpr Spec drive        { "drive",     "Drive",     Kind::real, 0.0f,  1.0f,     0.15f,   0.001f };
    inline constexpr Spec lfoRate      { "lfoRate",   "LFO Rate",  Kind::real, 0.05f, 20.0f,    0.8f,    0.001f, 0.35f };
    inline constexpr Spec lfoDepth     { "lfoDepth",  "LFO Depth", Kind::real, 0.0f,  1.0f,     0.25f,   0.001f };
    inline constexpr Spec lfoSync      = choice ("lfoSync", "LFO Sync", offOn, 0);
    inline constexpr Spec filter24db   = choice ("filter24db", "Filter Slope", filterSlopes, 0);
    inline constexpr Spec lfoSyncRate  = choice ("lfoSyncRate", "LFO Sync Rate", syncRates, 6);
    inline constexpr Spec glideTime    { "glideTime", "Glide Time", Kind::real, 0.0f, 2.0f, 0.0f, 0.001f, 0.5f };
    inline constexpr Spec glideMode    = choice ("glideMode", "Glide Mode", glideModes, 1);
    inline constexpr Spec unisonVoices = integer ("unisonVoices", "Unison Voices", 1, 8, 1);
    inline constexpr Spec oscAWave     = choice ("oscAWave", "Osc A Wave", waves, 1);
    inline constexpr Spec oscBWave     = choice ("oscBWave", "Osc B Wave", waves, 1);
    inline constexpr Spec retrig       = choice ("retrig", "Retrig", offOn, 0);
    inline constexpr Spec attack       { "attack",  "Attack",  Kind::real, 0.001f, 0.1f, 0.01f, 0.001f, 0.5f };
    inline constexpr Spec decay        { "decay",   "Decay",   Kind::real, 0.01f,  1.0f, 0.08f, 0.001f, 0.4f };
    inline constexpr Spec sustain      { "sustain", "Sustain", Kind::real, 0.0f,   1.0f, 0.85f, 0.01f };
    inline constexpr Spec release      { "release", "Release", Kind::real, 0.01f,  2.0f, 0.2f,  0.001f, 0.4f };
    inline constexpr Spec attackCurve  { "attackCurve",  "Attack Curve",  Kind::real, -1.0f, 1.0f, 0.0f, 0.001f };
    inline constexpr Spec decayCurve   { "decayCurve",   "Decay Curve",   Kind::real, -1.0f, 1.0f, 0.0f, 0.001f };
    inline constexpr Spec releaseCurve { "releaseCurve", "Release Curve", Kind::real, -1.0f, 1.0f, 0.0f, 0.001f };

    // The host's parameter order
    inline constexpr std::array all {
        &output, &detune, &sub, &cutoff, &resonance, &drive, &lfoRate, &lfoDepth,
        &lfoSync, &filter24db, &lfoSyncRate, &glideTime, &glideMode, &unisonVoices, &oscAWave, &oscBWave, &retrig,
        &attack, &decay, &sustain, &release, &attackCurve, &decayCurve, &releaseCurve
    };

    static_assert (areValid (all));
}

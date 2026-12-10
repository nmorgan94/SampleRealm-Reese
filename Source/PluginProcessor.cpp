#include "PluginProcessor.h"
#include "LiveReader.h"
#include "shared/SynthSettings.h"
#include <BinaryData.h>
#include <webview_editor/webview_editor.h>

// As EDITOR_WIDTH and EDITOR_HEIGHT in ui/src/layout.ts
static constexpr int editorWidth = 880;
static constexpr int editorHeight = 540;

static juce::var toVar (const ReeseSynth::Live::Values& live)
{
    juce::Array<juce::var> values;

    for (const auto value : live)
        values.add (value);

    return values;
}

AudioPluginAudioProcessor::AudioPluginAudioProcessor()
     : AudioProcessor (BusesProperties()
                     #if ! JucePlugin_IsMidiEffect
                      #if ! JucePlugin_IsSynth
                       .withInput  ("Input",  juce::AudioChannelSet::stereo(), true)
                      #endif
                       .withOutput ("Output", juce::AudioChannelSet::stereo(), true)
                     #endif
                       )
{
}

AudioPluginAudioProcessor::~AudioPluginAudioProcessor() = default;

PresetManager::Config AudioPluginAudioProcessor::createPresetConfig()
{
    PresetManager::Config config;
    config.fileExtension = PLUGIN_PRESET_EXTENSION;
    config.userDirectory = PresetManager::getDefaultUserDirectory (JucePlugin_Manufacturer, JucePlugin_Name);
    config.author        = JucePlugin_Manufacturer;
    config.formatVersion = Parameters::versionHint;

    // Factory presets are embedded from Assets/Presets
    for (int i = 0; i < BinaryData::namedResourceListSize; ++i)
    {
        const auto* resource = BinaryData::namedResourceList[i];

        if (! juce::String (BinaryData::getNamedResourceOriginalFilename (resource)).endsWithIgnoreCase (config.fileExtension))
            continue;

        int size = 0;

        if (const auto* data = BinaryData::getNamedResource (resource, size))
            config.factoryPresets.emplace_back (data, (size_t) size);
    }

    return config;
}

//==============================================================================
const juce::String AudioPluginAudioProcessor::getName() const
{
    return JucePlugin_Name;
}

bool AudioPluginAudioProcessor::acceptsMidi() const
{
   #if JucePlugin_WantsMidiInput
    return true;
   #else
    return false;
   #endif
}

bool AudioPluginAudioProcessor::producesMidi() const
{
   #if JucePlugin_ProducesMidiOutput
    return true;
   #else
    return false;
   #endif
}

bool AudioPluginAudioProcessor::isMidiEffect() const
{
   #if JucePlugin_IsMidiEffect
    return true;
   #else
    return false;
   #endif
}

double AudioPluginAudioProcessor::getTailLengthSeconds() const
{
    return 0.0;
}

int AudioPluginAudioProcessor::getNumPrograms()
{
    return 1;
}

int AudioPluginAudioProcessor::getCurrentProgram()
{
    return 0;
}

void AudioPluginAudioProcessor::setCurrentProgram (int index)
{
    juce::ignoreUnused (index);
}

const juce::String AudioPluginAudioProcessor::getProgramName (int index)
{
    juce::ignoreUnused (index);
    return {};
}

void AudioPluginAudioProcessor::changeProgramName (int index, const juce::String& newName)
{
    juce::ignoreUnused (index, newName);
}

//==============================================================================
void AudioPluginAudioProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    juce::ignoreUnused (samplesPerBlock);
    synth.prepare (sampleRate);

   #if JUCE_MODULE_AVAILABLE_moonbase
    licence.prepare (sampleRate);
   #endif
}

void AudioPluginAudioProcessor::releaseResources()
{
}

bool AudioPluginAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
  #if JucePlugin_IsMidiEffect
    juce::ignoreUnused (layouts);
    return true;
  #else
    if (layouts.getMainOutputChannelSet() != juce::AudioChannelSet::mono()
     && layouts.getMainOutputChannelSet() != juce::AudioChannelSet::stereo())
        return false;

   #if ! JucePlugin_IsSynth
    if (layouts.getMainOutputChannelSet() != layouts.getMainInputChannelSet())
        return false;
   #endif

    return true;
  #endif
}

void AudioPluginAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer,
                                              juce::MidiBuffer& midiMessages)
{
    juce::ScopedNoDenormals noDenormals;

    synth.setSettings (makeSynthSettings ([this] (const ParameterSpecs::Spec& spec) -> float
    {
        return *apvts.getRawParameterValue (spec.id);
    }));

    const auto transport = Transport::from (getPlayHead());
    currentBPM.store (transport.bpm);

    synth.process (buffer, midiMessages, transport);

   #if JUCE_MODULE_AVAILABLE_moonbase
    licence.process (buffer);
   #endif

    outputMeter.process (buffer);
}

//==============================================================================
bool AudioPluginAudioProcessor::hasEditor() const
{
    return true;
}

juce::AudioProcessorEditor* AudioPluginAudioProcessor::createEditor()
{
    // What the page has, so it hears only about changes
    auto sentBPM = std::make_shared<double> (currentBPM.load());
    auto sentLive = std::make_shared<ReeseSynth::Live::Values> (synth.getLive().values());

    const auto withOptions = [sentBPM, sentLive] (juce::WebBrowserComponent::Options options)
    {
        return options.withInitialisationData ("bpm", *sentBPM)
                      .withInitialisationData ("live", toVar (*sentLive))
                      .withNativeFunction ("bpm", [sentBPM] (const auto&, auto complete) { complete (*sentBPM); })
                      .withNativeFunction ("live", [sentLive] (const auto&, auto complete) { complete (toVar (*sentLive)); });
    };

    const auto onTick = [this, sentBPM, sentLive, reader = std::make_shared<LiveReader> (synth.getLive(), juce::Time::getMillisecondCounter())]
                        (const WebViewEditor::EmitEvent& emit)
    {
        if (const auto live = reader->read (juce::Time::getMillisecondCounter()); live != *sentLive)
        {
            *sentLive = live;
            emit ("live", toVar (live));
        }

        if (const auto bpm = currentBPM.load(); ! juce::exactlyEqual (bpm, *sentBPM))
        {
            *sentBPM = bpm;
            emit ("bpm", bpm);
        }
    };

    WebViewEditor::Plugin plugin { .specs = ParameterSpecs::all,
                                   .parameters = apvts,
                                   .presets = &presetManager,
                                   .meter = &outputMeter,
                                   .width = editorWidth,
                                   .height = editorHeight,
                                   // --color-background in ui/src/styles.css
                                   .background = juce::Colour (0xff050508),
                                   .onTick = onTick,
                                   .withOptions = withOptions };

   #if JUCE_MODULE_AVAILABLE_moonbase
    licence.addTo (plugin);
   #endif

    return new WebViewEditor (*this, plugin);
}

//==============================================================================
void AudioPluginAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    auto state = apvts.copyState();
    presetManager.addPresetInfoTo (state);

    if (const auto xml = state.createXml())
        copyXmlToBinary (*xml, destData);
}

void AudioPluginAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    const auto xml = getXmlFromBinary (data, sizeInBytes);

    if (xml != nullptr && xml->hasTagName (apvts.state.getType()))
        presetManager.restoreState (juce::ValueTree::fromXml (*xml));
}

//==============================================================================
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new AudioPluginAudioProcessor();
}

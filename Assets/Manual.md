# SampleRealm: Reese

A mono Reese bass synth: two detuned oscillators and a sub, through drive and a lowpass filter, shaped
by an envelope. Drag a knob up or down to turn it. While you do, its name shows the value. Click the name to
type one.

## Playing

One note sounds at a time. Playing a note while another is held slides to it, without restarting the
envelope. Letting go returns to the note still held.

## The rope

The picture is the sound you hear. Each voice is a strand, cyan for Osc A and magenta for Osc B. In step they lie
together as one white cord, and as detune pulls them apart they unwind round each other and gather again. The thick
strand behind them is the sub. Every knob but Output shows in it: the waves in the strands' corners, the filter in how
hard and bright they are, and drive in how much they fray.

Low power UI in the ... menu keeps the rope still, to save CPU. It then shows the settings, not the sound: each strand
is as far from the others as its voice is tuned.

## Oscillators

- Osc A and Osc B pick each oscillator's wave: square, saw or triangle.
- Detune pulls the two oscillators out of tune with each other. That beating is the Reese sound.
- Unison stacks up to 8 voices per oscillator, spread by the same detune.
- Retrig starts every voice from the same place on each new note, so that every hit starts the same. Off, the voices
  drift on from where they were. A slide between held notes never restarts them, and the LFO always runs on.
- Sub adds a sine an octave below.
- Glide sets how long a slide between held notes takes, up to 2 seconds. At 0 there's no slide.
- Rate makes the glide time the time for an octave, so smaller steps slide faster. Time makes every slide take the same.

## Tone

- Drive saturates the oscillators and sub before the filter.
- Cutoff and Resonance set the lowpass filter. 24dB cuts more steeply than 12dB.
- LFO Rate and LFO Depth sweep the cutoff. Sync locks the LFO to the host's tempo, and the knob then
  picks a note length, from 1/16 to 4 bars. The tempo is at the top.
- Output sets the overall level.

## Envelope

Attack, Decay, Sustain and Release shape each note's level. The graph shows the shape, with a glowing dot for the
note that's playing.

- Drag a corner to set the times and Sustain.
- Drag the attack, decay or release line up or down to bend it. Double-click the line to make it straight again.

## Meter

The meter at the top right shows the output peak. The light above it turns on when the output goes
over 0 dB and stays on for a moment.

## Presets

- The arrows step through the presets, and the name opens the full list.
- A * after the name means the sound has changed since the preset was loaded.
- Save overwrites the current user preset. For a factory preset it asks for a name.
- The ... menu has Init Preset, Save As, Rename and Delete. In the plugin it also has Show Preset Folder.
- Factory presets can't be renamed, deleted or overwritten.

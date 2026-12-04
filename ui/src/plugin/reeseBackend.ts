// The C++ side of these names is createEditor in Source/PluginProcessor.cpp
import { getNativeFunction } from '@juce-framework/webview';
import { initialData, onEvent, pluginBackend } from '@samplerealm/modules/plugin/pluginBackend.ts';
import { listenerSet, type ReeseBackend } from '../backend.ts';
import { liveState } from '../live.ts';

export function reeseBackend(): ReeseBackend {
  const bpmListeners = listenerSet<[bpm: number]>();
  let bpm = initialData<number>('bpm');
  const update = (value: number) => {
    bpm = value;
    bpmListeners.notify(bpm);
  };

  onEvent<number>('bpm', update);
  // Asked again once listening, in case a change came first
  void getNativeFunction('bpm')().then((value) => typeof value === 'number' && update(value));

  const live = liveState(initialData<number[]>('live'));
  onEvent<number[]>('live', live.update);
  void getNativeFunction('live')().then((values) => Array.isArray(values) && live.update(values));

  return {
    ...pluginBackend(),
    onLive: live.onLive,
    onBpm: (listener) => {
      listener(bpm);
      return bpmListeners.add(listener);
    },
  };
}

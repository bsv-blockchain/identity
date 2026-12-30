import { useEffect, useSyncExternalStore } from 'react';
import { getState, setState } from '../platform/secureStore';

// A device preference. Mask the first frame while reading it, including after a cold start.
const KEY = 'assert.discreet';
let hidden: boolean | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function publish(value: boolean) {
  hidden = value;
  for (const listener of listeners) listener();
}

let writing = Promise.resolve();
export function setDiscreet(value: boolean) {
  publish(value);
  writing = writing.then(() => setState(KEY, value ? 'on' : 'off')).catch(() => { publish(true); });
  return writing;
}
export function useDiscreet() {
  const value = useSyncExternalStore(subscribe, () => hidden ?? true);
  useEffect(() => {
    if (hidden === undefined) void getState(KEY).then(v => {
      if (hidden === undefined) publish(v === 'on');
    }, () => { if (hidden === undefined) publish(true); });
  }, []);
  return value;
}

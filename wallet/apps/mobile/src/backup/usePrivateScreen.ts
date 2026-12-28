import { useFocusEffect } from 'expo-router';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { dropWords } from './session';

/** Invalidate pending unlocks as well as visible state. iOS also reports
 * "inactive" for Face ID. The privacy cover handles that transient state. */
export function usePrivateScreen(clear: () => void) {
  const reset = useRef(clear);
  useLayoutEffect(() => { reset.current = clear; }, [clear]);
  const epoch = useRef(0);
  useFocusEffect(useCallback(() => {
    const expire = () => {
      epoch.current++;
      reset.current();
    };
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') {
        dropWords();
        expire();
      }
    });
    return () => {
      sub.remove();
      expire();
    };
  }, []));
  return useCallback(() => {
    const start = epoch.current;
    return () => start === epoch.current && AppState.currentState !== 'background';
  }, []);
}

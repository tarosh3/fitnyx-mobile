import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * Runs `refresh` when the user comes back to the app after `awayMs` or more, if this
 * screen is the one showing. Focus alone doesn't fire then: the screen never lost it.
 */
export function useReturnRefresh(refresh: () => void, awayMs = 60_000) {
  const ref = useRef(refresh);
  ref.current = refresh;
  useFocusEffect(useCallback(() => {
    let leftAt: number | null = null;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      else if (state === 'active' && leftAt != null) {
        const away = Date.now() - leftAt;
        leftAt = null;
        if (away >= awayMs) ref.current();
      }
    });
    return () => sub.remove();
  }, [awayMs]));
}

import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useNetworkStatus } from '@/src/hooks/useNetworkStatus';
import { showToast } from '@/src/features/workouts/ui/Toast';
import { getApiBaseUrl } from '@/src/lib/config/backend';
import { isDefinitelyOffline } from '@/src/lib/network';
import { checkServerNow, isServerDown, onServerBack, onServerDown } from '@/src/lib/serverStatus';
import { useAuth } from '@/src/providers/AuthProvider';

const KEEP_ALIVE_INTERVAL = 4 * 60 * 1000;
// A blip that recovers on the first check isn't worth a message.
const SAY_DOWN_AFTER_MS = 3_000;

export function BackendKeepAlive() {
  const { isOnline } = useNetworkStatus();
  const { onboardingComplete } = useAuth();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // One message for every screen, so a tab showing saved or empty content isn't
  // mistaken for the real thing. Offline has its own wording on the screens, and
  // onboarding says it in place.
  useEffect(() => {
    if (!onboardingComplete) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let said = false;
    const offDown = onServerDown(() => {
      timer = setTimeout(async () => {
        if (!isServerDown() || (await isDefinitelyOffline())) return;
        said = true;
        showToast('Can’t reach the server. We’ll keep trying.', 'error');
      }, SAY_DOWN_AFTER_MS);
    });
    const offBack = onServerBack(() => {
      if (timer) clearTimeout(timer);
      if (said) showToast('Connected again', 'success');
      said = false;
    });
    return () => { offDown(); offBack(); if (timer) clearTimeout(timer); };
  }, [onboardingComplete]);

  useEffect(() => {
    if (!isOnline) return;
    checkServerNow(); // the connection came back

    const pingBackend = async () => {
      try {
        await fetch(`${getApiBaseUrl()}/health`, { method: 'GET' });
      } catch {
        // Silently ignore — network may have dropped between check and ping
      }
    };

    const startPinging = () => {
      // Clear any existing interval before starting a new one
      if (intervalRef.current) clearInterval(intervalRef.current);
      pingBackend();
      intervalRef.current = setInterval(pingBackend, KEEP_ALIVE_INTERVAL);
    };

    const stopPinging = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    // Only ping while the app is in the foreground
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkServerNow();
        startPinging();
      } else {
        stopPinging();
      }
    });

    // Start immediately if app is currently active
    if (AppState.currentState === 'active') {
      startPinging();
    }

    return () => {
      stopPinging();
      subscription.remove();
    };
  }, [isOnline]);

  return null;
}

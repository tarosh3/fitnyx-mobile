import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { LngLatPair } from '@/src/features/roam/routeGeometry';

/** Longest the live map waits for the phone's last known position before drawing anyway. */
export const START_COORD_WAIT_MS = 800;

/**
 * Where the live map should open before the Roam has its first fix: the phone's
 * last known position (cached by the OS, so it answers at once).
 *
 * Without it the camera starts at the map's default view (the whole world) and
 * flies to the user once GPS finds them, every time a Roam starts.
 *
 * `ready` turns true once there's an answer, there's none, or the wait ran out.
 */
export function useStartCoord(enabled: boolean): { coord: LngLatPair | null; ready: boolean } {
  const [state, setState] = useState<{ coord: LngLatPair | null; ready: boolean }>({
    coord: null,
    ready: !enabled,
  });

  useEffect(() => {
    if (!enabled) return;
    let done = false;
    const finish = (coord: LngLatPair | null) => {
      if (done) return;
      done = true;
      setState({ coord, ready: true });
    };
    const timer = setTimeout(() => finish(null), START_COORD_WAIT_MS);
    Location.getLastKnownPositionAsync()
      .then((pos) => finish(pos ? [pos.coords.longitude, pos.coords.latitude] : null))
      .catch(() => finish(null));
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [enabled]);

  return state;
}

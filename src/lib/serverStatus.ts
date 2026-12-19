import { AppState } from 'react-native';

import { getApiBaseUrl } from '@/src/lib/config/backend';
import { isDefinitelyOffline } from '@/src/lib/network';

// Is our server answering? A request that fails for lack of an answer (timeout,
// no network, a gateway 502-504) calls reportServerDown(); /health is then asked
// until it answers, and screens that couldn't load refetch by themselves
// (useServerBack). The free server sleeps when idle and takes 10-60 s to wake,
// longer than a request's 10 s, so without this the first open of the day left
// tabs empty until the user left and came back (found 2026-12-19).

const CHECK_DELAYS_MS = [1_500, 4_000, 8_000, 15_000, 30_000];
// Asking wakes the server, which holds the request until it's up.
const HEALTH_TIMEOUT_MS = 60_000;
// An outage soon after the last one continues its backoff: /health can be fine
// while requests still fail, and refetching every 1.5 s would only add load.
const SETTLED_MS = 60_000;

let down = false;
let attempt = 0;
let lastBackAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let checking = false;
const backListeners = new Set<() => void>();
const downListeners = new Set<() => void>();

const schedule = () => {
  if (timer) clearTimeout(timer);
  const delay = CHECK_DELAYS_MS[Math.min(attempt, CHECK_DELAYS_MS.length - 1)];
  attempt += 1;
  timer = setTimeout(check, delay);
};

async function check(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!down || checking) return;
  // In the background: wait for the app to come back (BackendKeepAlive calls checkServerNow).
  if (AppState?.currentState === 'background') return;
  checking = true;
  let ok = false;
  try {
    if (!(await isDefinitelyOffline())) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
      try {
        ok = (await fetch(`${getApiBaseUrl()}/health`, { signal: controller.signal })).ok;
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch {
    // still down
  }
  checking = false;
  if (!down) return;
  if (!ok) { schedule(); return; }
  down = false;
  lastBackAt = Date.now();
  backListeners.forEach((l) => l());
}

/** A request got no answer from our server. Starts asking until it answers. */
export function reportServerDown(): void {
  if (down) return;
  down = true;
  if (Date.now() - lastBackAt > SETTLED_MS) attempt = 0;
  downListeners.forEach((l) => l());
  schedule();
}

/** Ask now instead of waiting for the next try (the network or the app came back). */
export function checkServerNow(): void {
  if (down) { attempt = 0; void check(); }
}

export const isServerDown = () => down;

/** Called each time the server answers again after being down. */
export function onServerBack(listener: () => void): () => void {
  backListeners.add(listener);
  return () => { backListeners.delete(listener); };
}

/** Called when the server stops answering (once per outage). */
export function onServerDown(listener: () => void): () => void {
  downListeners.add(listener);
  return () => { downListeners.delete(listener); };
}

/** Test helper. */
export function _resetServerStatus(): void {
  if (timer) clearTimeout(timer);
  timer = null; down = false; checking = false; attempt = 0; lastBackAt = 0;
}

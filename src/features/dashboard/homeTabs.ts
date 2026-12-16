import { useSyncExternalStore } from 'react';

/** Home's two pages: your day, and what friends posted. */
export type HomeTab = 'today' | 'feed';

interface Handlers {
  tab: HomeTab;
  /** The dock's Home was tapped while Home is open. */
  reselect: () => void;
  /** Android back on Home; true = handled (Feed goes back to Today first). */
  back: () => boolean;
}

// Home registers these while it's mounted; the dock and the root back handler
// live outside it and have no other way to reach its tabs.
let current: Handlers | null = null;

// The dock sits outside the pager. It only needs to know the active page,
// never the pixel offset of a scroll or the contents of the feed.
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

const snapshot = () => current?.tab === 'feed';
export function useFeedVisible() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

export function setHomeHandlers(handlers: Handlers): () => void {
  current = handlers;
  listeners.forEach((fn) => fn());
  return () => {
    if (current !== handlers) return;
    current = null;
    listeners.forEach((fn) => fn());
  };
}

export const reselectHome = () => current?.reselect();
export const handleHomeBack = () => current?.back() ?? false;

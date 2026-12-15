/** Home's two pages: your day, and what friends posted. */
export type HomeTab = 'today' | 'feed';

interface Handlers {
  /** The dock's Home was tapped while Home is open. */
  reselect: () => void;
  /** Android back on Home; true = handled (Feed goes back to Today first). */
  back: () => boolean;
}

// Home registers these while it's mounted; the dock and the root back handler
// live outside it and have no other way to reach its tabs.
let current: Handlers | null = null;

export function setHomeHandlers(handlers: Handlers): () => void {
  current = handlers;
  return () => {
    if (current === handlers) current = null;
  };
}

export const reselectHome = () => current?.reselect();
export const handleHomeBack = () => current?.back() ?? false;

import { useEffect, useRef } from 'react';

import { onServerBack } from '@/src/lib/serverStatus';

/**
 * Runs `refetch` when the server (or the connection) comes back, if this data's
 * last load failed. Data that loaded fine is left alone, so one bad request on a
 * shaky network doesn't reload the whole screen.
 */
export function useServerBack(refetch: () => void, failed: boolean) {
  const ref = useRef({ refetch, failed });
  ref.current = { refetch, failed };
  useEffect(() => onServerBack(() => { if (ref.current.failed) ref.current.refetch(); }), []);
}

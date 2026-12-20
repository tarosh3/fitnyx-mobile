import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/src/providers/AuthProvider';
import { getRecordingFor, subscribe } from './recordingStore';
import { drainRoamControls, subscribeRoamControls, syncRoamNotification } from './notifications';
import { quietReminders } from '@/src/lib/reminders';
import { startLocationUpdates } from './tracking';

/**
 * Brings GPS back when the app starts with a Roam still open. A kill or crash
 * takes Android's location service down, and only the Roam screen restarted it:
 * someone who landed on Home lost the rest of the run while its clock kept
 * counting. Mounted from the first frame, not after the logo.
 */
export function RoamResume() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    void getRecordingFor(user.id)
      .then(async (meta) => {
        if (!meta || meta.finishedAtMs) return;
        await startLocationUpdates(meta.type, true);
        await quietReminders(true);
      })
      .catch((error) => console.warn('Roam could not resume GPS', error));
  }, [user?.id]);
  return null;
}

/** Lives above routes, so leaving the map does not disconnect live controls. */
export function RoamNotificationSync() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const sync = () => {
      void getRecordingFor(user.id).then(() => drainRoamControls()).then(() => syncRoamNotification(true)).catch((error) => console.warn('Roam control sync pending', error));
    };
    sync();
    const native = subscribeRoamControls(sync);
    const updates = subscribe((points) => { void syncRoamNotification(points.length === 0); });
    const foreground = AppState.addEventListener('change', (state) => { if (state === 'active') sync(); });
    return () => { native(); updates(); foreground.remove(); };
  }, [user?.id]);
  return null;
}

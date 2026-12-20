import notifee, { AlarmType, AndroidImportance, AndroidVisibility, TriggerType } from '@notifee/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { cacheKeys } from '@/src/lib/cache/keys';
import { canScheduleExactAlarms, ensurePermission } from '@/src/lib/reminders';
import { colors } from '@/src/theme/colors';

export const REST_ALERT_ID = 'rest-done';
const CHANNEL_ID = 'rest-timer';

/** What the phone has been asked to announce; null = nothing. */
let scheduled: { restEnd: number; next?: string } | null = null;
let queue: Promise<void> = Promise.resolve();
const run = (job: () => Promise<void>): Promise<void> => {
  queue = queue.then(job).catch((error) => { console.warn('Rest alert unavailable', error); });
  return queue;
};

/**
 * "Rest's over" as a scheduled phone notification, so it also fires while the phone is
 * locked or another app is open (JS timers stop then). RestBar cancels it when the
 * logger is on screen, where the bar and its buzz already say it.
 */
export function syncRestAlert(sessionId: string, restEnd?: number, next?: string): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  if (restEnd === undefined) return cancelRestAlert();
  return run(async () => {
    // Over already: it has fired or been cancelled. Never announce an old rest.
    if (restEnd <= Date.now() + 1000) return;
    if (scheduled?.restEnd === restEnd && scheduled.next === next) return;
    if (!(await allowed())) return;
    if (Platform.OS === 'android') {
      await notifee.createChannel({
        id: CHANNEL_ID, name: 'Rest timer', importance: AndroidImportance.HIGH, visibility: AndroidVisibility.PUBLIC,
        sound: 'default', vibration: true, vibrationPattern: [300, 300, 200, 300],
      });
    }
    const exact = await canScheduleExactAlarms();
    await notifee.createTriggerNotification({
      id: REST_ALERT_ID,
      title: 'Rest’s over',
      body: next ? `Next: ${next}` : 'Time for your next set.',
      data: { sessionId },
      android: {
        channelId: CHANNEL_ID, smallIcon: 'ic_stat_notification', color: colors.dark.primary, autoCancel: true,
        // Minutes later it is only clutter.
        timeoutAfter: 5 * 60_000,
        pressAction: { id: 'open', launchActivity: 'default' },
      },
      ios: {
        sound: 'default', interruptionLevel: 'active',
        foregroundPresentationOptions: { alert: true, banner: true, list: true, badge: false, sound: true },
      },
    }, {
      type: TriggerType.TIMESTAMP, timestamp: restEnd,
      // An exact alarm without Android's access is dropped, not delayed (see reminders.ts).
      alarmManager: { type: exact ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
    });
    scheduled = { restEnd, next };
  });
}

export function cancelRestAlert(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  return run(async () => {
    scheduled = null;
    await notifee.cancelNotification(REST_ALERT_ID);
  });
}

/** Only the phone's setting decides here; RestAlertHint does the asking, with the reason next to it. */
async function allowed(): Promise<boolean> {
  const { authorizationStatus } = await notifee.getNotificationSettings();
  return authorizationStatus > 0;
}

/** Whether to offer the alert: notifications are off and this was never asked. */
export async function canOfferRestAlert(): Promise<boolean> {
  if (Platform.OS === 'web' || (await allowed())) return false;
  return !(await AsyncStorage.getItem(cacheKeys.restAlertAsked));
}

/** The user's answer to the offer. Either way it isn't offered again. */
export async function answerRestAlertOffer(yes: boolean): Promise<boolean> {
  await AsyncStorage.setItem(cacheKeys.restAlertAsked, '1');
  return yes ? ensurePermission() : false;
}

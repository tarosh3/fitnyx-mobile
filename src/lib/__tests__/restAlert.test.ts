import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee, { AlarmType } from '@notifee/react-native';

import { ensurePermission, canScheduleExactAlarms } from '@/src/lib/reminders';
import { answerRestAlertOffer, cancelRestAlert, canOfferRestAlert, REST_ALERT_ID, syncRestAlert } from '@/src/lib/restAlert';

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(), cancelNotification: jest.fn(), createTriggerNotification: jest.fn(),
    getNotificationSettings: jest.fn(async () => ({ authorizationStatus: 1 })),
  },
  AlarmType: { SET_AND_ALLOW_WHILE_IDLE: 1, SET_EXACT_AND_ALLOW_WHILE_IDLE: 3 },
  AndroidImportance: { HIGH: 4 }, AndroidVisibility: { PUBLIC: 1 }, TriggerType: { TIMESTAMP: 0 },
}));
jest.mock('@/src/lib/reminders', () => ({ ensurePermission: jest.fn(async () => true), canScheduleExactAlarms: jest.fn(async () => true) }));

const create = jest.mocked(notifee.createTriggerNotification);
const in90s = () => Date.now() + 90_000;

beforeEach(async () => {
  await cancelRestAlert();
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

it('asks the phone to announce the end of the rest, with what comes next', async () => {
  const end = in90s();
  await syncRestAlert('s1', end, 'Bench press · 60 kg × 8');
  expect(create).toHaveBeenCalledTimes(1);
  const [notification, trigger] = create.mock.calls[0];
  expect(notification).toMatchObject({ id: REST_ALERT_ID, body: 'Next: Bench press · 60 kg × 8', data: { sessionId: 's1' } });
  expect(trigger).toMatchObject({ timestamp: end, alarmManager: { type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE } });
});

it('schedules once per rest, and again when it is lengthened', async () => {
  const end = in90s();
  await syncRestAlert('s1', end, 'Squat');
  await syncRestAlert('s1', end, 'Squat');
  expect(create).toHaveBeenCalledTimes(1);
  await syncRestAlert('s1', end + 15_000, 'Squat');
  expect(create).toHaveBeenCalledTimes(2);
});

it('is cancelled by a skipped rest, and never announces an old one', async () => {
  await syncRestAlert('s1', undefined);
  expect(notifee.cancelNotification).toHaveBeenCalledWith(REST_ALERT_ID);
  await syncRestAlert('s1', Date.now() - 60_000);
  expect(create).not.toHaveBeenCalled();
});

it('falls back to an inexact alarm without Android’s exact-alarm access', async () => {
  jest.mocked(canScheduleExactAlarms).mockResolvedValueOnce(false);
  await syncRestAlert('s1', in90s());
  expect(create.mock.calls[0][1]).toMatchObject({ alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE } });
});

it('never asks on its own, and offers once', async () => {
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({ authorizationStatus: 0 } as never);
  jest.mocked(ensurePermission).mockResolvedValue(false);
  await syncRestAlert('s1', in90s());
  await syncRestAlert('s1', in90s() + 1);
  // The reason is shown first (RestAlertHint); a ticked set must not open a system dialog.
  expect(ensurePermission).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(await canOfferRestAlert()).toBe(true);
  expect(await answerRestAlertOffer(true)).toBe(false);
  expect(ensurePermission).toHaveBeenCalledTimes(1);
  expect(await canOfferRestAlert()).toBe(false);
});

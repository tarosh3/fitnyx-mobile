import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform } from 'react-native';

const mockExact = jest.fn();
const mockOpen = jest.fn(() => Promise.resolve());
jest.mock('@/src/lib/reminders', () => ({ hasPermission: async () => true, canScheduleExactAlarms: () => mockExact(), openExactAlarmSettings: () => mockOpen() }));
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));

import { ExactAlarmHint } from '../ExactAlarmHint';

const os = Platform.OS;
const show = async () => { const r = render(<ExactAlarmHint />); await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }); return r; };
beforeEach(async () => { Platform.OS = 'android'; mockExact.mockResolvedValue(false); await AsyncStorage.clear(); });
afterAll(() => { Platform.OS = os; });

it('opens the setting, and stays away once closed', async () => {
  const first = await show();
  fireEvent.press(await screen.findByTestId('exact-alarm-hint'));
  expect(mockOpen).toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('exact-alarm-close'));
  first.unmount();
  await show();
  expect(screen.queryByTestId('exact-alarm-hint')).not.toBeOnTheScreen();
});

it('says nothing when alarms are exact already', async () => {
  mockExact.mockResolvedValue(true);
  await show();
  expect(screen.queryByTestId('exact-alarm-hint')).not.toBeOnTheScreen();
});

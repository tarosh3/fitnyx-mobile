import { act, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Keyboard, Platform, StyleSheet, Text } from 'react-native';

import { KeyboardSpace } from '../KeyboardSpace';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }) }));

it('leaves no strip behind on Android once the keyboard is gone', () => {
  const on: Record<string, (e: unknown) => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: (e: unknown) => void) => { on[name] = fn; return { remove: jest.fn() }; }) as never);
  const os = Platform.OS;
  Platform.OS = 'android';
  render(<KeyboardSpace testID="space"><Text>x</Text></KeyboardSpace>);
  const bottom = () => StyleSheet.flatten(screen.getByTestId('space').props.style).paddingBottom;
  expect(bottom()).toBe(0);
  act(() => on.keyboardDidShow({ endCoordinates: { height: 300 } }));
  expect(bottom()).toBe(348);
  // What Android sends: the screen height without its bars, which left 72 dp.
  act(() => on.keyboardDidHide({ endCoordinates: { height: 0, screenY: 840 } }));
  expect(bottom()).toBe(0);
  Platform.OS = os;
});

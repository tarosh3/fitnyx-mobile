import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { DOBStep } from '../steps/DOBStep';

jest.mock('@/src/features/onboarding/steps/StepScaffold', () => {
  const { Pressable, Text, View } = require('react-native');
  const R = require('react');
  return {
    StepScaffold: ({ children, onContinue, error }: { children: React.ReactNode; onContinue: () => void; error?: string }) =>
      R.createElement(View, null, children, R.createElement(Text, null, error), R.createElement(Pressable, { onPress: onContinue }, R.createElement(Text, null, 'CONTINUE'))),
  };
});
jest.mock('@/src/hooks/useThemeColors', () => ({ useThemeColors: () => require('@/src/theme/colors').colors.dark }));

const ROW = 48;
const spin = (wheel: string, index: number) => act(() => {
  fireEvent.scroll(screen.getByTestId(wheel), { nativeEvent: { contentOffset: { x: 0, y: index * ROW } } });
  jest.advanceTimersByTime(150);
});

describe('DOBStep', () => {
  beforeEach(() => { jest.useFakeTimers({ now: new Date(2026, 11, 19) }); });
  afterEach(() => { jest.useRealTimers(); });
  const show = (dob: string | null = null) => {
    const onNext = jest.fn();
    render(<DOBStep data={{ dob } as never} onNext={onNext} onBack={jest.fn()} saving={false} />);
    return onNext;
  };

  it('lets the wheels scroll inside the step (Android gives the outer scroll every swipe otherwise)', () => {
    show();
    for (const id of ['dob-day', 'dob-month', 'dob-year']) expect(screen.getByTestId(id).props.nestedScrollEnabled).toBe(true);
  });

  it('saves the date on the wheels', () => {
    const onNext = show();
    spin('dob-day', 14); spin('dob-month', 6); spin('dob-year', 10);
    fireEvent.press(screen.getByText('CONTINUE'));
    expect(onNext).toHaveBeenCalledWith({ dob: '2003-07-15' });
  });

  it('turns 31 into the last day of a shorter month, but not while the wheel passes it', () => {
    const onNext = show('2001-01-31');
    act(() => {
      fireEvent.scroll(screen.getByTestId('dob-month'), { nativeEvent: { contentOffset: { x: 0, y: ROW } } });
      jest.advanceTimersByTime(30);
    });
    spin('dob-month', 2);
    fireEvent.press(screen.getByText('CONTINUE'));
    expect(onNext).toHaveBeenLastCalledWith({ dob: '2001-03-31' });
    spin('dob-month', 1);
    fireEvent.press(screen.getByText('CONTINUE'));
    expect(onNext).toHaveBeenLastCalledWith({ dob: '2001-02-28' });
  });

  it('refuses someone who is still 12', () => {
    const onNext = show('2013-12-20');
    fireEvent.press(screen.getByText('CONTINUE'));
    expect(onNext).not.toHaveBeenCalled();
    expect(screen.getByText('You must be at least 13 years old')).toBeTruthy();
  });
});

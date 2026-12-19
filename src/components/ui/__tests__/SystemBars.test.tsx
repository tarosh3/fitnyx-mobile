import { render } from '@testing-library/react-native';
import React from 'react';
import { Platform } from 'react-native';

const mockSet = jest.fn((_: string) => Promise.resolve());
jest.mock('expo-navigation-bar', () => ({ setButtonStyleAsync: (s: string) => mockSet(s) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

import { SystemBars } from '../SystemBars';

// The app's theme at the root, and a screen that is always dark (sign-in) on top of it.
const App = ({ theme, signIn }: { theme: 'light' | 'dark'; signIn: boolean }) => (
  <>
    <SystemBars style={theme === 'dark' ? 'light' : 'dark'} />
    {signIn ? <SystemBars style="light" /> : null}
  </>
);

describe('SystemBars', () => {
  const os = Platform.OS;
  beforeEach(() => { mockSet.mockClear(); Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }); });
  afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: os }); });

  it('gives the navigation buttons the colour the app theme needs', () => {
    const view = render(<App theme="dark" signIn={false} />);
    expect(mockSet).toHaveBeenLastCalledWith('light');
    view.rerender(<App theme="light" signIn={false} />);
    expect(mockSet).toHaveBeenLastCalledWith('dark');
  });

  it('lets an always-dark screen win until it closes, also when the theme loads late', () => {
    const view = render(<App theme="dark" signIn />);
    view.rerender(<App theme="light" signIn />);
    expect(mockSet).toHaveBeenLastCalledWith('light');
    view.rerender(<App theme="light" signIn={false} />);
    expect(mockSet).toHaveBeenLastCalledWith('dark');
  });

  it('leaves iOS alone', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    render(<App theme="dark" signIn />);
    expect(mockSet).not.toHaveBeenCalled();
  });
});

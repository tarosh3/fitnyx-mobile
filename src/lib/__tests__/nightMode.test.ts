import { Appearance, AppState, Platform, TurboModuleRegistry } from 'react-native';

import { syncNightMode } from '../nightMode';

describe('syncNightMode', () => {
  const os = Platform.OS;
  const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
  let android: string;          // what Android really uses
  let drop: number;             // how many calls it loses
  let set: jest.SpyInstance;
  let onState: (state: string) => void;
  const remove = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    setOS('android');
    android = 'light';
    drop = 0;
    remove.mockClear();
    let mode = 'unspecified';
    set = jest.spyOn(Appearance, 'setColorScheme').mockImplementation((next) => {
      if (next === mode) return; // Android ignores a repeat
      mode = next as string;
      if (drop > 0) { drop -= 1; return; }
      android = mode === 'unspecified' ? 'light' : mode;
    });
    jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue({ getColorScheme: () => android } as never);
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: typeof onState) => {
      onState = fn;
      return { remove };
    }) as never);
  });
  afterEach(() => { setOS(os); jest.restoreAllMocks(); jest.useRealTimers(); });

  it('sets the theme once when Android takes it', () => {
    syncNightMode('dark');
    jest.runAllTimers();
    expect(android).toBe('dark');
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('sets it again when Android lost the call during startup', () => {
    drop = 1;
    syncNightMode('dark');
    expect(android).toBe('light');
    jest.advanceTimersByTime(250);
    expect(android).toBe('dark');
  });

  it('checks again when the app returns to the front', () => {
    syncNightMode('dark');
    jest.runAllTimers();
    android = 'light';
    onState('active');
    expect(android).toBe('dark');
  });

  it('stops checking after a theme change', () => {
    drop = 1;
    syncNightMode('dark')();
    jest.runAllTimers();
    expect(set).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalled();
  });

  it('leaves iOS alone', () => {
    setOS('ios');
    syncNightMode('dark');
    jest.runAllTimers();
    expect(set).not.toHaveBeenCalled();
  });
});

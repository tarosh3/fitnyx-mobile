import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';

import { START_COORD_WAIT_MS, useStartCoord } from '@/src/features/roam/useStartCoord';

jest.mock('expo-location', () => ({ getLastKnownPositionAsync: jest.fn() }));
const lastKnown = Location.getLastKnownPositionAsync as jest.Mock;

afterEach(() => {
  jest.useRealTimers();
  lastKnown.mockReset();
});

describe('useStartCoord', () => {
  it('opens on the last known position as [lng, lat]', async () => {
    lastKnown.mockResolvedValue({ coords: { latitude: 28.61, longitude: 77.21 } });
    const { result } = renderHook(() => useStartCoord(true));
    expect(result.current.ready).toBe(false);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.coord).toEqual([77.21, 28.61]);
  });

  it('is ready with no point when the phone knows none', async () => {
    lastKnown.mockResolvedValue(null);
    const { result } = renderHook(() => useStartCoord(true));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.coord).toBeNull();
  });

  it('stops waiting after the time limit', () => {
    jest.useFakeTimers();
    lastKnown.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useStartCoord(true));
    act(() => {
      jest.advanceTimersByTime(START_COORD_WAIT_MS);
    });
    expect(result.current).toEqual({ coord: null, ready: true });
  });

  it('asks nothing when not needed', () => {
    const { result } = renderHook(() => useStartCoord(false));
    expect(result.current.ready).toBe(true);
    expect(lastKnown).not.toHaveBeenCalled();
  });
});

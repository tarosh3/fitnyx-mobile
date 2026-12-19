import { act, renderHook } from '@testing-library/react-native';

import { useServerBack } from '@/src/hooks/useServerBack';
import { _resetServerStatus, checkServerNow, isServerDown, onServerBack, onServerDown, reportServerDown } from '../serverStatus';

const mockFetch = jest.fn();
global.fetch = mockFetch;

describe('server status', () => {
  beforeEach(() => { jest.useFakeTimers(); mockFetch.mockReset(); _resetServerStatus(); });
  afterEach(() => { _resetServerStatus(); jest.useRealTimers(); });

  it('asks /health until it answers, then tells listeners once', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('x')).mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    const back = jest.fn(); const down = jest.fn();
    const offs = [onServerBack(back), onServerDown(down)];
    reportServerDown(); reportServerDown();
    expect(down).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1_500);
    expect(mockFetch.mock.calls[0][0]).toMatch(/\/health$/);
    expect(isServerDown()).toBe(true);
    await jest.advanceTimersByTimeAsync(4_000 + 8_000);
    expect(back).toHaveBeenCalledTimes(1);
    expect(isServerDown()).toBe(false);
    await jest.advanceTimersByTimeAsync(120_000);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    offs.forEach((off) => off());
  });

  it('keeps backing off when requests fail again right after /health answered', async () => {
    mockFetch.mockResolvedValue({ ok: true });
    const back = jest.fn(); const off = onServerBack(back);
    reportServerDown();
    await jest.advanceTimersByTimeAsync(1_500);
    reportServerDown();
    await jest.advanceTimersByTimeAsync(1_500);
    expect(back).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(2_500);
    expect(back).toHaveBeenCalledTimes(2);
    off();
  });

  it('checks at once when asked, and only while down', async () => {
    mockFetch.mockResolvedValue({ ok: true });
    checkServerNow();
    expect(mockFetch).not.toHaveBeenCalled();
    reportServerDown();
    checkServerNow();
    await jest.advanceTimersByTimeAsync(0);
    expect(isServerDown()).toBe(false);
  });

  it('useServerBack refetches only data that failed to load', async () => {
    mockFetch.mockResolvedValue({ ok: true });
    const failed = jest.fn(); const fine = jest.fn();
    renderHook(() => { useServerBack(failed, true); useServerBack(fine, false); });
    await act(async () => { reportServerDown(); await jest.advanceTimersByTimeAsync(1_500); });
    expect(failed).toHaveBeenCalledTimes(1);
    expect(fine).not.toHaveBeenCalled();
  });
});

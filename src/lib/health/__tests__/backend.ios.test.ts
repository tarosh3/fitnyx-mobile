const mockStats = jest.fn();
const mockCategory = jest.fn();

jest.mock(
  '@kingstinct/react-native-healthkit',
  () => ({ queryStatisticsForQuantity: mockStats, queryCategorySamples: mockCategory }),
  { virtual: true },
);

import { healthBackend } from '@/src/lib/health/backend.ios';

beforeEach(() => {
  mockStats.mockReset();
  mockCategory.mockReset();
});

// The library only knows `filter.date`; anything else reads the whole history.
function dateFilterOf(options: unknown) {
  const date = (options as { filter?: { date?: { startDate?: Date; endDate?: Date } } }).filter?.date;
  expect(date?.startDate).toBeInstanceOf(Date);
  expect(date?.endDate).toBeInstanceOf(Date);
  return date as { startDate: Date; endDate: Date };
}

describe('iOS health backend date ranges', () => {
  it('limits today’s steps and active energy to today', async () => {
    mockStats.mockResolvedValue({ sumQuantity: { quantity: 4200 } });
    await expect(healthBackend.readTodaySteps()).resolves.toBe(4200);
    await healthBackend.readTodayActiveEnergyKcal();

    for (const [, , options] of mockStats.mock.calls) {
      const { startDate, endDate } = dateFilterOf(options);
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      expect(startDate.getTime()).toBe(midnight.getTime());
      expect(endDate.getTime()).toBeGreaterThanOrEqual(midnight.getTime());
      expect(options).not.toHaveProperty('from');
    }
  });

  it('limits heart rate to the Roam’s own time', async () => {
    mockStats.mockResolvedValue({ averageQuantity: { quantity: 141.4 }, maximumQuantity: { quantity: 172 } });
    const from = new Date('2026-12-06T06:00:00Z');
    const to = new Date('2026-12-06T06:30:00Z');
    await expect(healthBackend.readHeartRate(from, to)).resolves.toEqual({ avg: 141, max: 172 });
    expect(dateFilterOf(mockStats.mock.calls[0][2])).toEqual({ startDate: from, endDate: to });
  });

  it('limits readiness reads (HRV, resting HR, sleep) to each night', async () => {
    mockStats.mockResolvedValue({ averageQuantity: { quantity: 50 } });
    mockCategory.mockResolvedValue([]);
    await healthBackend.readReadinessSeries(2);

    expect(mockStats).toHaveBeenCalled();
    for (const [, , options] of mockStats.mock.calls) dateFilterOf(options);
    expect(mockCategory).toHaveBeenCalled();
    for (const [, options] of mockCategory.mock.calls) {
      const { startDate, endDate } = dateFilterOf(options);
      expect(endDate.getTime() - startDate.getTime()).toBe(17 * 3_600_000);
      expect(options).toHaveProperty('limit');
    }
  });
});

import { ageOn, clampDay, formatDob, parseDob } from '../dob';

describe('date of birth', () => {
  it('never keeps a day the month does not have', () => {
    expect(formatDob(clampDay({ day: 31, month: 1, year: 2001 }))).toBe('2001-02-28');
    expect(formatDob(clampDay({ day: 31, month: 1, year: 2004 }))).toBe('2004-02-29');
    expect(formatDob(clampDay({ day: 31, month: 3, year: 2001 }))).toBe('2001-04-30');
    expect(formatDob(clampDay({ day: 31, month: 11, year: 2001 }))).toBe('2001-12-31');
  });
  it('counts full years only', () => {
    const today = new Date(2026, 11, 19);
    expect(ageOn({ day: 20, month: 11, year: 2013 }, today)).toBe(12);
    expect(ageOn({ day: 19, month: 11, year: 2013 }, today)).toBe(13);
    expect(ageOn({ day: 1, month: 0, year: 2001 }, today)).toBe(25);
  });
  it('reads a saved date as written, whatever the timezone', () => {
    expect(parseDob('2001-05-01T00:00:00Z')).toEqual({ day: 1, month: 4, year: 2001 });
    expect(parseDob('2001-05-01')).toEqual({ day: 1, month: 4, year: 2001 });
    expect(parseDob(null)).toBeNull();
    expect(parseDob('')).toBeNull();
  });
});

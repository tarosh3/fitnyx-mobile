import { streakLine, weeksAfterTraining } from '../weekStreak';

jest.mock('../data', () => ({ useProgressSummary: () => ({ data: undefined }) }));

it('counts the week a workout just finished in, before the server does', () => {
  expect(weeksAfterTraining(undefined)).toBeUndefined();
  expect(weeksAfterTraining({ current_weeks: 0, best_weeks: 0, this_week: false })).toBe(1);
  expect(weeksAfterTraining({ current_weeks: 3, best_weeks: 5, this_week: false })).toBe(4);
  expect(weeksAfterTraining({ current_weeks: 4, best_weeks: 5, this_week: true })).toBe(4);
});

it('says what keeps it going', () => {
  expect(streakLine({ current_weeks: 3, best_weeks: 5, this_week: false })).toBe('Train by Sunday to make it 4 · Best 5');
  expect(streakLine({ current_weeks: 4, best_weeks: 4, this_week: true })).toBe('This week counts already · Your best yet');
});

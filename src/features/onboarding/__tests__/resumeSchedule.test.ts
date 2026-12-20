import { resumeStepIndex } from '../resumeStep';

const ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 13, 9, 10, 11, 12];

it('returns to the schedule question while it is unanswered', () => {
  expect(ORDER[resumeStepIndex(9, ORDER, false)]).toBe(13);
  expect(ORDER[resumeStepIndex(9, ORDER, true)]).toBe(9);
  expect(ORDER[resumeStepIndex(10, ORDER, false)]).toBe(10);
});

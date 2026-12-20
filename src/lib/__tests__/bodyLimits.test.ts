import { bodyEntryProblem } from '@/src/lib/bodyLimits';

it('says the real limit, in the user’s units', () => {
  expect(bodyEntryProblem({ weight_kg: 999 }, 'kg', 'cm')).toBe('Weight must be between 10 and 500 kg.');
  expect(bodyEntryProblem({ weight_kg: 999 }, 'lbs', 'cm')).toMatch(/1,102 lbs/);
  expect(bodyEntryProblem({ height_cm: 12 }, 'kg', 'ft')).toMatch(/1 ft 8 in/);
  expect(bodyEntryProblem({ measurements: { waist_cm: 5 } }, 'kg', 'cm', { waist_cm: 'Waist' })).toBe('Waist must be between 10 and 250 cm.');
  expect(bodyEntryProblem({ weight_kg: 500, height_cm: 50, measurements: { waist_cm: 80 } }, 'kg', 'cm')).toBeNull();
});

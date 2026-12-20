import { durationOptions, readDays, readDietary, readEquipment, readInjuries, writeInjuries } from '../fitnessProfile';
import { usernameProblem } from '../usernameRules';

it('reads days saved in either case, in week order', () => {
  expect(readDays(['Fri', 'mon', 'monday'])).toEqual(['mon', 'fri']);
  expect(readDays(undefined)).toEqual([]);
});

it('reads onboarding’s equipment and diet answers', () => {
  expect(readEquipment('basic')).toEqual(['bodyweight', 'dumbbells', 'bands']);
  expect(readEquipment('none, dumbbells')).toEqual(['bodyweight', 'dumbbells']);
  expect(readDietary(['veg', 'Vegetarian', 'vegan'])).toEqual(['Vegetarian', 'Vegan']);
});

it('keeps injuries as ids, with the rest as a note', () => {
  expect(readInjuries(['knee_pain', 'Back pain', 'left ankle', 'other'], '')).toEqual({ picked: ['knee_pain', 'back_pain'], note: 'left ankle' });
  expect(writeInjuries(['knee_pain'], ' left ankle ')).toEqual({ injuries: ['knee_pain', 'other'], injuries_other: 'left ankle' });
  expect(writeInjuries([], '')).toEqual({ injuries: ['none'], injuries_other: '' });
});

it('always offers the saved length', () => {
  expect(durationOptions(45)).toHaveLength(6);
  expect(durationOptions(20)).toEqual([15, 20, 30, 45, 60, 75, 90]);
});

it('says what is wrong with a username', () => {
  expect(usernameProblem('ab')).toMatch(/at least 3/);
  expect(usernameProblem('zoe.small')).toBeNull();
  expect(usernameProblem('zoe..s')).toMatch(/two dots/);
  expect(usernameProblem('zoe.')).toMatch(/end with a dot/);
  expect(usernameProblem('zoe small')).toMatch(/only letters/);
});

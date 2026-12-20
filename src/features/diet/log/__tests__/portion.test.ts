import { portionGrams, shownQty, stepQty, typedQty } from '../portion';

it('reads grams from the portion', () => {
  expect(portionGrams('1 katori (150 g)')).toBe(150);
  expect(portionGrams('1 roti (40 g)')).toBe(40);
  expect(portionGrams('Unsure · 1 bowl · 220 g')).toBe(220);
  expect(portionGrams('1 glass (200 ml)')).toBeNull();
  expect(portionGrams('2 eggs')).toBeNull();
  expect(portionGrams('1 plate')).toBeNull();
});

it('steps to the next half', () => {
  expect(stepQty(1, 1)).toBe(1.5);
  expect(stepQty(1.3, 1)).toBe(1.5);
  expect(stepQty(1.3, -1)).toBe(1);
  expect(stepQty(0.5, -1)).toBe(0.5);
  expect(stepQty(20, 1)).toBe(20);
});

it('takes typed portions and grams', () => {
  expect(typedQty('0.75', null)).toBe(0.75);
  expect(typedQty('1,5', null)).toBe(1.5);
  expect(typedQty('100', 150)).toBe(0.667);
  expect(shownQty(typedQty('100', 150)!, 150)).toBe('100');
  expect(typedQty('', null)).toBeNull();
  expect(typedQty('0.', null)).toBeNull();
  expect(typedQty('500', null)).toBe(20);
});

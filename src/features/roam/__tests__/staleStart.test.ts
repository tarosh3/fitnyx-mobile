import { dropStaleStart, type RoamPoint } from '../geo';

const at = (lat: number, t: number): RoamPoint => [lat, 72.87, t, 5, 0] as unknown as RoamPoint;

it('drops a cached first fix far from the real start', () => {
  const real = [at(19.07, 2), at(19.07002, 4), at(19.07004, 6)];
  expect(dropStaleStart([at(19.2, 0), ...real])).toEqual(real);
});

it('keeps a normal start, and a real jump later on', () => {
  const normal = [at(19.07, 0), at(19.07002, 2), at(19.07004, 4)];
  expect(dropStaleStart(normal)).toBe(normal);
  const tunnel = [...Array.from({ length: 30 }, (_, i) => at(19.07 + i * 0.00002, i * 2)), at(19.2, 62)];
  expect(dropStaleStart(tunnel)).toBe(tunnel);
});

import { describe, expect, it } from 'vitest';
import { STAND, SWELL } from '../src/lib/globeCurves';

describe('the two curves (README of handoff v9, section 2)', () => {
  it('give the table, to five places', () => {
    const table: [number, number, number][] = [
      [0.5, 0.00643, 0.00814],
      [1, 0.01238, 0.01217],
      [2, 0.0231, 0.0169],
      [5, 0.04867, 0.02383],
      [8, 0.06804, 0.02755],
      [11.4, 0.0855, 0.0304],
    ];
    for (const [h, stands, moves] of table) {
      expect(Number(STAND(h).toFixed(5)), `stands at ${h} m`).toBe(stands);
      expect(Number(SWELL(h).toFixed(5)), `moves at ${h} m`).toBe(moves);
    }
  });
  it('the old values in the table, for comparison', () => {
    expect([0.5, 1, 2, 5, 8, 11.4].map((h) => Number((0.0075 * h).toFixed(5)))).toEqual([0.00375, 0.0075, 0.015, 0.0375, 0.06, 0.0855]);
    expect([0.5, 1, 2, 5, 8, 11.4].map((h) => Number((0.003 + 0.0024 * h).toFixed(5)))).toEqual([0.0042, 0.0054, 0.0078, 0.015, 0.0222, 0.03036]);
  });
});

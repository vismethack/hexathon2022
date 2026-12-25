import type { WaveStep } from './WaveStep';

/**
 * Where the waves come from. The globe asks only this: for each forecast step, the height, period and direction of
 * travel at the points of level 5. The test sea works this way; real data comes at level 6, through src/data/source.ts.
 */
export interface WaveSource {
  /** Number of forecast steps. */
  readonly steps: number;
  /** Hours between two steps. */
  readonly hours: number;
  /** Number of points per step (the 10,242 points of level 5, in grid order). */
  readonly points: number;
  /** The waves of one step. Land points may be 0. */
  step(s: number): WaveStep;
}


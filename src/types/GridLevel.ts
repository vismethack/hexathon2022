/** One level of the hexagon grid. */
export interface GridLevel {
  /** Number of cells: 10 x 4^n + 2. */
  N: number;
  /** Six corners per cell (pentagons repeat their last corner), x y z each: N x 18 numbers. */
  C: Float32Array;
  /** Up to six neighbors per cell, -1 for none: N x 6. */
  nb: Int32Array;
}

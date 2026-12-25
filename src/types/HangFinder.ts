/**
 * The list of surfaces of a hexagon that touches a larger one, or null for one that touches none: flat, four numbers per
 * entry (cell, how much lower, how far it swings, level), its own surface first, then every surface above it.
 */
export interface HangFinder {
  (lv: number, i: number): number[] | null;
  /** The most entries above a hexagon found so far (the shader has room for 11 above its own). */
  most: number;
  /** How many lists had to be cut off (must stay 0). */
  crowd: number;
}

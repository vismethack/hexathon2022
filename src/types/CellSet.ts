import type { TriSet } from './TriSet';

/** The cells in use for one step and one way of drawing. */
export interface CellSet {
  /** Pairs: slot (cell offset in the corner texture, see cellSlots) and cell (its point). */
  list: Uint32Array;
  /** Per coarse level: 1 for each cell of that level in use. */
  on: Partial<Record<2 | 3 | 4 | 5, Uint8Array>>;
  /** The triangles at sea; the list then only holds the land. */
  tris?: TriSet;
}


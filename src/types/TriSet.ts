/** The triangles in use for one step (globeCells.ts). */
export interface TriSet {
  /** Pairs: size (0 to 5) and number of the triangle in its size. */
  items: Uint32Array;
  /** For each smallest triangle the size of the triangle in use there; 255 on land. */
  size: Uint8Array;
}

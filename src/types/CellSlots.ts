/** Where each level starts in the corner texture (in cells of six corners), and where the triangles start. */
export interface CellSlots {
  level: Record<2 | 3 | 4 | 5 | 6, number>;
  /** Number of hexagons of all levels: the triangles come after them. */
  tri: number;
  /**
   * Address in the corner texture where the triangles of each size start (three corners each, size 5 first). Size 0 has
   * addresses after the end, one per sector of a smallest hexagon: its corners are found through that hexagon.
   */
  triAt: number[];
  /** Corners in the texture. */
  corners: number;
}

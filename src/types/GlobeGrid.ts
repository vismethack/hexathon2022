import type { GridLevel } from './GridLevel';
import type { GridLevelNo } from './GridLevelNo';


/** The hexagon grids of the globe: the points of an icosphere, levels 2 to 6. */
export interface GlobeGrid {
  /** Unit vectors of every point of level 6; a level's points are the first points of the next level. */
  P: Float64Array;
  /** The two points each new point was made between (-1 for the twelve first points): 2 per point. */
  up: Int32Array;
  L: Record<GridLevelNo, GridLevel>;
  /** For each level-6 point: the up to three cells of a coarser level it lies in (more than one on an edge). */
  near: Record<2 | 3 | 4 | 5, Int32Array>;
  /** For each cell of a finer level: the up to three cells of a coarser level it touches. over[fine][coarse]. */
  over: Record<3 | 4 | 5 | 6, Partial<Record<2 | 3 | 4 | 5, Int32Array>>>;
  /** The triangles between the points of level 6: 3 point indices each; their middles are the corners of the hexagons. */
  tris6: Int32Array;
}


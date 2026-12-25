import type { HangFinder } from './HangFinder';

/** One change from a cell set to the next, for the shader. */
export interface GlobeTransition {
  /** The instance list, 6 numbers per cell (globeHang.ts). */
  list: Uint32Array;
  /** All lists, four numbers per entry, for the texture "hang". */
  lists: Float32Array;
  /** The lists after this change: the lists "before" the next one. */
  after: HangFinder;
  most: number;
  crowd: number;
}

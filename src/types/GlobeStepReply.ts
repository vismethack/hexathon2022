import type { SeaField } from './SeaField';

/** One forecast step for one globe, from the worker. */
export interface GlobeStepReply {
  globe: number;
  req: number;
  step: number;
  /** Instance list (globeHang.ts), 6 numbers per cell. */
  list: Uint32Array;
  /** Surface lists for the texture "hang", 4 numbers per entry (globeHang.ts). */
  lists: Float32Array;
  /** The most surfaces above one hexagon, and how many lists were cut off (must be 0). */
  most: number;
  crowd: number;
  H: Float32Array;
  T: Float32Array;
  D: Float32Array;
  F: Float32Array;
  none: Uint8Array;
  sizeBy: number;
  /** The sea as it is drawn (globeField.ts). */
  drawn: SeaField;
  /** Milliseconds to prepare it, and whether the sea state came from the cache. */
  ms: number;
  cached: boolean;
  workerBytes: number;
}

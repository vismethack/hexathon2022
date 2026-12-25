/** Everything one forecast step needs, for every level-6 point. */
export interface SeaState {
  /** Wave height (m). */
  H: Float32Array;
  /** Period (s). */
  T: Float32Array;
  /** Direction of travel, 3 per point. */
  D: Float32Array;
  /** Phase of the wave, one for the whole sea so that neighbours move as one wave. */
  F: Float32Array;
  /** 1 where the model has no waves (a few places, mostly near the poles). */
  none: Uint8Array;
  /** The period is multiplied by this before it chooses a hexagon size (globeSeaState.ts). */
  sizeBy: number;
}

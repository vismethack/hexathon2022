/** The sea as it is drawn, for every level-6 point: smoothed outwards from every larger hexagon in use (globeField.ts). */
export interface SeaField {
  /** Wave height (m) that sets how high a hexagon stands and how far it moves. */
  H: Float32Array;
  /** Phase of the wave. */
  F: Float32Array;
  /** Added to the height (share of the radius): the flat top of a larger hexagon stands higher at its rim. */
  L: Float32Array;
}

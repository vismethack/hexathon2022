/** The land of the globe, per level-6 cell (from land.bin). */
export interface GlobeLand {
  /** 1 = land. */
  land: Uint8Array;
  /** Colour of each land cell, 3 bytes. */
  rgb: Uint8Array;
  /** Height of each land cell, 0..1. */
  el: Float32Array;
}

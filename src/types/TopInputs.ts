/** What the top height of a hexagon needs, the same data the shader reads. */
export interface TopInputs {
  /** Packed cells before and after (globeTextures.pack): 4 numbers per cell. */
  a: Float32Array;
  b: Float32Array;
  /** Cell centres (P) and directions (from paint), 3 per cell. */
  mid: Float64Array | Float32Array;
  dirs: Float32Array;
  /** Shared corner texture (globeTextures.corners), 4 numbers per corner. */
  corners: Float32Array;
  /** 1 for land, per cell (it decides the rim size). */
  land: Uint8Array;
  /** The surface lists (globeHang.transitionList), 4 numbers per entry. */
  lists: Float32Array;
}

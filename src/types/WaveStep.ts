export interface WaveStep {
  /** Significant wave height, metres, one per point (level 5 for the test sea, level 6 for real data). */
  height: Float32Array;
  /** Period, seconds, one per point. */
  period: Float32Array;
  /** Direction of travel as a unit vector tangent to the globe, 3 per point. */
  direction: Float32Array;
  /** 1 where the model has no waves (a few places, mostly near the poles); only with real data. */
  none?: Uint8Array;
}

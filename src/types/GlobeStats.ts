export interface GlobeStats {
  /** Milliseconds of script per drawn frame (the last 300). */
  drawMs: number[];
  /** Milliseconds between frames while the loop runs (the last 300). */
  frameGaps: number[];
  /** Milliseconds the worker needed for each step. */
  stepMs: number[];
  ratio: number;
  cull: number;
  cells: number;
  workerBytes: number;
  /** The most surfaces above one hexagon in any list so far, and how many lists were cut off. */
  mostAbove: number;
  crowd: number;
}

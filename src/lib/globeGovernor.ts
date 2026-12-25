/**
 * Keeps the globe usable on slow devices (P2-006, A4 of P2-007). It looks at the time between frames, 1.5 s at a time.
 * When most frames take longer than 1/40 s, it asks first for fewer pixels (a quarter of a device pixel per CSS pixel
 * at a time, down to half a pixel), then for fewer cells (those behind the edge). When frames take longer than 150 ms,
 * it goes to the lowest level at once (P2-008, A6); if they still take that long at the next measurement, it asks once
 * to stop moving (Time and Motion off). Very slow frames count too; only the first
 * frame after the page was hidden or the globe was off screen is left out, because its gap is the time it was away.
 * A window needs at least two frames, so a device at 1.5 s per frame is judged after two frames, not six.
 */
import type { FrameAction } from '../types/FrameAction';

export const SLOW_FRAME_MS = 25;
export const VERY_SLOW_FRAME_MS = 150;
export const WINDOW_MS = 1500;
export const MIN_RATIO = 0.5;
export const RATIO_STEP = 0.25;
export const FEWER_CELLS = -0.2;

/**
 * A setting only the browser tests use (window.__globeMadeUpFrames): the globe then does not count its real frames,
 * so a test is not changed by the speed of the computer it runs on; the tests of the rule give it made-up frame times.
 */
export const countsRealFrames = (): boolean => !(globalThis as { __globeMadeUpFrames?: boolean }).__globeMadeUpFrames;

export class FrameGovernor {
  private frames = 0;
  private slow = 0;
  private windowMs = 0;
  private skipNext = true;
  private gaveUp = false;

  constructor(
    public ratio: number,
    public cull: number,
  ) {}

  /** The next frame's gap will be the time away (page hidden, globe off screen, loop stopped): leave it out. */
  away(): void {
    this.skipNext = true;
  }

  /** One frame took `gap` ms. Returns what to do; ratio and cull already hold the new values. */
  frame(gap: number): FrameAction {
    if (this.skipNext) {
      this.skipNext = false;
      return 'none';
    }
    this.frames++;
    this.windowMs += gap;
    if (gap > SLOW_FRAME_MS) this.slow++;
    if (this.windowMs < WINDOW_MS || this.frames < 2) return 'none';
    const share = this.slow / this.frames;
    const mean = this.windowMs / this.frames;
    this.frames = 0;
    this.slow = 0;
    this.windowMs = 0;
    if (share <= 0.6) return 'none';
    if (mean > VERY_SLOW_FRAME_MS && (this.ratio > MIN_RATIO || this.cull < FEWER_CELLS)) {
      this.ratio = MIN_RATIO;
      this.cull = FEWER_CELLS;
      return 'lowest';
    }
    if (this.ratio > MIN_RATIO) {
      this.ratio = Math.max(MIN_RATIO, this.ratio - RATIO_STEP);
      return 'fewer-pixels';
    }
    if (this.cull < FEWER_CELLS) {
      this.cull = FEWER_CELLS;
      return 'fewer-cells';
    }
    if (mean > VERY_SLOW_FRAME_MS && !this.gaveUp) {
      this.gaveUp = true;
      return 'stop-moving';
    }
    return 'none';
  }

  /** True once it has asked to stop moving (it asks only once; a visitor may switch movement on again). */
  get stopped(): boolean {
    return this.gaveUp;
  }
}

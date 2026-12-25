/**
 * How the globe's Time moves on (A6 of P2-007; this replaces "about every second" in the README of handoff v7).
 * While Time is on, each forecast step shows for STEP_SECONDS. After the visitor presses Play or switches Time on, the
 * first step comes after FIRST_STEP_SECONDS. Off screen, time stands still; seen again, the step gets its full time.
 */
export const STEP_SECONDS = 8;
export const FIRST_STEP_SECONDS = 1;

/**
 * Milliseconds for a number of seconds. Only the browser tests set `__globeTimeScale` on the window, to run the same
 * clock faster; the page never does.
 */
export function timeMs(seconds: number): number {
  const k = (globalThis as { __globeTimeScale?: unknown }).__globeTimeScale;
  return seconds * 1000 * (typeof k === 'number' && k > 0 ? k : 1);
}

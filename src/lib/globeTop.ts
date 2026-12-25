/**
 * The height of a hexagon's top, the same arithmetic as the vertex shader of handoffs v9 and v14 (globeShaders.ts), for the rule
 * test and other checks. Heights are distances from the centre of the globe; 1 is the surface.
 */
import { GROOVE, RIM, SOFT } from './globeShaders';
import { TILT_SCALE } from './globeCurves';
import type { TopInputs } from '../types/TopInputs';
import type { TopMoment } from '../types/TopMoment';

const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One cell's surface at direction e. */
export function surf(I: TopInputs, i: number, e: number[], m: TopMoment): number {
  const ax = I.a[i * 4]!, ay = I.a[i * 4 + 1]!, aw = I.a[i * 4 + 3]!;
  const bx = I.b[i * 4]!, by = I.b[i * 4 + 1]!, bw = I.b[i * 4 + 3]!;
  const am = (aw + (bw - aw) * m.mix) * m.motion;
  const w = ay + (by - ay) * m.mix - m.time;
  let r = 1 + ax + (bx - ax) * m.mix + am * Math.sin(w);
  if (m.rock > 0) {
    const d = (e[0]! - I.mid[i * 3]!) * I.dirs[i * 3]! + (e[1]! - I.mid[i * 3 + 1]!) * I.dirs[i * 3 + 1]! + (e[2]! - I.mid[i * 3 + 2]!) * I.dirs[i * 3 + 2]!;
    r += ((m.rock * am * am) / TILT_SCALE) * Math.cos(w) * 28 * d;
  }
  return r;
}

/**
 * The height from a list reference: its own flat top (its middle looks along nn), or the soft minimum of its list. Also
 * how far below the lip.
 */
export function low(I: TopInputs, h: number, e: number[], nn: number[], m: TopMoment): { r: number; sunk: number } {
  const n = h & 15, p = h >>> 4;
  if (!n) return { r: surf(I, p, e, m) / dot(e, nn), sunk: 0 };
  const v: number[] = [];
  let mn = 9, lip = 9;
  for (let j = 0; j < n; j++) {
    const o = (p + j) * 4;
    const i = I.lists[o]!;
    const x = surf(I, i, e, m) / dot(e, [I.mid[i * 3]!, I.mid[i * 3 + 1]!, I.mid[i * 3 + 2]!]) - I.lists[o + 1]!;
    v.push(x);
    mn = Math.min(mn, x);
    if (j > 0) lip = Math.min(lip, x);
  }
  let s = 0;
  for (const x of v) s += Math.exp((mn - x) / SOFT);
  const t = mn - SOFT * Math.log(s);
  return { r: t, sunk: lip - t };
}

/** How much of a cell's rim is drawn (1 full, less while it shrinks or grows) at a moment. */
export function keepOf(mode: number, mix: number): number {
  const turn = smooth(0.2, 0.7, mix);
  if (mix >= 1 && (mode === 1 || mode === 3)) return 0;
  return mode === 1 ? 1 - turn : mode === 2 ? turn : mode === 3 ? 1 - (mix >= 0.72 ? 1 : 0) : mode === 4 ? (mix >= 0.2 ? 1 : 0) : 1;
}

/** Is the entry drawn at this moment? Leaving cells are gone once the change is over. */
export const drawnAt = (mode: number, mix: number) => !(mix >= 1 && (mode === 1 || mode === 3));

/** Centre normal of an entry and its corner directions (six, pentagons repeat one). */
export function shape(I: Pick<TopInputs, 'corners'>, slot6: number): { n: number[]; c: number[][] } {
  const c: number[][] = [];
  const n = [0, 0, 0];
  for (let j = 0; j < 6; j++) {
    const o = (slot6 + j) * 4;
    const v = [I.corners[o]!, I.corners[o + 1]!, I.corners[o + 2]!];
    c.push(v);
    n[0]! += v[0]!;
    n[1]! += v[1]!;
    n[2]! += v[2]!;
  }
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return { n: n.map((v) => v / l), c };
}

/** How far out the corners of a cell are drawn (the gap between hexagons), for a cell of radius R; and where its bevel starts. */
export function rimOf(R: number, land: boolean, bevel: number, keep: number): { full: number; inner: number } {
  const full = (land ? 0.985 : Math.max(RIM, 1 - GROOVE / R)) * keep;
  return { full, inner: full - (bevel * keep) / (R * 0.866) };
}

/**
 * Height of an entry's top at direction e, without the bevel; entry words: point, w0, before, after, both. `tri` is the
 * middle of a triangle (its point is one of its corners); a hexagon needs none.
 */
export function topAt(I: TopInputs, entry: Uint32Array, at: number, e: number[], m: TopMoment, tri?: number[]): number {
  const o = entry[at]! * 3;
  const nn = tri ?? [I.mid[o]!, I.mid[o + 1]!, I.mid[o + 2]!];
  const w0 = entry[at + 1]!, hA = entry[at + 2]!, hB = entry[at + 3]!, hU = entry[at + 4]!;
  const mode = (w0 >>> 20) & 7;
  const mx = m.mix;
  let r: number;
  if (mx >= 1) r = low(I, hB, e, nn, m).r;
  else {
    const U = low(I, hU, e, nn, m).r;
    const x = mode === 2 || mode === 4 ? U - 0.045 * (1 - smooth(0, 0.2, mx)) : (() => {
      const A = low(I, hA, e, nn, m).r;
      return A + (U - A) * smooth(0, 0.2, mx);
    })();
    r = mode === 1 || mode === 3 ? x : x + (low(I, hB, e, nn, m).r - x) * smooth(0.7, 1, mx);
  }
  return r;
}

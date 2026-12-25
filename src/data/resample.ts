/**
 * From ECMWF's 0.25 degree grid to the hexagons of the globe. Every smallest sea hexagon (level 6, about 120 km across)
 * takes the mean of the grid points inside it. Hexagons where the model has no waves at all (a few places, mostly near the poles)
 * stay empty; nothing is filled in.
 */
import { N6 } from '../lib/globeGrid';
import type { GribField } from './grib';
import type { SeaFrame } from './frame';

/** Radius of the circle that stands for a hexagon, degrees. */
const RADIUS = 0.55;
const RAD = Math.PI / 180;

/** For each sea hexagon, which grid points it takes: at[k]..at[k + 1] in `points`. */
export interface Sampler {
  at: Uint32Array;
  points: Uint32Array;
}

/** `P`: the level-6 points (x: lon 0 on the equator, y: north, z: minus east). */
export function buildSampler(P: ArrayLike<number>, land: Uint8Array, grid: Pick<GribField, 'ni' | 'nj' | 'lon0' | 'step'>): Sampler {
  const { ni, nj, lon0, step } = grid;
  const at: number[] = [0], points: number[] = [];
  const near = Math.cos(RADIUS * RAD);
  for (let i = 0; i < N6; i++) {
    if (land[i]) continue;
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    const lat = Math.asin(Math.max(-1, Math.min(1, y))) / RAD, lon = Math.atan2(-z, x) / RAD;
    const r0 = Math.max(0, Math.ceil((90 - lat - RADIUS) / step)), r1 = Math.min(nj - 1, Math.floor((90 - lat + RADIUS) / step));
    for (let r = r0; r <= r1; r++) {
      const la = (90 - r * step) * RAD, c = Math.max(1e-6, Math.cos(la)), s = Math.sin(la);
      // Near the poles the columns crowd together: skip some, so that every point stands for about the same area.
      const skip = Math.max(1, Math.round(1 / c));
      const half = Math.min(ni / 2, Math.ceil(RADIUS / step / c) + skip);
      const mid = Math.round((lon - lon0) / step);
      for (let q = -half; q < half + 1; q += skip) {
        const col = (((mid + q) % ni) + ni) % ni;
        const lo = (lon0 + col * step) * RAD;
        if (x * c * Math.cos(lo) + y * s - z * c * Math.sin(lo) >= near) points.push(r * ni + col);
      }
    }
    at.push(points.length);
  }
  return { at: new Uint32Array(at), points: new Uint32Array(points) };
}

/** Height (m), period (s) and the direction the waves come from (degrees) on the hexagons; energy weighs the last two. */
export function resample(s: Sampler, height: Float32Array, period: Float32Array, from: Float32Array): SeaFrame {
  const n = s.at.length - 1;
  const f: SeaFrame = { height: new Float32Array(n).fill(NaN), period: new Float32Array(n).fill(NaN), from: new Float32Array(n).fill(NaN) };
  for (let k = 0; k < n; k++) {
    let c = 0, h = 0, w = 0, t = 0, e = 0, no = 0;
    for (let j = s.at[k]!; j < s.at[k + 1]!; j++) {
      const p = s.points[j]!;
      const H = height[p]!, T = period[p]!, D = from[p]!;
      if (!(H >= 0) || !(T > 0) || D !== D) continue;
      const q = H * H + 1e-6;
      c++;
      h += H;
      w += q;
      t += q * T;
      e += q * Math.sin(D * RAD);
      no += q * Math.cos(D * RAD);
    }
    if (!c) continue;
    f.height[k] = h / c;
    f.period[k] = t / w;
    f.from[k] = (Math.atan2(e, no) / RAD + 360) % 360;
  }
  return f;
}

/**
 * The hexagon grids of the globe (handoff v7, engine.js: buildGrid). The grids are the points of an icosphere; each
 * point is the centre of one cell, whose corners are the centres of the triangles around the point. Level n has
 * 10 x 4^n + 2 cells, and the points of a level are the first points of the next one, in the same order.
 * Plain TypeScript, no DOM: it runs in the worker and in the unit tests.
 */
import type { GlobeGrid } from '../types/GlobeGrid';
import type { GridLevel } from '../types/GridLevel';
import type { GridLevelNo } from '../types/GridLevelNo';

export const LEVELS: GridLevelNo[] = [2, 3, 4, 5, 6];
export const cellCount = (n: number) => 10 * Math.pow(4, n) + 2;
export const N6 = cellCount(6);
export const N5 = cellCount(5);

export function buildGrid(): GlobeGrid {
  const P = new Float64Array(N6 * 3);
  const up = new Int32Array(N6 * 2).fill(-1);
  let n = 0;
  const add = (x: number, y: number, z: number) => {
    const l = Math.hypot(x, y, z);
    P[n * 3] = x / l;
    P[n * 3 + 1] = y / l;
    P[n * 3 + 2] = z / l;
    return n++;
  };
  // The icosahedron.
  add(0, 1, 0);
  const la = Math.atan(0.5);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 5; i++) {
      const a = ((i + r / 2) * 2 * Math.PI) / 5 + 0.32;
      const y = r ? -la : la;
      add(Math.cos(y) * Math.cos(a), Math.sin(y), -Math.cos(y) * Math.sin(a));
    }
  add(0, -1, 0);
  let F: ArrayLike<number> & { length: number } = [];
  const F0: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % 5);
    const c = 6 + i;
    const d = 6 + ((i + 1) % 5);
    F0.push(0, a, b, a, c, b, b, c, d, 11, d, c);
  }
  F = F0;
  const L = {} as Record<GridLevelNo, GridLevel>;

  /** Cells of one level from its triangles: corners in order around each point, and the neighbours. */
  const finish = (lv: GridLevelNo, F: ArrayLike<number>) => {
    const N = cellCount(lv);
    const T = F.length / 3;
    const cen = new Float32Array(T * 3);
    const start = new Int32Array(N + 1);
    for (let t = 0; t < T; t++) {
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 3; k++) {
        const v = F[t * 3 + k]!;
        x += P[v * 3]!;
        y += P[v * 3 + 1]!;
        z += P[v * 3 + 2]!;
        start[v + 1]!++;
      }
      const l = Math.hypot(x, y, z);
      cen[t * 3] = x / l;
      cen[t * 3 + 1] = y / l;
      cen[t * 3 + 2] = z / l;
    }
    for (let i = 0; i < N; i++) start[i + 1]! += start[i]!;
    const fill = start.slice();
    const of = new Int32Array(T * 3);
    for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) of[fill[F[t * 3 + k]!]!++] = t;
    const C = new Float32Array(N * 18);
    const nb = new Int32Array(N * 6).fill(-1);
    for (let v = 0; v < N; v++) {
      const s = start[v]!;
      const m = start[v + 1]! - s;
      let t = of[s]!;
      for (let k = 0; k < m; k++) {
        C.set(cen.subarray(t * 3, t * 3 + 3), (v * 6 + k) * 3);
        let q = 0;
        while (F[t * 3 + q] !== v) q++;
        const nx = F[t * 3 + ((q + 2) % 3)]!;
        nb[v * 6 + k] = nx;
        for (let j = s; j < s + m; j++) {
          const u = of[j]!;
          let p = 0;
          while (F[u * 3 + p] !== v) p++;
          if (F[u * 3 + ((p + 1) % 3)] === nx) {
            t = u;
            break;
          }
        }
      }
      for (let k = m; k < 6; k++) C.set(C.subarray((v * 6 + m - 1) * 3, (v * 6 + m) * 3), (v * 6 + k) * 3);
    }
    L[lv] = { N, C, nb };
  };

  for (let lv = 1; lv <= 6; lv++) {
    const mid = new Map<number, number>();
    const G = new Int32Array(F.length * 4);
    let g = 0;
    const m = (a: number, b: number) => {
      const k = a < b ? a * 50000 + b : b * 50000 + a;
      let v = mid.get(k);
      if (v === undefined) {
        v = add(P[a * 3]! + P[b * 3]!, P[a * 3 + 1]! + P[b * 3 + 1]!, P[a * 3 + 2]! + P[b * 3 + 2]!);
        up[v * 2] = a;
        up[v * 2 + 1] = b;
        mid.set(k, v);
      }
      return v;
    };
    for (let t = 0; t < F.length; t += 3) {
      const a = F[t]!, b = F[t + 1]!, c = F[t + 2]!;
      const x = m(a, b), y = m(b, c), z = m(c, a);
      G[g++] = a; G[g++] = x; G[g++] = z;
      G[g++] = x; G[g++] = b; G[g++] = y;
      G[g++] = z; G[g++] = y; G[g++] = c;
      G[g++] = x; G[g++] = y; G[g++] = z;
    }
    F = G;
    if (lv >= 2) finish(lv as GridLevelNo, F);
  }

  // Which cells of a coarser level does a point lie in? Points on an edge lie in two or three.
  const near = {} as GlobeGrid['near'];
  for (const lv of [2, 3, 4, 5] as const) {
    const N = cellCount(lv);
    const S = Math.sqrt((4 * Math.PI) / N);
    const O = new Int32Array(N6 * 3).fill(-1);
    for (let i = 0; i < N; i++) O[i * 3] = i;
    const d = (i: number, c: number) => Math.hypot(P[i * 3]! - P[c * 3]!, P[i * 3 + 1]! - P[c * 3 + 1]!, P[i * 3 + 2]! - P[c * 3 + 2]!);
    for (let i = N; i < N6; i++) {
      const s = new Set<number>();
      for (const u of [up[i * 2]!, up[i * 2 + 1]!]) for (let k = 0; k < 3; k++) if (O[u * 3 + k]! >= 0) s.add(O[u * 3 + k]!);
      const q = [...s].map((c) => [d(i, c), c] as [number, number]).sort((a, b) => a[0] - b[0]);
      let k = 0;
      for (const [e, c] of q) if (k < 3 && e - q[0]![0] < S * 0.045) O[i * 3 + k++] = c;
    }
    near[lv] = O;
  }

  // Which cells of each larger level does a cell touch? At most three: the cells under its corners and its centre.
  const over = {} as GlobeGrid['over'];
  for (const lv of [3, 4, 5, 6] as const) {
    over[lv] = {};
    const n = cellCount(lv);
    const C = L[lv].C;
    for (const l of LEVELS) {
      if (l >= lv) break;
      const O = new Int32Array(n * 3).fill(-1);
      const Q = near[l as 2 | 3 | 4 | 5];
      const nb = L[l].nb;
      for (let i = 0; i < n; i++) {
        let k = 0;
        for (let c = 0; c < 7; c++) {
          let x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
          if (c < 6) {
            const o = (i * 6 + c) * 3;
            x += (C[o]! - x) * 0.94;
            y += (C[o + 1]! - y) * 0.94;
            z += (C[o + 2]! - z) * 0.94;
          }
          const a = Q[i * 3]!;
          let b = a;
          let dd = P[a * 3]! * x + P[a * 3 + 1]! * y + P[a * 3 + 2]! * z;
          for (let q = 0; q < 6; q++) {
            const j = nb[a * 6 + q]!;
            if (j < 0) continue;
            const e = P[j * 3]! * x + P[j * 3 + 1]! * y + P[j * 3 + 2]! * z;
            if (e > dd) {
              dd = e;
              b = j;
            }
          }
          if (O[i * 3] !== b && O[i * 3 + 1] !== b && O[i * 3 + 2] !== b && k < 3) O[i * 3 + k++] = b;
        }
      }
      over[lv][l as 2 | 3 | 4 | 5] = O;
    }
  }
  return { P, up, L, near, over, tris6: F as Int32Array };
}

/** The point of a level nearest to direction (x, y, z), by walking over neighbours from a starting point. */
export function nearestCell(g: GlobeGrid, lv: GridLevelNo, x: number, y: number, z: number, start = 0): number {
  const P = g.P;
  const nb = g.L[lv].nb;
  let i = start;
  let b = P[i * 3]! * x + P[i * 3 + 1]! * y + P[i * 3 + 2]! * z;
  for (;;) {
    let n = i;
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k]!;
      if (j < 0) continue;
      const d = P[j * 3]! * x + P[j * 3 + 1]! * y + P[j * 3 + 2]! * z;
      if (d > b) {
        b = d;
        n = j;
      }
    }
    if (n === i) return i;
    i = n;
  }
}

/** The level-6 cell under a direction: the nearest level-5 point, then the nearest of it and its level-6 neighbours. */
export function cellAt(g: GlobeGrid, v: [number, number, number], start = 0): number {
  const i = nearestCell(g, 5, v[0], v[1], v[2], start);
  const P = g.P;
  const nb = g.L[6].nb;
  let n = i;
  let d = -1;
  for (const j of [i, ...nb.subarray(i * 6, i * 6 + 6)]) {
    if (j < 0) continue;
    const q = P[j * 3]! * v[0] + P[j * 3 + 1]! * v[1] + P[j * 3 + 2]! * v[2];
    if (q > d) {
      d = q;
      n = j;
    }
  }
  return n;
}

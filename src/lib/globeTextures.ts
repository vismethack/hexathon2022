/** The data textures of the globe (handoff v7, engine.js: pack, paint and the corner texture). 256 cells per row. */
import { LEVELS, N6 } from './globeGrid';
import { TRI_SIZES, type GlobeTriangles } from './globeTriangles';
import { BEVEL, FLAT_STAND, FLAT_SWELL, LAND_BASE, STAND, SWELL } from './globeCurves';
import type { CellSlots } from '../types/CellSlots';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { GlobeLand } from '../types/GlobeLand';
import type { GlobeLook } from '../types/GlobeLook';
import type { SeaField } from '../types/SeaField';
import type { SeaState } from '../types/SeaState';

export const ROW = 256;
export const ROWS = Math.ceil(N6 / ROW);
export const CORNER_ROW = 1024;
/** The colour of sea without wave data: pale and cool, unlike any water or land. */
const NO_DATA = [0.3, 0.38, 0.44];

/** Corners of every hexagon of every level and of the triangles from size 1, one RGBA texel each (alpha: the bevel). Built once. */
export function cornerTexture(g: GlobeGrid, slots: CellSlots, tri: GlobeTriangles): { data: Float32Array; width: number; height: number } {
  const height = Math.ceil(slots.corners / CORNER_ROW);
  const C = new Float32Array(CORNER_ROW * height * 4);
  for (const v of LEVELS) {
    const S = g.L[v].C;
    const o = slots.level[v] * 6;
    for (let i = 0; i < S.length / 3; i++) {
      C[(o + i) * 4] = S[i * 3]!;
      C[(o + i) * 4 + 1] = S[i * 3 + 1]!;
      C[(o + i) * 4 + 2] = S[i * 3 + 2]!;
      C[(o + i) * 4 + 3] = BEVEL[v];
    }
  }
  for (let k = 1; k <= TRI_SIZES; k++) {
    const S = tri.corners[k]!;
    const o = slots.triAt[k]!;
    for (let i = 0; i < S.length / 3; i++) {
      for (let c = 0; c < 3; c++) C[(o + i) * 4 + c] = S[i * 3 + c]!;
      C[(o + i) * 4 + 3] = BEVEL[(7 - k) as 2 | 3 | 4 | 5 | 6];
    }
  }
  return { data: C, width: CORNER_ROW, height };
}

/** Cell centres, for the rocking boats. */
export function midTexture(g: GlobeGrid): Float32Array {
  const ce = new Float32Array(ROW * ROWS * 4);
  for (let i = 0; i < N6; i++) for (let c = 0; c < 3; c++) ce[i * 4 + c] = g.P[i * 3 + c]!;
  return ce;
}

/** Per cell: height above the surface, phase, (free), amplitude of the motion (the two curves of handoff v9). */
export function pack(f: SeaField, l: GlobeLand, look: GlobeLook, none?: Uint8Array): Float32Array {
  const A = new Float32Array(ROW * ROWS * 4);
  for (let i = 0; i < N6; i++) {
    if (l.land[i]) {
      A[i * 4] = LAND_BASE + 0.075 * Math.pow(l.el[i]!, 0.8);
      continue;
    }
    // Sea without data lies flat and still.
    if (none?.[i]) {
      A[i * 4] = FLAT_STAND;
      A[i * 4 + 1] = f.F[i]!;
      continue;
    }
    const h = f.H[i]!;
    A[i * 4] = (look.rise ? STAND(h) : FLAT_STAND) + f.L[i]!;
    A[i * 4 + 1] = f.F[i]!;
    A[i * 4 + 3] = look.rise ? SWELL(h) : FLAT_SWELL;
  }
  return A;
}

/** Colours (alpha 1 = land) and wave directions. */
export function paint(st: SeaState, l: GlobeLand, look: GlobeLook): [Float32Array, Float32Array] {
  const C = new Float32Array(ROW * ROWS * 4);
  const D = new Float32Array(ROW * ROWS * 4);
  const lin = (v: number) => Math.pow(v / 255, 2.2);
  for (let i = 0; i < N6; i++) {
    const q = i * 4;
    if (l.land[i]) {
      for (let c = 0; c < 3; c++) C[q + c] = 1.45 * lin(l.rgb[i * 3 + c]!) + 0.006;
      C[q + 3] = 1;
      continue;
    }
    if (st.none[i]) {
      C.set(NO_DATA, q);
      continue;
    }
    const t = Math.min(1, st.T[i]! / 18);
    // Long periods only a touch bluer, so large hexagons do not look like another material (handoff v14).
    let r = 0.012 + 0.001 * t, g = 0.084 - 0.012 * t, b = 0.155 + 0.008 * t;
    const over = look.color === 'height' ? st.H[i]! >= look.limit : look.color === 'period' ? st.T[i]! >= look.limit : false;
    if (over) [r, g, b] = [0.95, 0.3, 0.045];
    C[q] = r;
    C[q + 1] = g;
    C[q + 2] = b;
    D[q] = st.D[i * 3]!;
    D[q + 1] = st.D[i * 3 + 1]!;
    D[q + 2] = st.D[i * 3 + 2]!;
  }
  return [C, D];
}

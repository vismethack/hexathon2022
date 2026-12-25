/**
 * Smooth water around larger hexagons (handoff v14). A larger hexagon is flat and moves as one piece, so its rim differs
 * from the sea right beside it. Here the smaller hexagons around it start with its height and its movement, and go over
 * to their own with the distance. The phase goes over in the same way, so the waves run on through the edge.
 *
 * Coarse levels first: a level-3 hexagon beside a level-2 one is smoothed itself before it passes its height on.
 * Points below a larger hexagon take its values, so a hexagon that grows or shrinks during a change starts level with it.
 * The sea state itself (what a visitor reads, and the colours) stays as it is.
 */
import { N6 } from './globeGrid';
import { BENT, BEVEL, GAP } from './globeCurves';
import { COARSE, touchesLarger } from './globeCells';
import { middleOf, TRI_SIZES, type GlobeTriangles } from './globeTriangles';
import type { TriSet } from '../types/TriSet';
import type { CellSet } from '../types/CellSet';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { SeaField } from '../types/SeaField';
import type { SeaState } from '../types/SeaState';

/** How far a hexagon of a level reaches out over the smaller ones (share of the radius, from its edge). */
export const REACH: Record<2 | 3 | 4 | 5, number> = { 2: 0.17, 3: 0.1, 4: 0.062, 5: 0.045 };
/** The first rings of water along land take less of it, so the coast stays calm. */
const COAST = [0, 0.35, 0.65, 0.88];

const coasts = new WeakMap<Uint8Array, Float32Array>();
/** 0 on land, less than 1 in the three rings of water beside it, 1 elsewhere. */
function coastOf(g: GlobeGrid, land: Uint8Array): Float32Array {
  const hit = coasts.get(land);
  if (hit) return hit;
  const c = new Float32Array(N6).fill(1), nb = g.L[6].nb;
  let ring: number[] = [];
  for (let i = 0; i < N6; i++)
    if (land[i]) {
      c[i] = 0;
      ring.push(i);
    }
  for (let r = 1; r < COAST.length; r++) {
    const next: number[] = [];
    for (const i of ring)
      for (let k = 0; k < 6; k++) {
        const j = nb[i * 6 + k]!;
        if (j < 0 || c[j] !== 1) continue;
        c[j] = COAST[r]!;
        next.push(j);
      }
    ring = next;
  }
  coasts.set(land, c);
  return c;
}

/** The larger cells of one size: flat plates that the sea around them has to meet. */
interface Plates {
  reach: number;
  sides: 6 | 3;
  corners: Float32Array;
  /** The point whose waves it shows, its middle, how far the water beside it lies below its top, and its first corner. */
  all: { c: number; x: number; y: number; z: number; lip: number; corner: number }[];
}

function* hexagonPlates(g: GlobeGrid, on: CellSet['on']): Generator<Plates> {
  for (const lv of COARSE) {
    const o = on[lv];
    if (!o) continue;
    const all: Plates['all'] = [], foot = BEVEL[lv] + GAP;
    for (let c = 0; c < o.length; c++)
      // The foot of its bevel, where the water beside it starts (the same drop as in the lists of globeHang.ts).
      if (o[c]) all.push({ c, x: g.P[c * 3]!, y: g.P[c * 3 + 1]!, z: g.P[c * 3 + 2]!, lip: foot + (touchesLarger(g, c, lv, on) ? BENT[lv] : 0), corner: c * 6 });
    yield { reach: REACH[lv], sides: 6, corners: g.L[lv].C, all };
  }
}

/** Triangles from size 2 on, as large as hexagons of level 5 and more. They never overlap, so none is bent. */
function* trianglePlates(g: GlobeGrid, set: TriSet, grid: GlobeTriangles): Generator<Plates> {
  for (let k = TRI_SIZES; k >= 2; k--) {
    const lv = (7 - k) as 2 | 3 | 4 | 5, C = grid.corners[k]!;
    const all: Plates['all'] = [];
    for (let q = 0; q < set.items.length; q += 2) {
      if (set.items[q] !== k) continue;
      const t = set.items[q + 1]!, o = t * 9;
      const x = C[o]! + C[o + 3]! + C[o + 6]!, y = C[o + 1]! + C[o + 4]! + C[o + 7]!, z = C[o + 2]! + C[o + 5]! + C[o + 8]!, l = Math.hypot(x, y, z);
      all.push({ c: Math.floor(grid.sector[middleOf(k, t)]! / 6), x: x / l, y: y / l, z: z / l, lip: BEVEL[lv] + GAP, corner: t * 3 });
    }
    yield { reach: REACH[lv], sides: 3, corners: C, all };
  }
}

export function seaField(g: GlobeGrid, land: Uint8Array, st: SeaState, on: CellSet['on'], tris?: { set: TriSet; grid: GlobeTriangles }): SeaField {
  const P = g.P, nb = g.L[6].nb, coast = coastOf(g, land);
  const H = st.H.slice(), F = st.F.slice(), L = new Float32Array(N6);
  // Sums of the larger hexagons' values around each point; its own value weighs 1.
  const w = new Float32Array(N6), sH = new Float64Array(N6), sF = new Float64Array(N6), sL = new Float64Array(N6);
  /** Points that are a hexagon in use of a level already done: their values stand. */
  const done = new Uint8Array(N6);
  const settle = (i: number) => {
    if (!w[i]) return;
    const q = 1 / (1 + w[i]!);
    H[i] = (H[i]! + sH[i]!) * q;
    F[i] = (F[i]! + sF[i]!) * q;
    L[i] = sL[i]! * q;
  };
  const stamp = new Int32Array(N6).fill(-1);
  const m = new Float64Array(18);
  let queue: number[] = [];
  let mark = 0;
  for (const plates of tris ? trianglePlates(g, tris.set, tris.grid) : hexagonPlates(g, on)) {
    for (const { c } of plates.all) {
      settle(c);
      done[c] = 1;
    }
    const { reach } = plates;
    for (const { c, x, y, z, lip, corner } of plates.all) {
      // The edges as planes through the centre of the globe, facing outwards.
      m.fill(0);
      let inner = 9;
      const C = plates.corners, n = plates.sides;
      for (let k = 0; k < n; k++) {
        const a = (corner + k) * 3, b = (corner + ((k + 1) % n)) * 3;
        let nx = C[a + 1]! * C[b + 2]! - C[a + 2]! * C[b + 1]!, ny = C[a + 2]! * C[b]! - C[a]! * C[b + 2]!, nz = C[a]! * C[b + 1]! - C[a + 1]! * C[b]!;
        const l = Math.hypot(nx, ny, nz);
        // A pentagon repeats a corner: that edge has no length and does not count.
        const s = l < 1e-9 ? 0 : (nx * x + ny * y + nz * z > 0 ? -1 : 1) / l;
        nx *= s;
        ny *= s;
        nz *= s;
        m[k * 3] = nx;
        m[k * 3 + 1] = ny;
        m[k * 3 + 2] = nz;
        if (s) inner = Math.min(inner, -(nx * x + ny * y + nz * z));
      }
      mark++;
      queue = [c];
      stamp[c] = mark;
      for (let q = 0; q < queue.length; q++) {
        const i = queue[q]!;
        const px = P[i * 3]!, py = P[i * 3 + 1]!, pz = P[i * 3 + 2]!;
        let d = -9;
        for (let k = 0; k < 6; k++) if (m[k * 3] || m[k * 3 + 1] || m[k * 3 + 2]) d = Math.max(d, m[k * 3]! * px + m[k * 3 + 1]! * py + m[k * 3 + 2]! * pz);
        if (d >= reach) continue;
        for (let k = 0; k < 6; k++) {
          const j = nb[i * 6 + k]!;
          if (j < 0 || land[j] || stamp[j] === mark) continue;
          stamp[j] = mark;
          queue.push(j);
        }
        if (done[i]) continue;
        const u = Math.max(0, d) / reach;
        const s = (1 - u * u * (3 - 2 * u)) * (d > 0 ? coast[i]! : 1);
        // As a share s of the whole: 1 leaves nothing of its own.
        const e = s / (1 - s + 1e-4);
        // The flat top at this place, or at the rim below it.
        const away = Math.acos(Math.min(1, px * x + py * y + pz * z)) * (d > 0 ? inner / (inner + d) : 1);
        w[i]! += e;
        sH[i]! += e * H[c]!;
        sF[i]! += e * F[c]!;
        sL[i]! += e * (L[c]! + 1 / Math.cos(away) - 1 - lip);
      }
    }
  }
  for (let i = 0; i < N6; i++) if (!done[i] && !land[i]) settle(i);
  return { H, F, L };
}

/**
 * The triangles of the globe, in six sizes that fit into each other and onto the hexagons.
 *
 * The smallest triangle (size 0) is a sixth of a smallest hexagon: its middle and two corners next to each other. So the
 * triangles follow the edges of the land hexagons exactly. Four triangles make one of the next size, up to size 5
 * (1,024 of the smallest, about 2,000 km along an edge). Unlike hexagons they fit without any overlap.
 *
 * How they are found: all middles and corners of the hexagons form a triangle grid of their own. On the flat faces of
 * the icosahedron its points have whole-number coordinates that add up to 192. 60 large triangles, each from one of the
 * twelve first points to the middles of two faces beside it, are halved six times in those whole numbers.
 * Triangle t of a size holds the triangles 4t to 4t + 3 of the size below; the last of the four is the middle one.
 */
import { N6 } from './globeGrid';
import type { GlobeGrid } from '../types/GlobeGrid';

export const TRI_SIZES = 5;
/** Number of triangles of a size. */
export const triCount = (k: number) => 60 * 4 ** (6 - k);
export const T0 = triCount(0);

export interface GlobeTriangles {
  /** For each smallest triangle its hexagon and the sector of it: hexagon x 6 + sector (between corner s and s + 1). */
  sector: Int32Array;
  /** Per size 1 to 5: three corners of every triangle, x y z each. Size 0 is left empty (see `sector`). */
  corners: Float32Array[];
}

const FACE = 4096, SPAN = 193;

export function buildTriangles(g: GlobeGrid): GlobeTriangles {
  const P = g.P, F = g.tris6, nb = g.L[6].nb;
  // Whole-number places of the level-6 triangles on one face, in the order in which globeGrid.ts splits them.
  let B = [64, 0, 0, 0, 64, 0, 0, 0, 64];
  for (let lv = 0; lv < 6; lv++) {
    const n: number[] = [];
    for (let t = 0; t < B.length; t += 9) {
      const a = B.slice(t, t + 3), b = B.slice(t + 3, t + 6), c = B.slice(t + 6, t + 9);
      const m = (p: number[], q: number[]) => p.map((v, i) => (v + q[i]!) / 2);
      const x = lv < 6 ? m(a, b) : a, y = m(b, c), z = m(c, a);
      n.push(...a, ...x, ...z, ...x, ...b, ...y, ...z, ...y, ...c, ...x, ...y, ...z);
    }
    B = n;
  }
  // The point at every place of every face: below N6 the middle of a hexagon, from N6 on a corner (triangle of level 6).
  const at = new Int32Array(20 * SPAN * SPAN).fill(-1);
  const face: number[][] = [];
  for (let f = 0; f < 20; f++) {
    const whose = [0, 0, 0];
    for (let q = 0; q < FACE; q++) {
      const t = f * FACE + q;
      let sa = 0, sb = 0;
      for (let j = 0; j < 3; j++) {
        const a = B[q * 9 + j * 3]!, b = B[q * 9 + j * 3 + 1]!;
        sa += a;
        sb += b;
        at[(f * SPAN + a * 3) * SPAN + b * 3] = F[t * 3 + j]!;
        if (a === 64) whose[0] = F[t * 3 + j]!;
        else if (b === 64) whose[1] = F[t * 3 + j]!;
        else if (a + b === 0) whose[2] = F[t * 3 + j]!;
      }
      at[(f * SPAN + sa) * SPAN + sb] = N6 + t;
    }
    face.push(whose);
  }
  /** The point with coordinates a at point A, b at point B and the rest at the third point of face f. */
  const point = (f: number, A: number, Bp: number, a: number, b: number) => {
    const w = face[f]!;
    const v = w.map((p) => (p === A ? a : p === Bp ? b : 192 - a - b));
    const id = at[(f * SPAN + v[0]!) * SPAN + v[1]!]!;
    if (id < 0) throw new Error('Triangles: a place on the globe has no point');
    return id;
  };

  // Corners of the triangles of each size as points; places are (a, b) beside the edge from A to B of two faces.
  interface Base { f: number; f2: number; A: number; B: number; at: number[] }
  const base: Base[] = [];
  for (let f = 0; f < 20; f++)
    for (let e = 0; e < 3; e++) {
      const A = face[f]![e]!, Bp = face[f]![(e + 1) % 3]!;
      const f2 = face.findIndex((w, i) => i !== f && w.includes(A) && w.includes(Bp));
      if (f > f2) continue;
      // The middle of face f, and that of the face over the edge in the coordinates of f (its third one is negative).
      base.push({ f, f2, A, B: Bp, at: [192, 0, 64, 64, 128, 128] }, { f, f2, A, B: Bp, at: [0, 192, 128, 128, 64, 64] });
    }
  const sector = new Int32Array(T0);
  const corners: Float32Array[] = [new Float32Array(0)];
  const place = (id: number, out: Float32Array, o: number) => {
    let x = 0, y = 0, z = 0;
    if (id < N6) [x, y, z] = [P[id * 3]!, P[id * 3 + 1]!, P[id * 3 + 2]!];
    else
      for (let j = 0; j < 3; j++) {
        const v = F[(id - N6) * 3 + j]! * 3;
        x += P[v]!;
        y += P[v + 1]!;
        z += P[v + 2]!;
      }
    const l = Math.hypot(x, y, z);
    out[o] = x / l;
    out[o + 1] = y / l;
    out[o + 2] = z / l;
  };
  let C = Int32Array.from(base.flatMap((b) => b.at));
  for (let k = 5; k >= 0; k--) {
    const D = new Int32Array(C.length * 4);
    for (let t = 0, w = 0; t < C.length; t += 6) {
      const ax = C[t]!, ay = C[t + 1]!, bx = C[t + 2]!, by = C[t + 3]!, cx = C[t + 4]!, cy = C[t + 5]!;
      const xx = (ax + bx) / 2, xy = (ay + by) / 2, yx = (bx + cx) / 2, yy = (by + cy) / 2, zx = (cx + ax) / 2, zy = (cy + ay) / 2;
      for (const v of [ax, ay, xx, xy, zx, zy, xx, xy, bx, by, yx, yy, zx, zy, yx, yy, cx, cy, xx, xy, yx, yy, zx, zy]) D[w++] = v;
    }
    C = D;
    const n = triCount(k), per = n / 60;
    if (k) corners[k] = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) {
      const q = base[Math.floor(t / per)]!;
      const id = [0, 1, 2].map((j) => {
        const a = C[t * 6 + j * 2]!, b = C[t * 6 + j * 2 + 1]!, c = 192 - a - b;
        return c >= 0 ? point(q.f, q.A, q.B, a, b) : point(q.f2, q.A, q.B, a + c, b + c);
      });
      if (k) {
        for (let j = 0; j < 3; j++) place(id[j]!, corners[k]!, t * 9 + j * 3);
        continue;
      }
      // One corner is the middle of a hexagon, the other two are corners of it, on the edge towards one neighbour.
      const i = id.find((v) => v < N6)!;
      const [u, v] = id.filter((x) => x >= N6).map((x) => [0, 1, 2].map((j) => F[(x - N6) * 3 + j]!)) as [number[], number[]];
      const other = u.find((x) => x !== i && v.includes(x))!;
      sector[t] = i * 6 + nb.subarray(i * 6, i * 6 + 6).indexOf(other);
    }
  }
  return { sector, corners };
}

/** The smallest triangle in the middle of triangle t of size k; its hexagon gives the larger one its waves. */
export const middleOf = (k: number, t: number) => (t + 1) * 4 ** k - 1;

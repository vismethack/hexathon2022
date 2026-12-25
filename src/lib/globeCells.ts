/**
 * The choice of cells (handoff v7, engine.js: cells, touch, under). Long period: large hexagon. A large cell is used
 * where more than half of its area asks for it and no land or sea without data lies inside. Land always uses level 6.
 */
import { LEVELS, N6, cellCount } from './globeGrid';
import { T0, TRI_SIZES, triCount, type GlobeTriangles } from './globeTriangles';
import type { CellSet } from '../types/CellSet';
import type { TriSet } from '../types/TriSet';
import type { CellMode } from '../types/CellMode';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { SeaState } from '../types/SeaState';
import type { CellSlots } from '../types/CellSlots';

type Coarse = 2 | 3 | 4 | 5;
export const COARSE: Coarse[] = [2, 3, 4, 5];


export function cellSlots(): CellSlots {
  let tot = 0;
  const level = {} as CellSlots['level'];
  for (const v of LEVELS) {
    level[v] = tot;
    tot += cellCount(v);
  }
  const tri = tot;
  const triAt: number[] = [];
  let at = tri * 6;
  for (let k = TRI_SIZES; k >= 1; k--) {
    triAt[k] = at;
    at += triCount(k) * 3;
  }
  triAt[0] = at;
  return { level, tri, triAt, corners: at };
}

/** The level of a slot: 2..6, or 0 for a triangle. */
export function levelOfSlot(s: CellSlots, x: number): number {
  if (x >= s.tri) return 0;
  let l = 2;
  for (const v of LEVELS) if (x >= s.level[v]) l = v;
  return l;
}

/** The three or six corners of the cell at an address, x y z each, into `out`; returns how many. */
export function cornersAt(s: CellSlots, texture: Float32Array, P: ArrayLike<number>, address: number, out: Float64Array): number {
  const take = (from: number, to: number) => {
    for (let c = 0; c < 3; c++) out[to * 3 + c] = texture[from * 4 + c]!;
  };
  if (address < s.triAt[0]!) {
    const n = address < s.tri * 6 ? 6 : 3;
    for (let k = 0; k < n; k++) take(address + k, k);
    return n;
  }
  const h = address - s.triAt[0]!, i = Math.floor(h / 6), q = h % 6;
  for (let c = 0; c < 3; c++) out[c] = P[i * 3 + c]!;
  take((s.level[6] + i) * 6 + q, 1);
  take((s.level[6] + i) * 6 + ((q + 1) % 6), 2);
  return 3;
}

/** The level a period asks for: 14 s or more: level 2; 11 s: 3; 8.2 s: 4; 4.6 s: 5; shorter: 6. */
export const levelFor = (T: number) => (T >= 14 ? 2 : T >= 11 ? 3 : T >= 8.2 ? 4 : T >= 4.6 ? 5 : 6);

/** Does a larger cell in use touch cell i of level lv? */
export function touchesLarger(g: GlobeGrid, i: number, lv: number, on: CellSet['on']): boolean {
  for (const l of COARSE) {
    if (l >= lv) break;
    const ol = on[l];
    if (!ol) continue;
    const O = g.over[lv as 3 | 4 | 5 | 6][l]!;
    for (let k = 0; k < 3 && O[i * 3 + k]! >= 0; k++) if (ol[O[i * 3 + k]!]) return true;
  }
  return false;
}

/** Is cell i of level lv covered by larger cells in use (every coarse cell it lies in is in use)? */
export function underLarger(g: GlobeGrid, i: number, lv: number, on: CellSet['on']): boolean {
  for (const l of COARSE) {
    const ol = on[l];
    if (l >= lv || !ol) continue;
    const O = g.near[l];
    let k = 0, y = 1;
    for (; k < 3 && O[i * 3 + k]! >= 0; k++) y &= ol[O[i * 3 + k]!]!;
    if (y) return true;
  }
  return false;
}

/**
 * The choice of triangles, by the same rule. The coast comes first: a triangle with land inside is always split, down to
 * the sixths of a hexagon. Elsewhere four join into a larger one where more than half of its area asks for that size.
 */
function chooseTriangles(tri: GlobeTriangles, land: Uint8Array, st: SeaState, bySize: boolean): TriSet {
  const size = new Uint8Array(T0).fill(255);
  const want = new Uint8Array(N6);
  // Hexagon levels 6 to 2 and triangle sizes 1 to 5 have about the same area. Without "size": 2 at most, as level 5.
  for (let i = 0; i < N6; i++) want[i] = land[i] || st.none[i] ? 0 : bySize ? 7 - levelFor(st.T[i]! * st.sizeBy) : 2;
  const items: number[] = [];
  for (let k = TRI_SIZES; k >= 0; k--) {
    const per = 4 ** k;
    for (let t = 0; t < triCount(k); t++) {
      const from = t * per;
      if (size[from] !== 255) continue;
      let big = 0, dry = false;
      for (let s = from; s < from + per; s++) {
        const i = Math.floor(tri.sector[s]! / 6);
        if (k ? !want[i] : land[i]) {
          dry = true;
          break;
        }
        if (want[i]! >= k) big++;
      }
      if (dry || (k && big <= per / 2)) continue;
      items.push(k, t);
      size.fill(k, from, from + per);
    }
  }
  return { items: new Uint32Array(items), size };
}

export function chooseCells(g: GlobeGrid, land: Uint8Array, st: SeaState, mode: CellMode, slots: CellSlots, tri?: GlobeTriangles): CellSet {
  const out: number[] = [];
  const on: CellSet['on'] = {};
  if (mode === 'tri' || mode === 'tri-even') {
    if (!tri) throw new Error('The triangles are not built');
    for (let i = 0; i < N6; i++) if (land[i]) out.push(slots.level[6] + i, i);
    return { list: new Uint32Array(out), on, tris: chooseTriangles(tri, land, st, mode === 'tri') };
  }
  const size = mode === 'size';
  for (const lv of COARSE) {
    const n = cellCount(lv);
    const O = g.near[lv];
    const big = new Float32Array(n), all = new Float32Array(n), dry = new Uint8Array(n);
    const A = (on[lv] = new Uint8Array(n));
    if (!size && lv < 5) continue;
    for (let i = 0; i < N6; i++)
      for (let k = 0; k < 3; k++) {
        const c = O[i * 3 + k]!;
        if (c < 0) break;
        all[c]!++;
        if (land[i] || st.none[i]) dry[c] = 1;
        else if (!size || levelFor(st.T[i]! * st.sizeBy) <= lv) big[c]!++;
      }
    for (let c = 0; c < n; c++)
      if (!dry[c] && big[c]! > all[c]! * 0.5 && !underLarger(g, c, lv, on)) {
        A[c] = 1;
        out.push(slots.level[lv] + c, c);
      }
  }
  for (let i = 0; i < N6; i++) if (land[i] || !underLarger(g, i, 6, on)) out.push(slots.level[6] + i, i);
  return { list: new Uint32Array(out), on };
}

/** Number of cells in use at sea per level (2..6), and the highest wave, for the table in the README. */
export function seaCounts(set: CellSet, slots: CellSlots, land: Uint8Array): Record<2 | 3 | 4 | 5 | 6, number> {
  const c = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  for (let k = 0; k < set.list.length; k += 2) {
    const l = levelOfSlot(slots, set.list[k]!) as 2 | 3 | 4 | 5 | 6;
    if (l === 6 && land[set.list[k + 1]!]) continue;
    if (l) c[l]++;
  }
  return c;
}

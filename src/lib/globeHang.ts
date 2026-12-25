/**
 * The most important rule (handoff v9, README section 1): a small hexagon never stands above a larger one that it
 * touches. Since handoff v14 the sea around a larger hexagon is smoothed (globeField.ts), so this rule only holds back
 * what is left: a small hexagon that is a little ahead of the larger one, or that touches two of them.
 *
 * For every hexagon that touches a larger one in use there is a list of surfaces: first its own, then every surface
 * above it, through all levels. Its height is the soft minimum of the list. The list of the small one contains the whole
 * list of the larger one, lowered by that one's bevel and a small gap, so with the same softness everywhere the small
 * one can never pass the larger one. Nothing may be left out of a list.
 *
 * The instance list for the shader has 6 numbers per cell (engine.js: to): the cell's point; slot x 6 | mode << 20;
 * where its list is before the change, after it, and for both; and the cell whose colour it takes (its own). A list
 * reference is (first entry) * 16 + number of entries, or point * 16 for a hexagon with no list.
 * Modes while a step changes: 0 stays; 1 leaves and shrinks away; 2 comes and grows; 3 leaves once a larger one covers
 * it; 4 comes and waits hidden below a leaving larger one for the first fifth of the change.
 */
import { levelOfSlot, touchesLarger } from './globeCells';
import { LEVELS } from './globeGrid';
import { middleOf, type GlobeTriangles } from './globeTriangles';
import type { TriSet } from '../types/TriSet';
import { BENT, BEVEL, GAP } from './globeCurves';
import type { CellSet } from '../types/CellSet';
import type { CellSlots } from '../types/CellSlots';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { HangFinder } from '../types/HangFinder';
import type { HangSettings } from '../types/HangSettings';
import type { GlobeTransition } from '../types/GlobeTransition';

/** Numbers per instance. */
export const ENTRY = 6;
/** Added for rocking boats, if the larger hexagon is itself on such a list. */
export const TILT_GAP = 0.01;
/** Added for rocking boats if it is not. */
export const TILT_FLAT = 0.0004;
/** The longest list the shader can follow: its own surface and 11 above it. */
export const MOST_ABOVE = 11;

/** The lists of surfaces for the cells in use (`ons`: one set, or before and after). */
export function hangsOf(g: GlobeGrid, ons: CellSet['on'][], rock: boolean): HangFinder {
  const memo = new Map<number, Map<number, number[] | null>>();
  const is = (l: number, c: number) => ons.some((o) => o[l as 2 | 3 | 4 | 5]?.[c]);
  const f = ((lv: number, i: number): number[] | null => {
    let m = memo.get(lv);
    if (!m) memo.set(lv, (m = new Map()));
    const hit = m.get(i);
    if (hit !== undefined) return hit;
    // Entries by cell and level: one grid point can be a hexagon on two levels at once during a change.
    const by = new Map<number, [number, number, number, number]>();
    if (lv > 2)
      for (const l of LEVELS) {
        if (l >= lv) break;
        const O = g.over[lv as 3 | 4 | 5 | 6][l as 2 | 3 | 4 | 5]!;
        for (let k = 0; k < 3; k++) {
          const c = O[i * 3 + k]!;
          if (c < 0) break;
          if (!is(l, c)) continue;
          const own = f(l, c);
          const q = own ?? [c, 0, 1, l];
          const gap = BEVEL[l as 2 | 3 | 4 | 5] + GAP + (own ? BENT[l as 2 | 3 | 4 | 5] : 0) + (rock ? (own ? TILT_GAP : TILT_FLAT) : 0);
          for (let j = 0; j < q.length; j += 4) {
            const key = q[j]! * 8 + q[j + 3]!;
            const was = by.get(key);
            if (!was || was[1] < q[j + 1]! + gap) by.set(key, [q[j]!, q[j + 1]! + gap, q[j + 2]!, q[j + 3]!]);
          }
        }
      }
    let r: number[] | null;
    if (!by.size) r = null;
    else {
      r = [i, 0, 1, lv];
      let e = [...by.values()];
      if (e.length > MOST_ABOVE) {
        f.crowd++;
        e = e.sort((a, b) => b[1] - a[1]).slice(0, MOST_ABOVE);
      }
      for (const v of e) r.push(...v);
    }
    f.most = Math.max(f.most, by.size);
    m.set(i, r);
    return r;
  }) as HangFinder;
  f.most = 0;
  f.crowd = 0;
  return f;
}

/**
 * The instance list of the triangles. They fit without overlap, so they need no surface lists: in place of the three list
 * references stand the point beside its own towards which its middle lies, and twice its own point. A smaller triangle
 * under a larger one that comes or leaves (modes 3 and 4) waits a little lower. Between hexagons and triangles every
 * triangle does that, so the sea never opens.
 */
function triangleEntries(g: GlobeGrid, land: Uint8Array, slots: CellSlots, a: TriSet | undefined, c: TriSet | undefined, grid: GlobeTriangles): number[] {
  const out: number[] = [];
  const nb = g.L[6].nb;
  const put = (k: number, t: number, mode: number) => {
    const q = grid.sector[middleOf(k, t)]!, i = Math.floor(q / 6), j = nb[q]!;
    const address = k ? slots.triAt[k]! + t * 3 : slots.triAt[0]! + grid.sector[t]!;
    out.push(i, (address | (mode << 20)) >>> 0, (land[j] ? i : j) * 16, i * 16, i * 16, i);
  };
  /** Each triangle of `x`, with the size of what `y` has at its first smallest triangle. */
  const each = (x: TriSet, y: TriSet | undefined, f: (k: number, t: number, there: number) => void) => {
    for (let q = 0; q < x.items.length; q += 2) f(x.items[q]!, x.items[q + 1]!, y ? y.size[x.items[q + 1]! * 4 ** x.items[q]!]! : 254);
  };
  if (c) each(c, a, (k, t, was) => put(k, t, was === k ? 0 : was > k && was !== 255 ? 4 : 2));
  if (a && a !== c) each(a, c, (k, t, is) => is !== k && put(k, t, is > k && is !== 255 ? 3 : 1));
  return out;
}

/** The instance list and the surface lists from the cells before (`a`, or null) to the cells after (`c`). */
export function transitionList(g: GlobeGrid, land: Uint8Array, slots: CellSlots, a: CellSet | null, c: CellSet, h: HangSettings, tri?: GlobeTriangles): GlobeTransition {
  const same = !a || a === c;
  const oa = (a ?? c).on;
  const ob = c.on;
  const fB = hangsOf(g, [ob], h.rock);
  const fA = h.previous && !h.now ? h.previous : fB;
  const fU = hangsOf(g, [oa, ob], h.rock);
  const H: number[] = [];
  const ref = (f: HangFinder, l: number, i: number): number => {
    const q = l && !land[i] ? f(l, i) : null;
    if (!q) return (i * 16) >>> 0;
    const p = H.length / 4;
    for (const v of q) H.push(v);
    return (p * 16 + q.length / 4) >>> 0;
  };
  const tris = c.tris || a?.tris ? triangleEntries(g, land, slots, same ? c.tris : a!.tris, c.tris, tri!) : [];
  const n = c.list.length / 2 + (same ? 0 : a!.list.length / 2) + tris.length / ENTRY;
  const m = new Uint32Array(n * ENTRY);
  let w = 0;
  const put = (x: number, i: number, mode: number) => {
    const l = levelOfSlot(slots, x);
    const B = ref(fB, l, i);
    m[w++] = i;
    m[w++] = ((x * 6) | (mode << 20)) >>> 0;
    m[w++] = h.now ? B : ref(fA, l, i);
    m[w++] = B;
    m[w++] = h.now ? B : ref(fU, l, i);
    m[w++] = i;
  };
  if (same) for (let k = 0; k < c.list.length; k += 2) put(c.list[k]!, c.list[k + 1]!, 0);
  else {
    const S = new Set<number>();
    const T = new Set<number>();
    for (let k = 0; k < a!.list.length; k += 2) S.add(a!.list[k]!);
    for (let k = 0; k < c.list.length; k += 2) {
      const x = c.list[k]!;
      T.add(x);
      const l = levelOfSlot(slots, x);
      put(x, c.list[k + 1]!, S.has(x) ? 0 : l && touchesLarger(g, c.list[k + 1]!, l, oa) ? 4 : 2);
    }
    for (let k = 0; k < a!.list.length; k += 2) {
      const x = a!.list[k]!;
      if (T.has(x)) continue;
      const l = levelOfSlot(slots, x);
      put(x, a!.list[k + 1]!, l && touchesLarger(g, a!.list[k + 1]!, l, ob) ? 3 : 1);
    }
  }
  m.set(tris, w);
  w += tris.length;
  const most = Math.max(fA.most, fB.most, fU.most);
  const crowd = (fA === fB ? 0 : fA.crowd) + fB.crowd + fU.crowd;
  return { list: m.subarray(0, w), lists: new Float32Array(H), after: fB, most, crowd };
}

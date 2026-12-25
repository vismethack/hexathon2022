import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildGrid, N6 } from '../src/lib/globeGrid';
import { buildTriangles } from '../src/lib/globeTriangles';
import { readLand } from '../src/lib/globeLand';
import { TestSea } from '../src/lib/testSea';
import { seaState, phaseOf } from '../src/lib/globeSeaState';
import { cellSlots, chooseCells, levelOfSlot } from '../src/lib/globeCells';
import { ENTRY, transitionList } from '../src/lib/globeHang';
import { cornerTexture, pack } from '../src/lib/globeTextures';
import { drawnAt, keepOf, shape, topAt } from '../src/lib/globeTop';
import { seaField } from '../src/lib/globeField';
import { BEVEL, CORE } from '../src/lib/globeCurves';
import type { CellSet } from '../src/types/CellSet';
import type { GlobeGrid } from '../src/types/GlobeGrid';
import type { GlobeLand } from '../src/types/GlobeLand';
import type { HangFinder } from '../src/types/HangFinder';
import type { SeaField } from '../src/types/SeaField';
import type { SeaState } from '../src/types/SeaState';
import type { TopInputs } from '../src/types/TopInputs';
import type { TopMoment } from '../src/types/TopMoment';

let g: GlobeGrid;
let land: GlobeLand;
const states: SeaState[] = [];
let texture: Float32Array | undefined;

beforeAll(() => {
  g = buildGrid();
  land = readLand(new Uint8Array(readFileSync(new URL('../public/land.bin', import.meta.url))));
  const sea = new TestSea(g, land.land);
  let warm: Float32Array | undefined;
  for (let s = 0; s < 41; s++) {
    const st = seaState(g, land.land, sea.step(s), warm);
    warm = phaseOf(st);
    states.push(st);
  }
}, 120000);

/** The widest any hexagon of level 3 or more is drawn (rimOf in globeTop.ts), as a share of its outline. */
const RIM_MOST = 0.99;

/** One globe through a chain of steps, as the worker runs it: every change starts from the lists of the change before. */
function* chain(rise: boolean, rock: boolean, seq: number[]) {
  const slots = cellSlots();
  const corners = (texture ??= cornerTexture(g, slots, buildTriangles(g)).data);
  const look = { rise, color: 'none' as const, limit: 5 };
  let was: { set: CellSet; lists: HangFinder } | null = null;
  let pa: Float32Array | null = null;
  for (const [n, s] of [5, ...seq].entries()) {
    const st = states[s]!;
    const set = chooseCells(g, land.land, st, 'size', slots);
    const now = n === 0;
    const t = transitionList(g, land.land, slots, now ? null : was!.set, set, { previous: was?.lists ?? null, now, rock });
    const field: SeaField = seaField(g, land.land, st, set.on);
    const pb = pack(field, land, look);
    const I: TopInputs = { a: now ? pb : pa!, b: pb, mid: g.P, dirs: st.D, corners, land: land.land, lists: t.lists };
    was = { set, lists: t.after };
    pa = pb;
    if (!now) yield { from: [5, ...seq][n - 1]!, to: s, t, I, slots };
  }
}

const SEQ = [6, 7, 8, 20, 3, 4, 39, 40, 0, 15, 16, 28, 12];
const nrm = (v: number[]) => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return v.map((x) => x / l);
};
const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const sub = (a: number[], b: number[]) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];

/**
 * The design's own check (handoff v9, tests/rule-check.py), on the real flat faces of the hexagons. Since handoff v14 the
 * larger one has a bevel, so the small one must stay below the foot of that bevel, not only below the flat top.
 */
function checkRule(rise: boolean, rock: boolean, rounds: number) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = { checks: 0, bad: 0, worst: 0, most: 0, crowd: 0, ex: [] as string[] };
  for (const { from, to, t, I, slots } of chain(rise, rock, SEQ)) {
    out.most = Math.max(out.most, t.most);
    out.crowd += t.crowd;
    const m = t.list;
    const by: Record<number, Map<number, number[]>> = {};
    for (let k = 0; k < m.length; k += ENTRY) {
      const l = levelOfSlot(slots, (m[k + 1]! & 1048575) / 6);
      if (land.land[m[k]!]) continue;
      (by[l] ??= new Map());
      const q = by[l].get(m[k]!) ?? [];
      q.push(k);
      by[l].set(m[k]!, q);
    }
    // The real face of entry k: its centre and six corners, with their heights, or null when it has no size.
    const face = (k: number, mo: TopMoment) => {
      const mode = (m[k + 1]! >>> 20) & 7;
      const K = keepOf(mode, mo.mix);
      if (K <= 0.02) return null;
      const sh = shape(I, m[k + 1]! & 1048575);
      const V: number[][] = [];
      for (let j = 0; j < 7; j++) {
        const p = j < 6 ? sh.n.map((v, z) => v + (sh.c[j]![z]! - v) * RIM_MOST * K) : sh.n;
        const e = nrm(p);
        const r = topAt(I, m, k, e, mo);
        V.push(e.map((z) => z * r));
      }
      return V;
    };
    // Height of a face along direction e, or null outside it.
    const at = (V: number[][], e: number[]) => {
      for (let j = 0; j < 6; j++) {
        const a = V[6]!, b = V[j]!, c = V[(j + 1) % 6]!;
        const N = cross(sub(b, a), sub(c, a));
        if (Math.hypot(N[0]!, N[1]!, N[2]!) < 1e-12) continue;
        const h = dot(N, a) / dot(N, e);
        const s1 = dot(cross(a, b), e), s2 = dot(cross(b, c), e), s3 = dot(cross(c, a), e);
        if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return h;
      }
      return null;
    };
    for (let n = 0; n < rounds; n++) {
      const mix = n % 4 === 0 ? 1 : rnd();
      const mo: TopMoment = { mix, time: rnd() * 6.283, motion: 1, rock: rock ? 1 : 0 };
      for (const lv of [3, 4, 5, 6]) {
        if (!by[lv]) continue;
        for (const [i, ks] of by[lv]) {
          const list: number[] = [];
          for (const l of [2, 3, 4, 5]) {
            if (l >= lv || !by[l]) continue;
            const O = g.over[lv as 3 | 4 | 5 | 6][l as 2 | 3 | 4 | 5]!;
            for (let q = 0; q < 3; q++) {
              const c = O[i * 3 + q]!;
              if (c >= 0 && by[l].has(c)) for (const kk of by[l].get(c)!) list.push(kk);
            }
          }
          if (!list.length || (lv === 6 && rnd() > 0.5)) continue;
          for (const k of ks) {
            const A = face(k, mo);
            if (!A) continue;
            for (const kk of list) {
              const B = face(kk, mo);
              if (!B) continue;
              for (let y = 0; y < 3; y++) {
                const j = Math.floor(rnd() * 6);
                let u = rnd(), w = rnd();
                if (u + w > 1) {
                  u = 1 - u;
                  w = 1 - w;
                }
                if (y === 0) {
                  u = 1;
                  w = 0;
                }
                const p = [0, 1, 2].map((z) => A[6]![z]! + (A[j]![z]! - A[6]![z]!) * u * 0.999 + (A[(j + 1) % 6]![z]! - A[6]![z]!) * w * 0.999);
                const ha = Math.hypot(p[0]!, p[1]!, p[2]!);
                const hb = at(B, p.map((z) => z / ha));
                if (hb === null) continue;
                out.checks++;
                const d = ha - (hb - BEVEL[levelOfSlot(slots, (m[kk + 1]! & 1048575) / 6) as 2 | 3 | 4 | 5] * keepOf((m[kk + 1]! >>> 20) & 7, mo.mix));
                if (d > 1e-7) {
                  out.bad++;
                  out.worst = Math.max(out.worst, d);
                  if (out.ex.length < 6) out.ex.push(`${from}->${to} level ${lv} under ${(m[kk + 1]! >>> 20) & 7}/${(m[k + 1]! >>> 20) & 7} mix ${mix.toFixed(2)}: ${d.toExponential(2)}`);
                }
              }
            }
          }
        }
      }
    }
  }
  return out;
}

describe('the rule of handoff v9 on the real faces: a small hexagon never stands above a larger one that it touches', () => {
  it('pistons: 1,000,000 or more places, single steps and jumps, 0 violations', () => {
    const r = checkRule(true, false, 44);
    console.log(`rule, pistons: ${r.checks} places, ${r.bad} violations, longest list ${r.most + 1} entries, cut off ${r.crowd}`);
    expect(r.ex).toEqual([]);
    expect(r.checks).toBeGreaterThanOrEqual(1_000_000);
    expect(r.crowd).toBe(0);
  }, 900000);
  it('rocking boats: 2,000,000 or more places, 0 violations', () => {
    const r = checkRule(true, true, 80);
    console.log(`rule, rocking boats: ${r.checks} places, ${r.bad} violations, longest list ${r.most + 1} entries, cut off ${r.crowd}`);
    expect(r.ex).toEqual([]);
    expect(r.checks).toBeGreaterThanOrEqual(2_000_000);
    expect(r.crowd).toBe(0);
  }, 900000);
  it('height switched off: 0 violations', () => {
    const r = checkRule(false, false, 16);
    console.log(`rule, height off: ${r.checks} places, ${r.bad} violations, longest list ${r.most + 1} entries, cut off ${r.crowd}`);
    expect(r.ex).toEqual([]);
    expect(r.checks).toBeGreaterThan(200_000);
    expect(r.crowd).toBe(0);
  }, 900000);
});

describe('edge hexagons, lists, core and holes (handoff v9)', () => {
  it('smooth water around larger hexagons: no ditch at the rim, and no hexagon there moves against its neighbours (handoff v14)', () => {
    // Around every larger hexagon: ring 1 touches it, ring 2 touches ring 1. A ditch is ring 1 below both of its sides.
    const nb = g.L[6].nb;
    const rim: number[] = [], out: number[] = [];
    let ditch = 0, all = 0;
    for (const { t, I, slots } of chain(true, false, [8, 18, 30])) {
      const m = t.list;
      const six = new Map<number, number>(), larger: Record<number, Map<number, number>> = { 2: new Map(), 3: new Map(), 4: new Map(), 5: new Map() };
      for (let k = 0; k < m.length; k += ENTRY) {
        if (land.land[m[k]!] || !drawnAt((m[k + 1]! >>> 20) & 7, 1)) continue;
        const lv = levelOfSlot(slots, (m[k + 1]! & 1048575) / 6);
        if (lv === 6) six.set(m[k]!, k);
        else larger[lv]!.set(m[k]!, k);
      }
      const P = (i: number) => [g.P[i * 3]!, g.P[i * 3 + 1]!, g.P[i * 3 + 2]!];
      for (let q = 0; q < 8; q++) {
        const mo: TopMoment = { mix: 1, time: (q / 8) * 2 * Math.PI, motion: 1, rock: 0 };
        for (const [i, k] of six) {
          if (!(m[k + 3]! & 15)) continue;
          let big = 9;
          for (const l of [2, 3, 4, 5] as const)
            for (let z = 0; z < 3; z++) {
              const c = g.over[6][l]![i * 3 + z]!, kk = c >= 0 ? larger[l]!.get(c) : undefined;
              if (kk !== undefined) big = Math.min(big, topAt(I, m, kk, P(i), mo) - BEVEL[l]);
            }
          if (big === 9) continue;
          const own = topAt(I, m, k, P(i), mo);
          rim.push(big - own);
          for (let z = 0; z < 6; z++) {
            const j = nb[i * 6 + z]!, kj = six.get(j);
            if (kj === undefined || m[kj + 3]! & 15) continue;
            const next = topAt(I, m, kj, P(j), mo);
            out.push(Math.abs(next - own));
            all++;
            if (big - own > 0.004 && next - own > 0.004) ditch++;
          }
        }
      }
    }
    const at = (a: number[], q: number) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * q)]!;
    console.log(`rim: ${rim.length} places; below the foot of the bevel: median ${at(rim, 0.5).toFixed(5)}, 95% under ${at(rim, 0.95).toFixed(5)}; step to the next ring: median ${at(out, 0.5).toFixed(5)}, 95% under ${at(out, 0.95).toFixed(5)}; ditches ${ditch} of ${all}`);
    expect(at(rim, 0.5)).toBeLessThan(0.002);
    expect(at(rim, 0.95)).toBeLessThan(0.008);
    expect(at(out, 0.95)).toBeLessThan(0.012);
    expect(ditch / all).toBeLessThan(0.005);
  }, 600000);

  it('no list is cut off in any step or change; the longest list is reported', () => {
    let most = 0, crowd = 0;
    for (const rock of [false, true])
      for (const { t } of chain(true, rock, [...Array(41).keys()].concat([0, 20, 3, 33, 30, 5]))) {
        most = Math.max(most, t.most);
        crowd += t.crowd;
      }
    console.log(`lists: the longest has ${most + 1} entries (its own and ${most} above), the shader has room for 12; cut off: ${crowd}`);
    expect(crowd).toBe(0);
    expect(most + 1).toBeLessThanOrEqual(12);
  }, 600000);

  it('in the steady state no hexagon top sinks below the core (radius 0.885)', () => {
    let lowest = 9;
    for (const rock of [false, true])
      for (const { t, I } of chain(true, rock, [9, 20, 33])) {
        const m = t.list;
        for (const time of [0, 1.1, 2.3, 3.6, 4.9])
          for (let k = 0; k < m.length; k += ENTRY) {
            if ((m[k + 1]! >>> 20) & 7 && [1, 3].includes((m[k + 1]! >>> 20) & 7)) continue;
            const sh = shape(I, m[k + 1]! & 1048575);
            for (const c of [sh.n, ...sh.c.map((v) => nrm(sh.n.map((x, z) => x + (v[z]! - x) * 0.95)))]) lowest = Math.min(lowest, topAt(I, m, k, c, { mix: 1, time, motion: 1, rock: rock ? 1 : 0 }));
          }
      }
    console.log(`core: the lowest top in the steady state is at ${lowest.toFixed(4)}, the core at ${CORE}`);
    expect(lowest).toBeGreaterThan(CORE);
  }, 600000);

  it('no holes while one step changes into the next (single steps and jumps)', () => {
    const slots = cellSlots();
    const pointsOf: Record<number, Map<number, number[]>> = {};
    for (const l of [2, 3, 4, 5] as const) {
      const mp = new Map<number, number[]>();
      const O = g.near[l];
      for (let i = 0; i < N6; i++)
        for (let k = 0; k < 3 && O[i * 3 + k]! >= 0; k++) {
          const c = O[i * 3 + k]!;
          if (!mp.has(c)) mp.set(c, []);
          mp.get(c)!.push(i);
        }
      pointsOf[l] = mp;
    }
    const inside = (n: number[], cs: number[][], s: number, e: number[]) => {
      const pts = cs.map((c) => c.map((v, k) => n[k]! + (v - n[k]!) * s));
      for (let j = 0; j < 6; j++) {
        const p = pts[j]!, q = pts[(j + 1) % 6]!;
        if (Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!) < 1e-9) continue;
        if (dot(cross(sub(q, p), sub(e, p)), n) < -1e-9) return false;
      }
      return true;
    };
    let tested = 0;
    const holes: string[] = [];
    for (const { from, to, t, I } of chain(true, false, [9, 21, 40, 0, 20, 3, 33, 30, 5])) {
      const m = t.list;
      for (const raw of [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.71, 0.73, 0.85, 1]) {
        const mix = raw * raw * (3 - 2 * raw);
        const covered = new Uint8Array(N6);
        for (let k = 0; k < m.length; k += ENTRY) {
          const mode = (m[k + 1]! >>> 20) & 7;
          // Within 6 % of a drawn cell's full outline: the normal gap, and the corners of the grid's own steady state.
          const keep = keepOf(mode, mix) * 1.06;
          if (keep < 1e-6) continue;
          const lv = levelOfSlot(slots, (m[k + 1]! & 1048575) / 6);
          if (lv === 6) {
            covered[m[k]!] = 1;
            continue;
          }
          const sh = shape(I, m[k + 1]! & 1048575);
          for (const p of pointsOf[lv]!.get(m[k]!) ?? []) if (inside(sh.n, sh.c, keep, [g.P[p * 3]!, g.P[p * 3 + 1]!, g.P[p * 3 + 2]!])) covered[p] = 1;
        }
        for (let i = 0; i < N6; i++) {
          if (land.land[i]) continue;
          tested++;
          if (!covered[i] && holes.length < 5) holes.push(`${from}->${to} at ${raw}: point ${i}`);
        }
      }
    }
    console.log(`holes: ${tested} points at sea tested`);
    expect(holes).toEqual([]);
  }, 600000);
});

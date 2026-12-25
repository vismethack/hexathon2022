import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildGrid, cellAt, N6 } from '../src/lib/globeGrid';
import { readLand } from '../src/lib/globeLand';
import { buildTriangles, middleOf, T0, triCount } from '../src/lib/globeTriangles';
import { cellSlots, chooseCells, cornersAt } from '../src/lib/globeCells';
import { seaField } from '../src/lib/globeField';
import { transitionList } from '../src/lib/globeHang';
import { hexagonAt } from '../src/lib/globeMark';
import { cornerTexture } from '../src/lib/globeTextures';
import { phaseOf, seaState } from '../src/lib/globeSeaState';
import { readGrib } from '../src/data/grib';
import { frameStep, gunzip, gzip, NONE, packFrame } from '../src/data/frame';
import { buildSampler, resample } from '../src/data/resample';
import { HOUR, nearestMoment, recentRuns, stamp, timeline } from '../src/data/timeline';
import type { GlobeGrid } from '../src/types/GlobeGrid';

const file = (p: string) => new Uint8Array(readFileSync(new URL(p, import.meta.url)));
let g: GlobeGrid;
let land: Uint8Array;
beforeAll(() => {
  g = buildGrid();
  land = readLand(file('../public/land.bin')).land;
});
const place = (lat: number, lon: number): [number, number, number] => {
  const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)];
};
/** Which sea hexagon (in frame order) level-6 cell i is. */
const seaNo = (i: number) => i - land.subarray(0, i).reduce((s, v) => s + v, 0);

describe('GRIB2', () => {
  it('reads wave heights bit for bit as ECMWF’s own ecCodes does', () => {
    const f = readGrib(file('./fixtures/swh.grib2'));
    expect([f.parameter, f.ni, f.nj, f.lon0, f.step]).toEqual(['10.0.3', 1440, 721, 180, 0.25]);
    // The hash of the values ecCodes 2.51.0 gives for this message, with -9999 for "none".
    const v = f.values.map((x) => (Number.isNaN(x) ? -9999 : x));
    expect(createHash('sha256').update(new Uint8Array(v.buffer)).digest('hex')).toBe('4e8ff23df35d9337526b8fd699a7d317ec5bf6f711604e1b7ef6b888d25e5646');
  });
  it('refuses a message that is cut off or something else', () => {
    const b = file('./fixtures/swh.grib2');
    expect(() => readGrib(b.subarray(0, 200000))).toThrow(/cut off/);
    expect(() => readGrib(new Uint8Array(100))).toThrow(/not a GRIB2/);
  });
});

describe('hexagons', () => {
  const grid = { ni: 1440, nj: 721, lon0: 180, step: 0.25 };
  /** A made-up field from a function of latitude and longitude. */
  const field = (f: (lat: number, lon: number) => number) => {
    const v = new Float32Array(1440 * 721);
    for (let r = 0; r < 721; r++) for (let c = 0; c < 1440; c++) v[r * 1440 + c] = f(90 - r / 4, ((c / 4 + 360) % 360) - 180);
    return v;
  };
  it('takes the grid points around each hexagon, over the date line and the pole too', () => {
    const s = buildSampler(g.P, land, grid);
    const f = resample(s, field((lat, lon) => 5 + lat / 30 + Math.cos((lon * Math.PI) / 180)), field(() => 8), field(() => 350));
    let worst = 0;
    for (let i = 0, k = 0; i < N6; i++) {
      if (land[i]) continue;
      const lat = (Math.asin(g.P[i * 3 + 1]!) * 180) / Math.PI;
      const lon = Math.atan2(-g.P[i * 3 + 2]!, g.P[i * 3]!);
      if (Math.abs(lat) < 85) worst = Math.max(worst, Math.abs(f.height[k]! - (5 + lat / 30 + Math.cos(lon))));
      expect(f.height[k]).toBeGreaterThan(0);
      k++;
    }
    expect(worst).toBeLessThan(0.03);
  });
  it('directions around north average to north, and empty sea stays empty', () => {
    const s = buildSampler(g.P, land, grid);
    const f = resample(s, field((lat) => (lat > 0 ? 2 : NaN)), field(() => 8), field((_, lon) => (Math.round(lon * 4) % 2 ? 350 : 10)));
    const north = seaNo(cellAt(g, place(30, -40))), south = seaNo(cellAt(g, place(-30, -20)));
    const d = f.from[north]!;
    expect(Math.min(d, 360 - d)).toBeLessThan(3);
    expect(f.height[south]).toBeNaN();
    expect(packFrame(f)[south]).toBe(NONE);
  });
  it('waves from the west travel east; from the north, south', async () => {
    const n = N6 - land.reduce((s, v) => s + v, 0);
    for (const [from, east, north] of [[270, 1, 0], [0, 0, -1], [90, -1, 0]] as const) {
      const b = await gunzip(await gzip(packFrame({ height: new Float32Array(n).fill(3.2), period: new Float32Array(n).fill(9.4), from: new Float32Array(n).fill(from) })));
      const w = frameStep(b, g.P, land);
      const i = cellAt(g, place(40, -40)), o = (-40 * Math.PI) / 180;
      const e = w.direction[i * 3]! * -Math.sin(o) + w.direction[i * 3 + 2]! * -Math.cos(o);
      expect(e).toBeCloseTo(east, 1);
      expect(w.direction[i * 3 + 1]! / Math.cos((40 * Math.PI) / 180)).toBeCloseTo(north, 1);
      expect(w.height[i]).toBeCloseTo(3.2);
      expect(w.period[i]).toBeCloseTo(9.4);
    }
  });
});

describe('real sea on the globe', () => {
  it('two real moments: finite everywhere, all sizes of hexagon, no list of surfaces cut off', async () => {
    const slots = cellSlots();
    const a = seaState(g, land, frameStep(await gunzip(file('./fixtures/frame-a.bin')), g.P, land));
    const b = seaState(g, land, frameStep(await gunzip(file('./fixtures/frame-b.bin')), g.P, land), phaseOf(a));
    for (const s of [a, b]) for (const v of [s.H, s.T, s.D, s.F]) expect(v.every(Number.isFinite)).toBe(true);
    const A = chooseCells(g, land, a, 'size', slots), B = chooseCells(g, land, b, 'size', slots);
    for (const l of [2, 3, 4, 5] as const) expect(A.on[l]!.some((v) => v)).toBe(true);
    const t = transitionList(g, land, slots, A, B, { previous: null, now: false, rock: false });
    expect(t.crowd).toBe(0);
    // Boats and triangles come from the View tab.
    const grid = buildTriangles(g);
    const tri = chooseCells(g, land, b, 'tri', slots, grid);
    expect(transitionList(g, land, slots, A, B, { previous: null, now: false, rock: true }).crowd).toBe(0);

    // The middle of every hexagon in use finds that hexagon, during a change as well, and any other place finds one near it.
    const shared = { P: new Float32Array(g.P), slots, corners: cornerTexture(g, slots, grid) };
    const c = new Float64Array(18);
    const middle = (o: number): [number, number, number] => {
      const sides = cornersAt(slots, shared.corners.data, g.P, o, c);
      const m = [0, 0, 0];
      for (let k = 0; k < sides * 3; k++) m[k % 3]! += c[k]!;
      const l = Math.hypot(...m);
      return m.map((x) => x / l) as [number, number, number];
    };
    // Where a small one's middle lies on the edge of a larger one, the larger one (a lower slot) is on top and wins.
    for (const change of [t, transitionList(g, land, slots, B, tri, { previous: null, now: false, rock: false }, grid)]) {
      let own = 0, all = 0;
      for (let i = 0; i < change.list.length; i += 6 * 97) {
        const slot = change.list[i + 1]! & 1048575, mode = (change.list[i + 1]! >>> 20) & 7;
        const at = hexagonAt(change.list, shared, middle(slot));
        const found = mode === 1 || mode === 3 ? at.leaves : at.stays;
        all++;
        if (found === i) own++;
        else expect(change.list[found + 1]! & 1048575).toBeLessThan(slot);
      }
      expect(own / all).toBeGreaterThan(0.9);
    }
    for (let i = 0; i < 400; i++) {
      const y = 1 - (2 * i + 1) / 400, r = Math.sqrt(1 - y * y);
      expect(hexagonAt(t.list, shared, [r * Math.cos(i * 2.4), y, r * Math.sin(i * 2.4)]).stays).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('triangles', () => {
  it('the smallest are the sixths of the hexagons, each once; four fit into every larger one', () => {
    const t = buildTriangles(g);
    const seen = new Uint8Array(N6 * 6);
    for (const q of t.sector) seen[q]!++;
    // A pentagon has five sixths; every other sector is there exactly once.
    for (let i = 0; i < N6 * 6; i++) expect(seen[i]).toBe(g.L[6].nb[i]! >= 0 ? 1 : 0);
    const slots = cellSlots(), tex = cornerTexture(g, slots, t).data;
    const at = (k: number, n: number) => {
      const c = new Float64Array(18);
      cornersAt(slots, tex, g.P, k ? slots.triAt[k]! + n * 3 : slots.triAt[0]! + t.sector[n]!, c);
      return [0, 3, 6].map((o) => c.subarray(o, o + 3));
    };
    const key = (v: Float64Array) => [...v].map((x) => Math.round(x * 1e5)).join();
    for (let k = 1; k <= 5; k++)
      for (let n = 0; n < triCount(k); n += k > 3 ? 1 : 101) {
        const big = at(k, n).map(key), small = [0, 1, 2, 3].map((j) => at(k - 1, n * 4 + j).map(key));
        // Each corner of the large one belongs to one of the first three; the middle one has none of them.
        expect(big.map((c) => small.slice(0, 3).filter((s) => s.includes(c)).length)).toEqual([1, 1, 1]);
        expect(small[3]!.some((c) => big.includes(c))).toBe(false);
        expect(new Set(small.flat()).size).toBe(6);
      }
    expect(middleOf(2, 0)).toBe(15);
  });
  it('real sea: all of it covered once, no land under a triangle, large ones in use, small ones along the coast', async () => {
    const t = buildTriangles(g), slots = cellSlots();
    const st = seaState(g, land, frameStep(await gunzip(file('./fixtures/frame-a.bin')), g.P, land));
    const set = chooseCells(g, land, st, 'tri', slots, t).tris!;
    const cover = new Uint8Array(T0), count = [0, 0, 0, 0, 0, 0];
    for (let q = 0; q < set.items.length; q += 2) {
      const k = set.items[q]!, n = set.items[q + 1]!;
      count[k]!++;
      for (let s = n * 4 ** k; s < (n + 1) * 4 ** k; s++) cover[s]!++;
    }
    for (let s = 0; s < T0; s++) expect(cover[s]).toBe(land[Math.floor(t.sector[s]! / 6)] ? 0 : 1);
    console.log('triangles by size, smallest first:', count.join(', '));
    for (const n of count) expect(n).toBeGreaterThan(0);
    // The hexagon that gives a triangle its waves is its own.
    const f = seaField(g, land, st, {}, { set, grid: t });
    for (const v of [f.H, f.F, f.L]) expect(v.every(Number.isFinite)).toBe(true);
  });
  it('a change never opens the sea: what comes or leaves is always covered by something that stays long enough', async () => {
    const t = buildTriangles(g), slots = cellSlots();
    const a = seaState(g, land, frameStep(await gunzip(file('./fixtures/frame-a.bin')), g.P, land));
    const b = seaState(g, land, frameStep(await gunzip(file('./fixtures/frame-b.bin')), g.P, land));
    const A = chooseCells(g, land, a, 'tri', slots, t), B = chooseCells(g, land, b, 'tri', slots, t);
    const list = transitionList(g, land, slots, A, B, { previous: null, now: false, rock: false }, t).list;
    // Modes 0, 3 (until 0.72) and 4 (from 0.2) stand in full while others grow or shrink (0.2 to 0.7).
    const full = new Uint8Array(T0), sectorOf = new Int32Array(N6 * 6);
    t.sector.forEach((q, s) => (sectorOf[q] = s));
    for (let i = 0; i < list.length; i += 6) {
      const at = list[i + 1]! & 1048575, mode = (list[i + 1]! >>> 20) & 7;
      if (at < slots.tri * 6 || mode === 1 || mode === 2) continue;
      let k = 5;
      while (at < slots.triAt[k]! || (k && at >= slots.triAt[k - 1]!)) k--;
      const n = k ? (at - slots.triAt[k]!) / 3 : sectorOf[at - slots.triAt[0]!]!;
      full.fill(1, n * 4 ** k, (n + 1) * 4 ** k);
    }
    for (let s = 0; s < T0; s++) if (!land[Math.floor(t.sector[s]! / 6)]) expect(full[s]).toBe(1);
  });
});

describe('timeline', () => {
  const run = Date.UTC(2026, 11, 25, 6);
  it('96 hours back to 144 ahead, every 3 hours; the past from the runs of that time', () => {
    const t = timeline(run);
    expect(t.length).toBe(81);
    expect(stamp(t[0]!.time)).toBe('2026122106');
    expect(stamp(t[80]!.time)).toBe('2026123106');
    for (const m of t) {
      expect(m.time).toBe(m.run + m.lead * HOUR);
      expect(m.time < run ? m.lead < 6 : m.run === run).toBe(true);
    }
  });
  it('finds the newest possible runs and the moment nearest to now', () => {
    const now = Date.UTC(2026, 11, 25, 14, 20);
    expect(recentRuns(now, 3).map(stamp)).toEqual(['2026122512', '2026122506', '2026122500']);
    const t = timeline(run).map((m) => m.time);
    expect(stamp(t[nearestMoment(t, now)]!)).toBe('2026122515');
  });
});

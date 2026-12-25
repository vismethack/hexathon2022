/// <reference lib="webworker" />
/**
 * The globe's worker: builds the grids and the land, opens the wave data without blocking the page, and prepares forecast
 * steps (sea state, choice of cells, the hanging rule). Both globes on a page use the same worker and the same data.
 * Only a few steps are kept (fewer on phones), so all of them never sit in memory at once.
 */
import { buildGrid } from './globeGrid';
import { buildTriangles, type GlobeTriangles } from './globeTriangles';
import { readLand } from './globeLand';
import { openSource, type SeaSource } from '../data/source';
import { seaState, phaseOf } from './globeSeaState';
import { cellSlots, chooseCells } from './globeCells';
import { seaField } from './globeField';
import type { CellSlots } from '../types/CellSlots';
import { transitionList } from './globeHang';
import { cornerTexture, midTexture } from './globeTextures';
import type { CellSet } from '../types/CellSet';
import type { CellMode } from '../types/CellMode';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { GlobeLand } from '../types/GlobeLand';
import type { SeaField } from '../types/SeaField';
import type { SeaState } from '../types/SeaState';
import type { HangFinder } from '../types/HangFinder';

interface Entry {
  st: SeaState;
  sets: Partial<Record<CellMode, CellSet>>;
  /** The sea as it is drawn with each of these sets. */
  fields: Partial<Record<CellMode, SeaField>>;
}

let g: GlobeGrid;
let land: GlobeLand;
let source: SeaSource;
/** The step asked for before, to guess which way the time goes. */
let asked = 0;
let tri: GlobeTriangles;
let slots: CellSlots;
let keep = 12;
let warm: Float32Array | undefined;
const cache = new Map<number, Entry>();
/**
 * What each globe shows now, the start of its next change: the cell set, its surface lists exactly as they were made,
 * and whether they were made for rocking boats.
 */
const shown = new Map<number, { set: CellSet; lists: HangFinder; rock: boolean }>();
let ready: Promise<void> | null = null;

const bytesOf = (...xs: ArrayBufferView[]) => xs.reduce((s, x) => s + x.byteLength, 0);
function workerBytes(): number {
  let b = bytesOf(g.P, g.up, g.tris6, tri.sector, ...tri.corners);
  for (const l of [2, 3, 4, 5, 6] as const) b += bytesOf(g.L[l].C, g.L[l].nb);
  for (const l of [2, 3, 4, 5] as const) b += g.near[l].byteLength;
  for (const v of Object.values(g.over)) for (const o of Object.values(v)) if (o) b += o.byteLength;
  b += bytesOf(land.land, land.rgb, land.el);
  for (const e of cache.values()) {
    b += bytesOf(e.st.H, e.st.T, e.st.D, e.st.F, e.st.none);
    for (const f of Object.values(e.fields)) if (f) b += bytesOf(f.H, f.F, f.L);
    for (const s of Object.values(e.sets)) if (s) b += s.list.byteLength + Object.values(s.on).reduce((q, o) => q + (o ? o.byteLength : 0), 0) + (s.tris ? bytesOf(s.tris.items, s.tris.size) : 0);
  }
  return b;
}

async function entry(s: number): Promise<{ e: Entry; cached: boolean }> {
  const hit = cache.get(s);
  if (hit) {
    cache.delete(s);
    cache.set(s, hit);
    return { e: hit, cached: true };
  }
  const st = seaState(g, land.land, await source.step(s), warm);
  warm = phaseOf(st);
  const e: Entry = { st, sets: {}, fields: {} };
  cache.set(s, e);
  while (cache.size > keep) cache.delete(cache.keys().next().value!);
  return { e, cached: false };
}

async function init(landUrl: string, dataUrl: string, phone: boolean, now: number) {
  keep = phone ? 4 : 12;
  const t0 = performance.now();
  g = buildGrid();
  const t1 = performance.now();
  const res = await fetch(landUrl);
  if (!res.ok) throw new Error(`land.bin: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  land = readLand(bytes);
  const t2 = performance.now();
  source = await openSource(g, land.land, dataUrl, now);
  const t3 = performance.now();
  tri = buildTriangles(g);
  slots = cellSlots();
  const corners = cornerTexture(g, slots, tri);
  const mid = midTexture(g);
  const P = new Float32Array(g.P);
  const copy = { land: land.land.slice(), rgb: land.rgb.slice(), el: land.el.slice() };
  const timing = { grid: t1 - t0, land: t2 - t1, sea: t3 - t2, total: performance.now() - t0 };
  postMessage(
    { type: 'ready', shared: { P, corners, mid, land: copy, slots, kind: source.kind, run: source.run, moments: source.moments, timing, workerBytes: workerBytes() } },
    { transfer: [P.buffer, corners.data.buffer, mid.buffer, copy.land.buffer, copy.rgb.buffer, copy.el.buffer] },
  );
}

self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data;
  if (m.type === 'init') {
    // A failure is reported to the page, so the page can show the 2022 picture instead of waiting.
    ready ??= init(m.landUrl, m.dataUrl, m.phone, m.now).catch((e: unknown) => {
      postMessage({ type: 'error', message: e instanceof Error ? e.message : String(e) });
      throw e;
    });
    return;
  }
  if (m.type === 'step') {
    try {
      await ready;
    } catch {
      return;
    }
    const t0 = performance.now();
    let found: Awaited<ReturnType<typeof entry>>;
    try {
      found = await entry(m.step);
    } catch (e) {
      console.warn(e);
      postMessage({ type: 'step-failed', globe: m.globe, step: m.step });
      return;
    }
    const { e, cached } = found;
    const mode = m.mode as CellMode;
    const set = (e.sets[mode] ??= chooseCells(g, land.land, e.st, mode, slots, tri));
    const field = (e.fields[mode] ??= seaField(g, land.land, e.st, set.on, set.tris && { set: set.tris, grid: tri }));
    const was = m.now ? undefined : shown.get(m.globe);
    const rock = !!m.rock;
    // The lists "before" are the lists "after" the change before, unless the boats changed (then the gaps differ).
    const previous = was && was.rock === rock ? was.lists : null;
    const t = transitionList(g, land.land, slots, was?.set ?? null, set, { previous, now: !!m.now, rock }, tri);
    shown.set(m.globe, { set, lists: t.after, rock });
    const list = t.list.slice();
    const lists = t.lists;
    const H = e.st.H.slice(), T = e.st.T.slice(), D = e.st.D.slice(), F = e.st.F.slice(), none = e.st.none.slice();
    const drawn: SeaField = { H: field.H.slice(), F: field.F.slice(), L: field.L.slice() };
    postMessage(
      { type: 'step', reply: { globe: m.globe, req: m.req, step: m.step, list, lists, most: t.most, crowd: t.crowd, H, T, D, F, none, sizeBy: e.st.sizeBy, drawn, ms: performance.now() - t0, cached, workerBytes: workerBytes() } },
      { transfer: [list.buffer, lists.buffer, H.buffer, T.buffer, D.buffer, F.buffer, none.buffer, drawn.H.buffer, drawn.F.buffer, drawn.L.buffer] },
    );
    // Have the next two moments ready, in the direction the time goes.
    const way = m.step < asked ? -1 : 1;
    asked = m.step;
    source.prepare(m.step + way);
    source.prepare(m.step + 2 * way);
  }
};

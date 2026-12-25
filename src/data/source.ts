/**
 * Where the globe's waves come from, best first:
 * 1. site: the small files published with the page, made from ECMWF's data several times a day;
 * 2. direct: when those are missing or old, the browser reads ECMWF's files itself (about 1.2 MB per moment);
 * 3. made-up: when nothing can be reached, the test sea of the first version. The page says so.
 */
import { newestRun, readMoment } from './ecmwf';
import { frameStep, gunzip, packFrame } from './frame';
import { buildSampler, resample, type Sampler } from './resample';
import { HOUR, stamp, timeline, type Manifest, type Moment } from './timeline';
import { TestSea } from '../lib/testSea';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { WaveStep } from '../types/WaveStep';

export type SourceKind = 'site' | 'direct' | 'made-up';

export interface SeaSource {
  kind: SourceKind;
  /** The newest run, ms UTC; 0 for the made-up sea. */
  run: number;
  moments: Moment[];
  step(i: number): Promise<WaveStep>;
  /** Starts loading a moment that will probably be wanted soon. */
  prepare(i: number): void;
}

/** Files older than this are only used when ECMWF cannot be read directly. */
const OLD_HOURS = 30;

async function readManifest(url: string): Promise<Manifest | null> {
  try {
    const r = await fetch(`${url}manifest.json`, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const m = (await r.json()) as Manifest;
    return m.frames?.length ? m : null;
  } catch {
    return null;
  }
}

export async function openSource(g: GlobeGrid, land: Uint8Array, dataUrl: string, now: number): Promise<SeaSource> {
  const manifest = await readManifest(dataUrl);
  const age = manifest ? now - Date.parse(manifest.run) : Infinity;
  let kind: SourceKind = 'site';
  let run = manifest ? Date.parse(manifest.run) : 0;
  let moments: Moment[] = manifest ? manifest.frames.map((f) => ({ time: Date.parse(f.time), run: Date.parse(f.run), lead: f.lead })) : [];
  if (age > OLD_HOURS * HOUR) {
    const live = await newestRun(now);
    if (live !== null && live > run) {
      kind = 'direct';
      run = live;
      moments = timeline(live);
    }
  }
  if (!moments.length) {
    const sea = new TestSea(g, land);
    return {
      kind: 'made-up',
      run: 0,
      moments: Array.from({ length: sea.steps }, (_, i) => ({ time: i * sea.hours * HOUR, run: 0, lead: i * sea.hours })),
      step: async (i) => sea.step(i),
      prepare: () => {},
    };
  }

  let sampler: Sampler | undefined;
  const direct = async (m: Moment) => {
    const f = await readMoment(m);
    sampler ??= buildSampler(g.P, land, f.swh);
    return packFrame(resample(sampler, f.swh.values, f.mwp.values, f.mwd.values));
  };
  const file = async (m: Moment) => {
    // The run in the address: the same moment gets better as newer runs come in, and a kept copy must not hide that.
    const r = await fetch(`${dataUrl}${stamp(m.time)}.bin?run=${stamp(run)}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`${stamp(m.time)}.bin: HTTP ${r.status}`);
    return gunzip(new Uint8Array(await r.arrayBuffer()));
  };
  const load = (m: Moment) => (kind === 'site' ? file(m).catch(() => direct(m)) : direct(m));

  // Packed frames are small (87 kB each), so all of them may stay.
  const kept = new Map<number, Promise<Uint8Array>>();
  const packed = (i: number) => {
    let p = kept.get(i);
    if (!p) {
      p = load(moments[i]!);
      kept.set(i, p);
      p.catch(() => kept.delete(i)); // Ask again next time.
    }
    return p;
  };
  return {
    kind,
    run,
    moments,
    step: async (i) => frameStep(await packed(i), g.P, land),
    prepare: (i) => {
      if (moments[i]) void packed(i).catch(() => {});
    },
  };
}

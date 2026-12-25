/**
 * Makes the site's wave data: reads ECMWF's newest complete run (and the runs of the four days before it), puts height,
 * period and direction on the hexagons, and writes one small file per moment to public/data. Nothing is kept between
 * runs, so a failed run can simply be started again.
 * Usage: npm run data [-- <folder>]
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildGrid } from '../src/lib/globeGrid';
import { readLand } from '../src/lib/globeLand';
import { newestRun, readMoment } from '../src/data/ecmwf';
import { gzip, packFrame } from '../src/data/frame';
import { buildSampler, resample, type Sampler } from '../src/data/resample';
import { stamp, timeline, type Manifest } from '../src/data/timeline';

const out = process.argv[2] ?? 'public/data';
/** Moments read at the same time. */
const AT_ONCE = 6;
const TRIES = 4;

const t0 = Date.now();
const run = await newestRun(t0);
if (run === null) throw new Error('No complete ECMWF run found');
console.log(`Newest complete run: ${new Date(run).toISOString()}`);

const P = buildGrid().P;
const land = readLand(new Uint8Array(readFileSync('public/land.bin'))).land;
let sampler: Sampler | undefined;
const files = new Map<string, Uint8Array>();
const todo = timeline(run);
const queue = [...todo];
let highest = 0;

async function work() {
  for (let m = queue.shift(); m; m = queue.shift()) {
    for (let k = 1; ; k++)
      try {
        const f = await readMoment(m);
        sampler ??= buildSampler(P, land, f.swh);
        const sea = resample(sampler, f.swh.values, f.mwp.values, f.mwd.values);
        const filled = sea.height.reduce((n, h) => n + (h >= 0 ? 1 : 0), 0) / sea.height.length;
        // A sea that is mostly empty means that something changed at the source: better no update than a wrong one.
        if (filled < 0.8) throw new Error(`only ${Math.round(filled * 100)}% of the sea has waves`);
        for (const h of sea.height) if (h > highest) highest = h;
        files.set(`${stamp(m.time)}.bin`, await gzip(packFrame(sea)));
        break;
      } catch (e) {
        if (k === TRIES) throw new Error(`${stamp(m.time)} (run ${stamp(m.run)} + ${m.lead} h): ${e instanceof Error ? e.message : e}`);
        await new Promise((r) => setTimeout(r, 2000 * k * k));
      }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work));

// Only now, with everything read, replace the old files.
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^\d{10}\.bin$/.test(f)) rmSync(join(out, f));
let bytes = 0;
for (const [name, b] of files) {
  writeFileSync(join(out, name), b);
  bytes += b.length;
}
const iso = (t: number) => new Date(t).toISOString();
const manifest: Manifest = { run: iso(run), made: iso(Date.now()), frames: todo.map((m) => ({ time: iso(m.time), run: iso(m.run), lead: m.lead })) };
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest));
console.log(`${files.size} moments, ${(bytes / 1e6).toFixed(1)} MB, highest waves ${highest.toFixed(1)} m, ${Math.round((Date.now() - t0) / 1000)} s`);

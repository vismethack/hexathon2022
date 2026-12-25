/**
 * ECMWF's open data (CC BY 4.0). Each file holds one forecast hour; a small index beside it says where each field starts,
 * so only the three fields needed are read. Google's copy comes first: it keeps older runs and allows reading from a web
 * page. ECMWF's own server keeps the last few days.
 */
import { readGrib, type GribField } from './grib';
import { AHEAD_HOURS, recentRuns, stamp, type Moment } from './timeline';

const PLACES = ['https://storage.googleapis.com/ecmwf-open-data', 'https://data.ecmwf.int/forecasts'];

/** Significant height, mean period, mean direction (where waves come from), with their GRIB numbers. */
const FIELDS = { swh: '10.0.3', mwp: '10.0.15', mwd: '10.0.14' } as const;
type Name = keyof typeof FIELDS;

const pathOf = (m: Pick<Moment, 'run' | 'lead'>) => {
  const s = stamp(m.run), day = s.slice(0, 8), hour = s.slice(8);
  return `${day}/${hour}z/ifs/0p25/wave/${day}${hour}0000-${m.lead}h-wave-fc`;
};

/** The newest run whose forecast is out in full, or null. */
export async function newestRun(now: number): Promise<number | null> {
  for (const place of PLACES)
    for (const run of recentRuns(now)) {
      try {
        const r = await fetch(`${place}/${pathOf({ run, lead: AHEAD_HOURS })}.index`, { signal: AbortSignal.timeout(15000) });
        if (r.ok) return run;
      } catch {
        break; // This place cannot be reached: try the next one.
      }
    }
  return null;
}

async function part(url: string, from: number, size: number): Promise<Uint8Array> {
  const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + size - 1}` }, signal: AbortSignal.timeout(45000) });
  if (r.status !== 206) throw new Error(`${url}: HTTP ${r.status} for a part`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.length !== size) throw new Error(`${url}: ${b.length} bytes, expected ${size}`);
  return b;
}

async function readFrom(place: string, m: Pick<Moment, 'run' | 'lead'>): Promise<Record<Name, GribField>> {
  const base = `${place}/${pathOf(m)}`;
  const r = await fetch(`${base}.index`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${base}.index: HTTP ${r.status}`);
  const rows = (await r.text()).trim().split('\n').map((l) => JSON.parse(l) as { param: string; _offset: number; _length: number });
  const one = async (name: Name) => {
    const row = rows.find((x) => x.param === name);
    if (!row) throw new Error(`${base}: no ${name}`);
    const f = readGrib(await part(`${base}.grib2`, row._offset, row._length));
    if (f.parameter !== FIELDS[name]) throw new Error(`${base}: ${name} holds parameter ${f.parameter}`);
    return f;
  };
  const [swh, mwp, mwd] = await Promise.all([one('swh'), one('mwp'), one('mwd')]);
  return { swh, mwp, mwd };
}

/** The three fields of one forecast hour. */
export async function readMoment(m: Pick<Moment, 'run' | 'lead'>): Promise<Record<Name, GribField>> {
  let last: unknown;
  for (const place of PLACES)
    try {
      return await readFrom(place, m);
    } catch (e) {
      last = e;
    }
  throw last;
}

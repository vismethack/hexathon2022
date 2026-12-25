/**
 * Reads one GRIB2 message of ECMWF's open data: a regular latitude/longitude grid with CCSDS packing (template 5.42) and
 * an optional bitmap. Anything else is refused with a clear message, never guessed.
 */
import { decodeAec } from './aec';

export interface GribField {
  /** Discipline, category and number of the parameter, e.g. "10.0.3". */
  parameter: string;
  /** Points along a parallel (from lon0 eastwards) and rows (from the north pole southwards). */
  ni: number;
  nj: number;
  /** Longitude of the first column, degrees. */
  lon0: number;
  /** Degrees between points. */
  step: number;
  /** ni x nj values, row by row; NaN where the model has none (land, and a little of the sea). */
  values: Float32Array;
}

export function readGrib(b: Uint8Array): GribField {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 16 || v.getUint32(0) !== 0x47524942 || b[7] !== 2) throw new Error('GRIB: not a GRIB2 message');
  const discipline = b[6]!;
  /** GRIB stores negative numbers as a sign bit and a size. */
  const signed16 = (at: number) => {
    const x = v.getUint16(at);
    return x & 0x8000 ? -(x & 0x7fff) : x;
  };
  let parameter = '', ni = 0, nj = 0, lon0 = 0, step = 0;
  let count = 0, ref = 0, bin = 0, dec = 0, bits = 0, flags = 0, block = 0, rsi = 0;
  let map: Uint8Array | null = null;
  let packed: Uint8Array | null = null;
  for (let p = 16; p + 5 <= b.length && v.getUint32(p) !== 0x37373737; ) {
    const size = v.getUint32(p), section = b[p + 4]!;
    if (size < 5 || p + size > b.length) throw new Error('GRIB: a section is cut off');
    if (section === 3) {
      if (v.getUint16(p + 12) !== 0) throw new Error('GRIB: not a regular latitude/longitude grid');
      ni = v.getUint32(p + 30);
      nj = v.getUint32(p + 34);
      const lat0 = v.getUint32(p + 46) / 1e6;
      lon0 = v.getUint32(p + 50) / 1e6;
      step = v.getUint32(p + 63) / 1e6;
      if (lat0 !== 90 || b[p + 71] !== 0 || Math.abs(step * ni - 360) > 1e-6 || Math.abs(step * (nj - 1) - 180) > 1e-6) throw new Error('GRIB: not a whole globe from north to south');
    } else if (section === 4) parameter = `${discipline}.${b[p + 9]}.${b[p + 10]}`;
    else if (section === 5) {
      const template = v.getUint16(p + 9);
      if (template !== 42) throw new Error(`GRIB: packing 5.${template} is not supported`);
      count = v.getUint32(p + 5);
      ref = v.getFloat32(p + 11);
      bin = signed16(p + 15);
      dec = signed16(p + 17);
      bits = b[p + 19]!;
      flags = b[p + 21]!;
      block = b[p + 22]!;
      rsi = v.getUint16(p + 23);
    } else if (section === 6) {
      if (b[p + 5] === 0) map = b.subarray(p + 6, p + size);
      else if (b[p + 5] !== 255) throw new Error('GRIB: this kind of bitmap is not supported');
    } else if (section === 7) packed = b.subarray(p + 5, p + size);
    p += size;
  }
  if (!ni || !packed) throw new Error('GRIB: the message is not complete');
  const n = ni * nj;
  if (!map && count !== n) throw new Error('GRIB: the number of values does not fit the grid');
  const raw = bits ? decodeAec(packed, count, { bits, block, rsi, flags }) : null;
  const up = 2 ** bin, down = 10 ** -dec;
  const values = new Float32Array(n).fill(NaN);
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (map && !((map[i >> 3]! >> (7 - (i & 7))) & 1)) continue;
    values[i] = (ref + (raw ? raw[k]! : 0) * up) * down;
    k++;
  }
  if (k !== count) throw new Error('GRIB: the bitmap and the number of values do not agree');
  return { parameter, ni, nj, lon0, step, values };
}

/**
 * The land of the globe from land.bin (handoff v7): one bit per level-6 cell, lowest bit first, 1 = land; then four
 * bytes for each land cell, in cell order: red, green, blue, height.
 */
import { N6 } from './globeGrid';
import type { GlobeLand } from '../types/GlobeLand';

export function readLand(b: Uint8Array): GlobeLand {
  const land = new Uint8Array(N6);
  const rgb = new Uint8Array(N6 * 3);
  const el = new Float32Array(N6);
  let o = Math.ceil(N6 / 8);
  for (let i = 0; i < N6; i++) {
    if ((b[i >> 3]! >> (i & 7)) & 1) {
      land[i] = 1;
      rgb[i * 3] = b[o]!;
      rgb[i * 3 + 1] = b[o + 1]!;
      rgb[i * 3 + 2] = b[o + 2]!;
      el[i] = b[o + 3]! / 255;
      o += 4;
    }
  }
  if (o !== b.length) throw new Error(`land.bin: ${b.length} bytes, expected ${o}`);
  return { land, rgb, el };
}

/** Number of land cells. */
export const landCount = (l: GlobeLand) => l.land.reduce((s, v) => s + v, 0);

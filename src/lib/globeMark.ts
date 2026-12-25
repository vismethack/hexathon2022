/**
 * Which hexagon of the instance list lies at a place? The hexagons change size as the time goes on, so the place is what
 * is remembered, and its hexagon is looked up again after every step.
 */
import { ENTRY } from './globeHang';
import { cornersAt } from './globeCells';
import type { GlobeShared } from '../types/GlobeShared';

type V3 = readonly [number, number, number];

/** Positions in `list` of the hexagon at `v` after the change, and of the one that leaves during it (-1: none). */
export function hexagonAt(list: Uint32Array, shared: Pick<GlobeShared, 'P' | 'slots'> & { corners: { data: Float32Array } }, v: V3): { stays: number; leaves: number } {
  // Of all that contain the place the largest (the lowest slot) is on top; otherwise the one that is nearest to it.
  const best = [-1, -1], slot = [Infinity, Infinity], margin = [-Infinity, -Infinity];
  const c = new Float64Array(18);
  for (let i = 0; i < list.length; i += ENTRY) {
    const w = list[i + 1]!, mode = (w >>> 20) & 7;
    const sides = cornersAt(shared.slots, shared.corners.data, shared.P, w & 1048575, c);
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < sides * 3; k += 3) {
      x += c[k]!;
      y += c[k + 1]!;
      z += c[k + 2]!;
    }
    const l = Math.hypot(x, y, z);
    const reach = (x * c[0]! + y * c[1]! + z * c[2]!) / l;
    if ((x * v[0] + y * v[1] + z * v[2]) / l < reach - (1 - reach) * 0.3) continue;
    // The edges as planes through the centre of the globe: how far inside all of them is the place?
    let inside = Infinity;
    for (let k = 0; k < sides; k++) {
      const a = k * 3, b = ((k + 1) % sides) * 3;
      const nx = c[a + 1]! * c[b + 2]! - c[a + 2]! * c[b + 1]!;
      const ny = c[a + 2]! * c[b]! - c[a]! * c[b + 2]!;
      const nz = c[a]! * c[b + 1]! - c[a + 1]! * c[b]!;
      const n = Math.hypot(nx, ny, nz);
      if (n < 1e-9) continue; // Pentagons repeat a corner.
      const side = nx * x + ny * y + nz * z > 0 ? 1 : -1;
      inside = Math.min(inside, (side * (nx * v[0] + ny * v[1] + nz * v[2])) / n);
    }
    const g = mode === 1 || mode === 3 ? 1 : 0;
    const s = inside >= 0 ? w & 1048575 : Infinity;
    if (s < slot[g]! || (s === slot[g] && inside > margin[g]!)) {
      best[g] = i;
      slot[g] = s;
      margin[g] = inside;
    }
  }
  // One that only comes near does not count as leaving.
  return { stays: best[0]!, leaves: slot[1] === Infinity ? -1 : best[1]! };
}

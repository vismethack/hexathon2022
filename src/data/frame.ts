/**
 * One moment of the sea in the site's own small format: for each sea hexagon (level 6, grid order, land left out) one
 * byte of height (0.1 m), then for all of them one byte of period (0.1 s), then one of direction (360/256 degrees).
 * Height 255 means that the model has no waves there. The files are gzipped.
 */
import { N6 } from '../lib/globeGrid';
import type { WaveStep } from '../types/WaveStep';

export interface SeaFrame {
  /** Significant wave height, metres; NaN where there is none. */
  height: Float32Array;
  /** Mean wave period, seconds. */
  period: Float32Array;
  /** Where the waves come from, degrees clockwise from north. */
  from: Float32Array;
}

export const NONE = 255;
const byte = (v: number) => Math.max(0, Math.min(254, Math.round(v * 10)));

export function packFrame(f: SeaFrame): Uint8Array<ArrayBuffer> {
  const n = f.height.length;
  const b = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (!(f.height[i]! >= 0)) {
      b[i] = NONE;
      continue;
    }
    b[i] = byte(f.height[i]!);
    b[n + i] = byte(f.period[i]!);
    b[2 * n + i] = Math.round((f.from[i]! * 256) / 360) & 255;
  }
  return b;
}

/** A packed frame as the globe wants it: at every level-6 point, with the direction of travel as a vector. */
export function frameStep(b: Uint8Array, P: ArrayLike<number>, land: Uint8Array): WaveStep {
  const height = new Float32Array(N6), period = new Float32Array(N6), direction = new Float32Array(N6 * 3), none = new Uint8Array(N6);
  let n = 0;
  for (let i = 0; i < N6; i++) if (!land[i]) n++;
  if (b.length !== n * 3) throw new Error(`Frame: ${b.length} bytes, expected ${n * 3}`);
  for (let i = 0, k = 0; i < N6; i++) {
    if (land[i]) continue;
    if (b[k] === NONE) {
      none[i] = 1;
      period[i] = 4;
    } else {
      height[i] = b[k]! / 10;
      period[i] = Math.max(1, b[n + k]! / 10);
      // Waves from the north travel south: the opposite of "from".
      const a = (b[2 * n + k]! * 2 * Math.PI) / 256;
      const e = -Math.sin(a), no = -Math.cos(a);
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      const l = Math.hypot(x, z);
      if (l > 1e-6) {
        // East is (z, 0, -x) / l and north is (-x y, l l, -y z) / l.
        direction[i * 3] = (e * z - no * x * y) / l;
        direction[i * 3 + 1] = no * l;
        direction[i * 3 + 2] = (-e * x - no * y * z) / l;
      }
    }
    k++;
  }
  return { height, period, direction, none };
}

/** Packs or unpacks gzip with what browsers and Node both have. */
async function through(b: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t)).arrayBuffer());
}
export const gzip = (b: Uint8Array<ArrayBuffer>) => through(b, new CompressionStream('gzip'));
export const gunzip = (b: Uint8Array<ArrayBuffer>) => through(b, new DecompressionStream('gzip'));

/**
 * A test sea (handoff v7, engine.js: TestSea): made-up storms, but swell spreads the way it does in deep water, so long
 * waves arrive first. It is one WaveSource among possible others; nothing else in the globe knows it is made up.
 */
import { N5, nearestCell } from './globeGrid';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { WaveSource } from '../types/WaveSource';
import type { WaveStep } from '../types/WaveStep';

type V3 = [number, number, number];
interface Storm {
  a: V3;
  b: V3;
  H: number;
  t: number;
}
interface Swell {
  D: Float32Array;
  V: Float32Array;
  T: Float32Array;
}

/** Storms: start (lat, lon), end (lat, lon), height (m), time of the peak (hours). */
const STORMS: [number, number, number, number, number, number][] = [
  [52, -38, 58, -14, 10.5, 30],
  [-54, 20, -56, 62, 11.5, 54],
  [-53, -128, -55, -92, 11, 12],
  [41, 164, 49, -172, 9.5, 66],
  [-48, 150, -52, 178, 9, 96],
  [44, -62, 53, -34, 8.5, 108],
];

const at = (la: number, lo: number): V3 => {
  la *= Math.PI / 180;
  lo *= Math.PI / 180;
  return [Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)];
};

export class TestSea implements WaveSource {
  readonly steps = 41;
  readonly hours = 3;
  readonly points = N5;
  private open: Float32Array;
  private storms: Storm[];
  private swell: Swell[];
  private last = 0;

  constructor(
    private g: GlobeGrid,
    private land: Uint8Array,
  ) {
    const N = N5;
    const P = g.P;
    const nb = g.L[5].nb;
    // How open the sea is around each point: 1 far from land, less near coasts.
    let a = new Float32Array(N);
    for (let i = 0; i < N; i++) a[i] = land[i] ? 0 : 1;
    for (let r = 0; r < 9; r++) {
      const b = a.slice();
      for (let i = 0; i < N; i++) {
        if (land[i]) {
          b[i] = 0;
          continue;
        }
        let s = a[i]!, c = 1;
        for (let k = 0; k < 6; k++) {
          const j = nb[i * 6 + k]!;
          if (j >= 0) {
            s += a[j]!;
            c++;
          }
        }
        b[i] = s / c;
      }
      a = b;
    }
    this.open = a;
    this.storms = STORMS.map(([a1, b1, c1, d1, H, t]) => ({ a: at(a1, b1), b: at(c1, d1), H, t }));
    this.swell = this.storms.map((s) => {
      const p = s.a.map((v, k) => (v + s.b[k]!) / 2);
      const l = Math.hypot(...p);
      const c = p.map((v) => v / l) as V3;
      const D = new Float32Array(N), V = new Float32Array(N), T = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        if (land[i]) continue;
        const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
        const dt = x * c[0] + y * c[1] + z * c[2];
        D[i] = Math.acos(Math.max(-1, Math.min(1, dt))) * 6371;
        // Land between the storm and the point shades the swell.
        const m = Math.max(3, Math.ceil(D[i]! / 260));
        let seen = 1;
        for (let k = 1; k < m; k++) {
          const u = k / m;
          const q = this.find(c[0] + (x - c[0]) * u, c[1] + (y - c[1]) * u, c[2] + (z - c[2]) * u);
          if (land[q]) seen *= 0.25;
        }
        V[i] = seen;
        const tx = x * dt - c[0], ty = y * dt - c[1], tz = z * dt - c[2];
        const l2 = Math.hypot(tx, ty, tz) || 1;
        T[i * 3] = tx / l2;
        T[i * 3 + 1] = ty / l2;
        T[i * 3 + 2] = tz / l2;
      }
      for (let r = 0; r < 3; r++) {
        const b = V.slice();
        for (let i = 0; i < N; i++)
          if (!land[i]) {
            let q = b[i]!, e = 1;
            for (let k = 0; k < 6; k++) {
              const j = nb[i * 6 + k]!;
              if (j >= 0 && !land[j]) {
                q += b[j]!;
                e++;
              }
            }
            V[i] = q / e;
          }
      }
      return { D, V, T };
    });
  }

  private find(x: number, y: number, z: number): number {
    this.last = nearestCell(this.g, 5, x, y, z, this.last);
    return this.last;
  }

  step(s: number): WaveStep {
    const N = N5;
    const P = this.g.P;
    const H = new Float32Array(N), T = new Float32Array(N), D = new Float32Array(N * 3);
    const t = s * this.hours;
    for (let i = 0; i < N; i++) {
      if (this.land[i]) continue;
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      const o = this.open[i]!;
      const ex = z, ez = -x, el = Math.hypot(ex, ez) || 1;
      const belt = Math.exp(-Math.pow((y + 0.8) / 0.17, 2));
      const north = Math.exp(-Math.pow((y - 0.72) / 0.16, 2));
      let e = 0, pt = 0, vx = 0, vy = 0, vz = 0;
      const put = (h: number, p: number, ax: number, ay: number, az: number) => {
        const w = h * h;
        e += w;
        pt += w * p;
        vx += w * ax;
        vy += w * ay;
        vz += w * az;
      };
      // Trade winds and the westerlies.
      const trade = Math.abs(y) < 0.5 ? -1 : 1;
      put(0.7 + 2.5 * belt + 0.9 * north, 5.5 + 5.2 * belt + 2.6 * north, (trade * ex) / el, 0, (trade * ez) / el);
      this.storms.forEach((q, k) => {
        const u = Math.max(0, Math.min(1, (t - q.t + 30) / 60));
        const cx = q.a[0] + (q.b[0] - q.a[0]) * u, cy = q.a[1] + (q.b[1] - q.a[1]) * u, cz = q.a[2] + (q.b[2] - q.a[2]) * u;
        const l = Math.hypot(cx, cy, cz);
        const r = Math.acos(Math.min(1, (x * cx + y * cy + z * cz) / l)) * 6371;
        const life = Math.exp(-Math.pow((t - q.t) / 30, 2));
        const w = q.H * life * Math.exp(-Math.pow(r / 900, 2));
        if (w > 0.2) put(w, 9 + (3.4 * w) / q.H, ex / el, 0, ez / el);
        // Swell: a period of p arrives at distance D after age a (deep-water group speed).
        const W = this.swell[k]!;
        const a = t - q.t + 40;
        if (a > 4) {
          const p = (4 * Math.PI * W.D[i]! * 1000) / (9.81 * a * 3600);
          const h = ((q.H * 0.5 * W.V[i]!) / (1 + W.D[i]! / 5200)) * Math.exp(-Math.pow((p - 14.5) / 4.2, 2));
          if (h > 0.15) put(h, Math.min(19, p), W.T[i * 3]!, W.T[i * 3 + 1]!, W.T[i * 3 + 2]!);
        }
      });
      const f = 0.28 + 0.72 * Math.min(1, o * 1.25);
      H[i] = Math.sqrt(e) * f;
      T[i] = Math.max(3, (pt / e) * (0.45 + 0.55 * Math.min(1, o * 1.3)));
      const l = Math.hypot(vx, vy, vz) || 1;
      D[i * 3] = vx / l;
      D[i * 3 + 1] = vy / l;
      D[i * 3 + 2] = vz / l;
    }
    return { height: H, period: T, direction: D };
  }
}

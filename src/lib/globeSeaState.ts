/** One forecast step, spread to every level-6 point (handoff v7, engine.js: HexGlobe.state). */
import { N5, N6 } from './globeGrid';
import type { GlobeGrid } from '../types/GlobeGrid';
import type { SeaState } from '../types/SeaState';
import type { WaveStep } from '../types/WaveStep';

/**
 * Spreads a step of the wave source (level 5) to level 6, and solves one phase for the whole sea whose slope follows the
 * wave direction as well as it can. `warm` is the phase of the step before, if known: it makes the next phase a small
 * change, so the waves move on smoothly.
 */
/**
 * The hexagon sizes were set for the period of the dominant waves (the test sea). ECMWF's mean period is shorter: in a
 * typical sea about 0.86 of it. Without this, long swell would hardly ever get the largest hexagons.
 */
const MEAN_TO_PEAK = 1 / 0.86;

/** Real data comes at level 6 already: then only the phase is worked out here. */
export function seaState(g: GlobeGrid, land: Uint8Array, f: WaveStep, warm?: Float32Array): SeaState {
  const N = N6, M = N5, P = g.P, nb = g.L[5].nb;
  const H = new Float32Array(N), T = new Float32Array(N), D = new Float32Array(N * 3), F = new Float32Array(N);
  H.set(f.height);
  T.set(f.period);
  D.set(f.direction);
  const full = f.height.length === N;
  const none = f.none ?? new Uint8Array(N);
  const phi = warm ? warm.slice() : new Float32Array(M);
  const grad = new Float32Array(M * 6);
  for (let i = 0; i < M; i++)
    if (!land[i])
      for (let k = 0; k < 6; k++) {
        const j = nb[i * 6 + k]!;
        if (j < 0 || land[j]) continue;
        const q = 5 + 34 / Math.max(4, (T[i]! + T[j]!) / 2);
        grad[i * 6 + k] =
          q * 0.5 * ((D[i * 3]! + D[j * 3]!) * (P[j * 3]! - P[i * 3]!) + (D[i * 3 + 1]! + D[j * 3 + 1]!) * (P[j * 3 + 1]! - P[i * 3 + 1]!) + (D[i * 3 + 2]! + D[j * 3 + 2]!) * (P[j * 3 + 2]! - P[i * 3 + 2]!));
      }
  for (let r = warm ? 40 : 420; r > 0; r--)
    for (let i = 0; i < M; i++) {
      if (land[i]) continue;
      let s = 0, c = 0;
      for (let k = 0; k < 6; k++) {
        const j = nb[i * 6 + k]!;
        if (j < 0 || land[j]) continue;
        s += phi[j]! - grad[i * 6 + k]!;
        c++;
      }
      if (c) phi[i]! += 1.75 * (s / c - phi[i]!);
    }
  F.set(phi);
  for (let i = M; i < N; i++) {
    if (land[i]) continue;
    const a = g.up[i * 2]!, b = g.up[i * 2 + 1]!;
    const u = land[a] ? b : a, v = land[b] ? a : b;
    if (land[u] || land[v]) {
      if (!full) {
        H[i] = 0.8;
        T[i] = 4;
      }
      continue;
    }
    F[i] = (F[u]! + F[v]!) / 2;
    if (full) continue;
    H[i] = (H[u]! + H[v]!) / 2;
    T[i] = (T[u]! + T[v]!) / 2;
    for (let c = 0; c < 3; c++) D[i * 3 + c] = (D[u * 3 + c]! + D[v * 3 + c]!) / 2;
  }
  return { H, T, D, F, none, sizeBy: full ? MEAN_TO_PEAK : 1 };
}

/** The phase of level 5 of a state, to warm-start the next step. */
export const phaseOf = (s: SeaState) => s.F.slice(0, N5);

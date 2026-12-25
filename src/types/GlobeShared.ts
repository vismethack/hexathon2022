import type { CellSlots } from './CellSlots';
import type { GlobeLand } from './GlobeLand';
import type { Moment } from '../data/timeline';
import type { SourceKind } from '../data/source';

/** What both globes on a page share, sent once by the worker. */
export interface GlobeShared {
  /** Level-6 points, 3 per point. */
  P: Float32Array;
  corners: { data: Float32Array; width: number; height: number };
  mid: Float32Array;
  land: GlobeLand;
  slots: CellSlots;
  /** Where the waves come from, the newest run (ms UTC) and the moments the time slider goes through. */
  kind: SourceKind;
  run: number;
  moments: Moment[];
  /** Milliseconds: grids, land, sea; and the bytes the worker keeps. */
  timing: { grid: number; land: number; sea: number; total: number };
  workerBytes: number;
}


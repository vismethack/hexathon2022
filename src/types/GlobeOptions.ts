import type { CellMode } from './CellMode';
import type { GlobeLook } from './GlobeLook';
import type { GlobeView } from './GlobeView';

export interface GlobeOptions {
  view: GlobeView;
  step: number;
  mode: CellMode;
  look: GlobeLook;
  move: boolean;
  /** 1 for rocking boats, 0 for pistons. */
  rock: number;
  /** Seconds a change between steps takes. */
  fade: number;
  /** Linear change instead of an eased one. */
  even: boolean;
}

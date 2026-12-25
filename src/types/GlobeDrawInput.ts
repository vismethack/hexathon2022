import type { GlobeView } from './GlobeView';

export interface DrawInput {
  view: GlobeView;
  /** 0..1 eased from the step before to the step after. */
  mix: number;
  time: number;
  motion: boolean;
  rock: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
  /** Cells whose centre lies further behind the edge than this (dot with the view direction) are skipped. */
  cull: number;
  /** Positions in the instance list of the hexagons with a ring around them (globeMark.ts). */
  marks: number[];
}

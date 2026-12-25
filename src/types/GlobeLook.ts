/** How the globe draws the sea (the switches). */
export interface GlobeLook {
  /** Hexagon height: the height of the waves raises the cells. */
  rise: boolean;
  /** Color: waves higher than the limit turn orange ('none' when off). */
  color: 'none' | 'height' | 'period';
  limit: number;
}

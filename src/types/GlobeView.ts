/** Where the globe sits and how it turns. */
export interface GlobeView {
  lon: number;
  lat: number;
  zoom: number;
  /** Shift of the centre, in clip units. */
  cx: number;
  cy: number;
  /** How much wider than high the globe may be fitted (the close view uses 2.6). */
  fit: number;
}

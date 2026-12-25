/** What a place reads out. */
export type GlobeReading = { land: true; n: number } | { land: false; n: number; none: true } | { land: false; n: number; none: false; h: number; t: number; from: number };

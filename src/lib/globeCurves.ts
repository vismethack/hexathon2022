/**
 * From wave height in metres to the globe (handoff v9, README section 2): both on a log curve, so small waves show and
 * the highest ones (11.4 m) stay as they were. All lengths are shares of the globe's radius.
 */
const curve = (top: number, bend: number) => {
  const k = top / Math.log(1 + 11.4 / bend);
  return (h: number) => k * Math.log(1 + Math.max(0, h) / bend);
};

/** How high a hexagon stands (before: 0.0075 h). */
export const STAND = curve(0.0855, 6);
/** How far it moves up and down (before: 0.003 + 0.0024 h); this curve bends more, so a calm sea still moves. */
export const SWELL = curve(0.0304, 0.3);
/** With "Hexagon height" off. */
export const FLAT_STAND = 0.012;
export const FLAT_SWELL = 0.009;
/** The largest movement, for the light on crests and in troughs. */
export const SWELL_TOP = 0.0304;
/** Rocking boats tilt by the square of the movement divided by this, in place of the movement. */
export const TILT_SCALE = 0.036;
/**
 * The bevel of a hexagon's top: as wide as it is deep, so 45 degrees (handoff v14). Levels 2 to 5 have a real one; the
 * smallest hexagons (level 6) are a few pixels wide, so theirs is only drawn by the light.
 */
export const BEVEL: Record<2 | 3 | 4 | 5 | 6, number> = { 2: 0.0062, 3: 0.0048, 4: 0.0031, 5: 0.0017, 6: 0 };
/** How much lower a smaller hexagon stays than the bottom of a larger one's bevel. */
export const GAP = 0.0004;
/**
 * A hexagon that is itself held back by a larger one has a slightly bent top, but is drawn flat between its corners. The
 * smaller ones beside it stay lower by this much more, for each of its levels (measured by the rule test).
 */
export const BENT: Record<2 | 3 | 4 | 5, number> = { 2: 0, 3: 0.0046, 4: 0.0023, 5: 0.0005 };
/** Lowest land (before 0.016). */
export const LAND_BASE = 0.021;
/** The dark core under the sea and the bottom of the prisms (before 0.945 and 0.935). */
export const CORE = 0.885;
export const BASE = 0.875;

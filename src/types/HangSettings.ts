import type { HangFinder } from './HangFinder';

/** What a change from one cell set to the next needs besides the sets (handoff v9, engine.js: to). */
export interface HangSettings {
  /** The lists of the change before, exactly as they were made: the lists "before" this change. Null at the start. */
  previous: HangFinder | null;
  /** No change (the first step, or a jump without a fade). */
  now: boolean;
  /** Rocking boats. */
  rock: boolean;
}

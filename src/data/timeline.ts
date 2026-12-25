/**
 * Which forecast run shows which moment. ECMWF starts a run every six hours; each has a file every three hours. The past
 * is put together from the first hours of the runs of that time (hour 0 is the model's best estimate of the sea at
 * that moment, hour 3 a very short forecast); everything after the newest run is that run's forecast.
 */
export const HOUR = 3600e3;
export const STEP_HOURS = 3;
export const RUN_HOURS = 6;
export const PAST_HOURS = 96;
export const AHEAD_HOURS = 144;

export interface Moment {
  /** The time shown, ms UTC. */
  time: number;
  /** The run it comes from, ms UTC. */
  run: number;
  /** Hours into that run. */
  lead: number;
}

export function timeline(run: number): Moment[] {
  const out: Moment[] = [];
  for (let h = -PAST_HOURS; h <= AHEAD_HOURS; h += STEP_HOURS) {
    const time = run + h * HOUR;
    const from = h >= 0 ? run : Math.floor(time / (RUN_HOURS * HOUR)) * RUN_HOURS * HOUR;
    out.push({ time, run: from, lead: Math.round((time - from) / HOUR) });
  }
  return out;
}

/** The newest run that can have started by now, and the ones before it. */
export function recentRuns(now: number, count = 6): number[] {
  const last = Math.floor(now / (RUN_HOURS * HOUR)) * RUN_HOURS * HOUR;
  return Array.from({ length: count }, (_, i) => last - i * RUN_HOURS * HOUR);
}

/** The moment nearest to a time. */
export function nearestMoment(times: ArrayLike<number>, now: number): number {
  let b = 0;
  for (let i = 1; i < times.length; i++) if (Math.abs(times[i]! - now) < Math.abs(times[b]! - now)) b = i;
  return b;
}

/** 2026122506 for a time. */
export const stamp = (t: number) => new Date(t).toISOString().slice(0, 13).replace(/\D/g, '');

/** What the site publishes beside its frames (data/manifest.json). */
export interface Manifest {
  /** The newest run used, ISO time. */
  run: string;
  /** When the frames were made, ISO time. */
  made: string;
  /** Each frame: its time (the file name is <stamp>.bin), the run it comes from, and the hours into it. */
  frames: { time: string; run: string; lead: number }[];
}

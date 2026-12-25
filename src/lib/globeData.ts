/**
 * The page side of the globe's worker: one worker per page, shared by every globe. Each globe asks for steps; when it
 * asks faster than the worker answers, only its latest wish is kept.
 */
import type { GlobeShared } from '../types/GlobeShared';
import type { GlobeStepReply } from '../types/GlobeStepReply';
import type { CellMode } from '../types/CellMode';

let worker: Worker | null = null;
let shared: Promise<GlobeShared> | null = null;
const waiting = new Map<number, { step: (r: GlobeStepReply) => void; fail: (step: number) => void }>();
const busy = new Set<number>();
/** What a globe asks for: a step, how its cells are chosen, and the switches the surface lists depend on. */
type Wish = { step: number; mode: CellMode; now: boolean; rock: boolean };
const next = new Map<number, Wish>();
let req = 0;
let globes = 0;

/** Starts the worker (once) and resolves with the shared grids, land and sea. */
export function globeShared(landUrl: string, dataUrl: string): Promise<GlobeShared> {
  if (shared) return shared;
  try {
    worker = new Worker(new URL('./globeWorker.ts', import.meta.url), { type: 'module' });
  } catch (e) {
    shared = Promise.reject(e instanceof Error ? e : new Error(String(e)));
    return shared;
  }
  shared = new Promise((resolve, reject) => {
    // The worker could not start (script not loaded) or could not build the globe (land.bin missing): say so.
    worker!.addEventListener('error', (e) => reject(new Error(e.message || 'The globe worker did not start')));
    worker!.addEventListener('messageerror', () => reject(new Error('The globe worker sent unreadable data')));
    worker!.addEventListener('message', (ev: MessageEvent) => {
      const m = ev.data;
      if (m.type === 'error') reject(new Error(m.message));
      if (m.type === 'ready') resolve(m.shared as GlobeShared);
      if (m.type === 'step') {
        const r = m.reply as GlobeStepReply;
        waiting.get(r.globe)?.step(r);
        goOn(r.globe);
      }
      // This moment could not be loaded: the globe keeps what it shows and may ask again.
      if (m.type === 'step-failed') {
        if (!next.has(m.globe)) waiting.get(m.globe)?.fail(m.step);
        goOn(m.globe);
      }
    });
  });
  const phone = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  worker.postMessage({ type: 'init', landUrl, dataUrl, phone, now: Date.now() });
  return shared;
}

/** The worker is free again: send the wish that came in meanwhile. */
function goOn(globe: number) {
  busy.delete(globe);
  const n = next.get(globe);
  if (!n) return;
  next.delete(globe);
  send(globe, n);
}

function send(globe: number, w: Wish) {
  busy.add(globe);
  worker!.postMessage({ type: 'step', globe, ...w, req: ++req });
}

/** A new globe: its replies go to `onStep`, steps that could not be loaded to `onFail`. */
export function joinGlobe(onStep: (r: GlobeStepReply) => void, onFail: (step: number) => void): { id: number; ask: (w: Omit<Wish, 'now'> & { now?: boolean }) => void; leave: () => void } {
  const id = ++globes;
  waiting.set(id, { step: onStep, fail: onFail });
  return {
    id,
    ask: (w) => {
      const wish: Wish = { ...w, now: !!w.now };
      if (busy.has(id)) {
        // A newer wish replaces an older one that has not been sent; "now" stays if any wish had it.
        next.set(id, { ...wish, now: wish.now || !!next.get(id)?.now });
        return;
      }
      send(id, wish);
    },
    leave: () => {
      waiting.delete(id);
      next.delete(id);
    },
  };
}

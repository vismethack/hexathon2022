<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { globeShared } from '../lib/globeData';
import { HexGlobe, MAX_ZOOM } from '../lib/hexGlobe';
import { fill } from '../lib/template';
import { FIRST_STEP_SECONDS, timeMs } from '../lib/globeTiming';
import { HOUR, nearestMoment } from '../data/timeline';
import { text as c } from '../content';
import type { CellMode } from '../types/CellMode';
import type { GlobeReading } from '../types/GlobeReading';
import type { GlobeShared } from '../types/GlobeShared';
import type { GlobeSwitch } from '../types/GlobeSwitch';

/**
 * The globe with its five switches, the colour limit, the reading of a place and the time controls. The text reads at
 * once; the globe fades in when the worker has the first moment ready.
 */
const url = (file: string) => new URL(import.meta.env.BASE_URL + file, location.href).href;
/** From this width the globe stands beside the text; below it, between the text and the switches. */
const WIDE = 1201;
const DAY = 24 * HOUR;

type Key = GlobeSwitch['key'];
const on = ref<Record<Key, boolean>>({ time: true, size: true, rise: true, move: true, color: false });
const data = shallowRef<Pick<GlobeShared, 'kind' | 'run' | 'moments'> | null>(null);
const step = ref(0);
/** The step on the globe; it follows `step` once its waves are loaded. */
const shown = ref(-1);
const speed = ref(1);
const now = ref(Date.now());
const limit = ref(5);
const say = ref(c.pickHint);
const lit = ref(false);
const none = ref(false);
const cv = ref<HTMLCanvasElement | null>(null);
const slot = ref<HTMLElement | null>(null);
let g: HexGlobe | null = null;
/** A hexagon is selected. */
const picked = ref(false);
/** The side panel: open or not, and which half of it. */
const open = ref(true);
const tab = ref<'layers' | 'view'>('layers');
const tri = ref(false);
const rock = ref(false);
/** How close: 1 is the whole globe. */
const zoom = ref(1);
/** The place last gone to, until the globe is turned by hand. */
const at = ref(0);
/** The time controls stand out for a while after they were used. */
const awake = ref(true);
/** The time controls are folded into one small button. */
const folded = ref(false);
const fold = ref<HTMLButtonElement | null>(null);
let rest = 0;
let tk = 0;
let clock = 0;
let gone = false;
let wide: MediaQueryList | null = null;
let ro: ResizeObserver | null = null;

const last = computed(() => Math.max(1, (data.value?.moments.length ?? 1) - 1));
const real = computed(() => !!data.value && data.value.kind !== 'made-up');
const nowStep = computed(() => (data.value ? nearestMoment(data.value.moments.map((m) => m.time), now.value) : 0));

const format = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o });
const dayName = format({ weekday: 'short', day: 'numeric', month: 'short' });
const weekday = format({ weekday: 'short' });
const hour = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const full = (t: number) => `${dayName.format(t).replace(',', '')}, ${hour.format(t)} UTC`;

const when = computed(() => {
  const m = data.value?.moments[step.value];
  if (!m) return '';
  if (real.value) return full(m.time);
  return fill(c.madeUpWhen, { d: Math.floor(m.lead / 24) + 1, hh: String(m.lead % 24).padStart(2, '0') });
});
/** "now", "in 9 hours", "2 days ago". */
const relative = computed(() => {
  const m = data.value?.moments[step.value];
  if (!m || !real.value) return '';
  if (step.value === nowStep.value) return 'now';
  const h = Math.round((m.time - now.value) / HOUR), a = Math.abs(h);
  const d = Math.floor(a / 24), r = a % 24;
  const words = [d ? `${d} day${d > 1 ? 's' : ''}` : '', r ? `${r} hour${r > 1 ? 's' : ''}` : ''].filter(Boolean).join(' ') || 'less than an hour';
  return h < 0 ? `${words} ago` : `in ${words}`;
});
const loading = computed(() => !!data.value && lit.value && shown.value !== step.value);
const limitText = computed(() => fill(c.limitOut, { n: limit.value }));
const status = computed(() => {
  const d = data.value;
  if (!d) return c.loading;
  if (d.kind === 'made-up') return c.madeUp;
  const text = d.kind === 'direct' ? c.runDirect : now.value - d.run > 30 * HOUR ? c.runOld : c.run;
  return fill(text, { run: full(d.run) });
});

/** Places on the line under the slider, 0..1: every midnight (UTC), and now. */
const share = (t: number) => {
  const m = data.value!.moments;
  return (t - m[0]!.time) / (m[m.length - 1]!.time - m[0]!.time);
};
const days = computed(() => {
  if (!data.value || !real.value) return [];
  const m = data.value.moments;
  const out: { at: number; name: string }[] = [];
  for (let t = Math.ceil(m[0]!.time / DAY) * DAY; t <= m[m.length - 1]!.time; t += DAY) out.push({ at: share(t), name: weekday.format(t) });
  return out;
});
const nowAt = computed(() => (real.value ? Math.max(0, Math.min(1, share(now.value))) : 0));

function tell(p: GlobeReading | null) {
  say.value = !p ? c.pickHint : p.land ? c.land : p.none ? c.noData : fill(c.waves, { h: p.h.toFixed(1), t: Math.round(p.t), from: c.directions[p.from]! });
}

/**
 * Time: each step shows for the chosen number of seconds, counted from when its waves are on the globe, to the end and
 * then from the start. `first`: the visitor just pressed Play, so the next step comes sooner. Off screen time stands still.
 */
function tick(first = false) {
  clearTimeout(tk);
  if (!on.value.time || !g || !g.seenNow) return;
  const seconds = c.speeds[speed.value]!.seconds;
  tk = window.setTimeout(
    () => {
      if (g && g.seenNow && on.value.time) go(step.value >= last.value ? 0 : step.value + 1);
    },
    timeMs(first ? Math.min(FIRST_STEP_SECONDS, seconds) : seconds),
  );
}

function go(s: number) {
  clearTimeout(tk);
  step.value = s;
  g?.to(s);
}

function flip(k: Key) {
  on.value[k] = !on.value[k];
  const v = on.value[k];
  if (!g) return;
  if (k === 'time') tick(true);
  if (k === 'size') g.set({ mode: mode() });
  if (k === 'rise') g.set({ look: look() });
  if (k === 'move') g.set({ move: v });
  if (k === 'color') g.set({ look: look() });
}

/** Choosing a moment stops the time there. */
function stopAt(s: number) {
  on.value.time = false;
  now.value = Date.now();
  go(s);
}

function setSpeed(i: number) {
  speed.value = i;
  tick();
}

function onLimit(e: Event) {
  limit.value = +(e.target as HTMLInputElement).value;
  if (on.value.color) g?.set({ look: look() });
}

/** Where the globe stands: beside the open panel, or in the middle; and its size there. */
function viewNow() {
  const w = !!wide?.matches;
  const base = w ? { cx: open.value ? 0.47 : 0, cy: 0.05, zoom: 0.8 } : { cx: 0, cy: 0, zoom: 0.93 };
  return { ...base, zoom: base.zoom * zoom.value };
}

const mode = () => (tri.value ? (on.value.size ? 'tri' : 'tri-even') : on.value.size ? 'size' : 'even') as CellMode;
/** The texts speak of hexagons; with triangles on the globe they say so. */
const named = (s: string) => (tri.value ? s.replace(/hexagon/g, 'triangle').replace(/Hexagon/g, 'Triangle') : s);
function setShape(t: boolean) {
  tri.value = t;
  g?.set({ mode: mode() });
}
function setRock(r: boolean) {
  rock.value = r;
  // Boats only rock while there is motion.
  if (r) on.value.move = true;
  g?.set({ rock: r ? 1 : 0, move: on.value.move });
}
function zoomTo(z: number, seconds = 0.25) {
  zoom.value = Math.max(1, Math.min(MAX_ZOOM, z));
  at.value = -1;
  g?.flyTo(viewNow(), seconds);
}
function visit(i: number) {
  const p = c.places[i]!;
  zoom.value = p.zoom;
  at.value = i;
  g?.flyTo({ lon: p.lon, lat: p.lat, ...viewNow() }, 1.4);
}
function showPanel(v: boolean) {
  open.value = v;
  g?.flyTo(viewNow(), 0.6);
}
function deselect() {
  picked.value = false;
  say.value = c.pickHint;
  g?.deselect();
  cv.value?.focus({ preventScroll: true });
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && picked.value) deselect();
}

async function setFolded(v: boolean) {
  folded.value = v;
  wakeDock();
  await nextTick();
  fold.value?.focus({ preventScroll: true });
}

/** Keeps the time controls clear while they are touched, and for three seconds after. */
function wakeDock(hold = false) {
  awake.value = true;
  clearTimeout(rest);
  if (!hold) rest = window.setTimeout(() => (awake.value = false), 3000);
}
/** The layout the globe's place was last set for (wide or narrow). */
let placedWide: boolean | null = null;
/** On narrow screens the globe stands between the text and the switches. */
function place() {
  if (!cv.value || !slot.value || !wide) return;
  const parent = cv.value.offsetParent as HTMLElement | null;
  cv.value.style.top = wide.matches || !parent ? '' : `${slot.value.getBoundingClientRect().top - parent.getBoundingClientRect().top}px`;
  if (!g) return;
  if (placedWide !== wide.matches) {
    placedWide = wide.matches;
    g.flyTo(viewNow(), 0);
  }
  g.wake(true);
}

/** The globe cannot be drawn: show the 2022 picture and say why. */
function fallBack(sentence: string) {
  g?.stop();
  g = null;
  clearTimeout(tk);
  on.value.time = false;
  none.value = true;
  say.value = sentence;
  lit.value = true;
  shown.value = step.value;
}

/** What the switches show now: the globe always starts with it, even when they were changed before it was ready. */
function look() {
  return { rise: on.value.rise, color: on.value.color ? ('height' as const) : ('none' as const), limit: limit.value };
}

onMounted(async () => {
  window.addEventListener('keydown', onKey);
  wide = matchMedia(`(min-width: ${WIDE}px)`);
  wide.addEventListener('change', place);
  place();
  ro = new ResizeObserver(() => place());
  if (slot.value) ro.observe(slot.value.parentElement!);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) on.value.time = false;
  let shared: GlobeShared;
  try {
    shared = await globeShared(url('land.bin'), url('data/'));
  } catch {
    if (!gone) fallBack(c.loadFailed);
    return;
  }
  if (gone) return;
  data.value = { kind: shared.kind, run: shared.run, moments: shared.moments };
  now.value = Date.now();
  clock = window.setInterval(() => (now.value = Date.now()), 60e3);
  step.value = real.value ? nowStep.value : 8;
  placedWide = wide.matches;
  g = HexGlobe.create(cv.value!, shared, { view: { lon: c.places[0]!.lon, lat: c.places[0]!.lat, fit: 1, ...viewNow() }, step: step.value, mode: mode(), look: look(), move: on.value.move, rock: rock.value ? 1 : 0, fade: 0.9, even: true });
  if (!g) {
    fallBack(c.noGlobe);
    return;
  }
  // For the browser test.
  (cv.value as HTMLCanvasElement & { hexGlobe?: HexGlobe }).hexGlobe = g;
  g.onReady = () => {
    lit.value = true;
    wakeDock();
  };
  g.onMove = () => (at.value = -1);
  g.onZoom = (by) => zoomTo(zoom.value * by, 0);
  g.onPick = (p) => {
    picked.value = !!p;
    tell(p);
  };
  g.onStep = () => {
    shown.value = g!.stepNo;
    // The sentence follows when time moves on.
    if (picked.value) tell(g!.selected);
    else if (say.value === c.stepFailed) say.value = c.pickHint;
    if (shown.value === step.value) tick();
  };
  g.onStepFailed = () => {
    say.value = c.stepFailed;
    lit.value = true;
    // While time runs, go on to the next moment.
    tick();
  };
  // Too slow even after drawing less: Time and Motion go off as if the visitor had switched them.
  g.onTooSlow = () => {
    on.value.time = false;
    on.value.move = false;
    clearTimeout(tk);
  };
  g.onFail = () => fallBack(c.loadFailed);
  g.onSeen = (seen) => {
    if (seen) tick();
    else clearTimeout(tk);
  };
});

onBeforeUnmount(() => {
  gone = true;
  clearTimeout(tk);
  clearInterval(clock);
  wide?.removeEventListener('change', place);
  ro?.disconnect();
  clearTimeout(rest);
  window.removeEventListener('keydown', onKey);
  g?.stop();
});
</script>

<template>
  <canvas
    ref="cv"
    class="globe"
    :class="{ lit, none }"
    :style="none ? { backgroundImage: `url('${url('globe-2022.jpg')}')` } : undefined"
    tabindex="0"
    role="application"
    :aria-label="c.globeLabel"
  ></canvas>
  <div class="shade" :class="{ on: open && zoom > 1.15 }"></div>
  <div class="shade top" :class="{ on: zoom > 1.15 }"></div>
  <div class="gt">
    <slot />
    <button v-if="!open" type="button" class="gb back" aria-expanded="false" @click="showPanel(true)">{{ c.show }}</button>
    <div class="gw" :class="{ closed: !open }">
      <h1 class="h1">{{ c.heading }}</h1>
      <p class="intro">{{ c.intro }}</p>
      <div ref="slot" class="slot"></div>
      <div class="tabs">
        <button v-for="(name, k) in c.tabs" :key="k" type="button" :aria-pressed="tab === k" @click="tab = k">{{ name }}</button>
        <button type="button" class="hide" aria-expanded="true" @click="showPanel(false)">{{ c.hide }}</button>
      </div>
      <div v-show="tab === 'layers'">
        <ul class="dm">
          <li v-for="s in c.switches" :key="s.key">
            <button type="button" role="switch" class="sw1" :aria-checked="on[s.key]" @click="flip(s.key)"><i></i><b>{{ named(s.name) }}</b><span>{{ s.text }}</span></button>
          </li>
        </ul>
        <div class="lim" :hidden="!on.color">
          <input type="range" min="1" max="10" step="0.5" :value="limit" :aria-label="c.limitLabel" @input="onLimit" />
          <output>{{ limitText }}</output>
        </div>
      </div>
      <div v-show="tab === 'view'" class="vw">
        <div class="row places" role="group" :aria-label="c.view.places">
          <button v-for="(p, i) in c.places" :key="p.name" type="button" class="chip" :aria-pressed="at === i" @click="visit(i)">{{ p.name }}</button>
        </div>
        <div class="row">
          <b>{{ c.view.zoom }}</b>
          <button type="button" class="chip round" :aria-label="c.view.further" @click="zoomTo(zoom / 1.4)">−</button>
          <input type="range" min="0" :max="Math.log2(MAX_ZOOM)" step="0.01" :value="Math.log2(zoom)" :aria-label="c.view.zoom" :aria-valuetext="`${zoom.toFixed(1)}×`" @input="zoomTo(2 ** +($event.target as HTMLInputElement).value, 0)" />
          <button type="button" class="chip round" :aria-label="c.view.closer" @click="zoomTo(zoom * 1.4)">+</button>
          <output>{{ zoom.toFixed(1) }}×</output>
        </div>
        <div class="row" role="group" :aria-label="c.view.shape">
          <b>{{ c.view.shape }}</b>
          <button v-for="(n, i) in c.view.shapes" :key="n" type="button" class="chip" :aria-pressed="tri === !!i" @click="setShape(!!i)">{{ n }}</button>
        </div>
        <div class="row" role="group" :aria-label="c.view.movement">
          <b>{{ c.view.movement }}</b>
          <button v-for="(n, i) in c.view.movements" :key="n" type="button" class="chip" :aria-pressed="rock === !!i" @click="setRock(!!i)">{{ n }}</button>
        </div>
        <div class="row slim" role="group" :aria-label="c.speedLabel">
          <b>{{ c.speedLabel }}</b>
          <button v-for="(s, i) in c.speeds" :key="s.label" type="button" class="chip" :aria-pressed="speed === i" @click="setSpeed(i)">{{ s.label }}</button>
        </div>
      </div>
    </div>
    <div class="foot">
      <div class="say" :class="{ hint: say === c.pickHint }">
        <p aria-live="polite">{{ named(say) }}</p>
        <button v-if="picked" type="button" class="x" :aria-label="c.deselect" :title="c.deselect" @click="deselect"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg></button>
      </div>
      <div
        class="dock"
        :class="{ folded, awake: awake || loading || data?.kind === 'made-up' }"
        @pointerdown="wakeDock(true)"
        @pointermove="wakeDock($event.buttons > 0)"
        @pointerup="wakeDock()"
        @pointercancel="wakeDock()"
        @pointerleave="wakeDock()"
        @keydown="wakeDock()"
      >
        <button ref="fold" type="button" class="fold" :aria-expanded="!folded" :aria-label="folded ? [c.larger, when, relative].filter(Boolean).join(', ') : c.smaller" :title="folded ? c.larger : c.smaller" @click="setFolded(!folded)">
          <svg viewBox="0 0 20 12" aria-hidden="true"><path d="M3 3l7 6 7-6" /></svg>
          <span v-if="folded"><b>{{ when }}</b> {{ loading ? c.loading : relative }}</span>
        </button>
        <p v-if="folded && data?.kind === 'made-up'" class="status warn">{{ status }}</p>
        <div v-show="!folded" class="tm">
          <div class="keys">
            <button type="button" class="gb play" :disabled="!data || none" @click="flip('time')">{{ on.time ? c.pause : c.play }}</button>
            <button v-if="real" type="button" class="gb" :disabled="none" @click="stopAt(nowStep)">{{ c.now }}</button>
            <div class="speed" role="group" :aria-label="c.speedLabel">
              <button v-for="(s, i) in c.speeds" :key="s.label" type="button" :aria-pressed="speed === i" @click="setSpeed(i)">{{ s.label }}</button>
            </div>
          </div>
          <div class="line">
            <input
              type="range"
              min="0"
              :max="last"
              step="1"
              :value="step"
              :disabled="!data || none"
              :aria-label="c.timeLabel"
              :aria-valuetext="[when, relative].filter(Boolean).join(', ')"
              @input="stopAt(+($event.target as HTMLInputElement).value)"
            />
            <div v-if="real" class="days" aria-hidden="true">
              <i class="past" :style="{ width: `${nowAt * 100}%` }"></i>
              <span v-for="d in days" :key="d.at" class="day" :class="{ edge: d.at > 0.97 }" :style="{ left: `${d.at * 100}%` }">{{ d.name }}</span>
              <b :style="{ left: `${nowAt * 100}%` }"></b>
            </div>
          </div>
          <p class="when" :class="{ loading }">
            <output>{{ when }}</output>
            <span>{{ loading ? c.loading : relative }}</span>
          </p>
        </div>
        <p v-show="!folded" class="status" :class="{ warn: data?.kind === 'made-up' }">{{ status }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.globe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 0.8s;
  cursor: grab;
  outline: none;
}
.globe.lit {
  opacity: 1;
}
.globe:active {
  cursor: grabbing;
}
.globe:focus-visible {
  outline: 3px solid #f4f8fb !important;
  outline-offset: -6px;
}
.globe.none {
  background: right center / auto 100% no-repeat;
}
.gt {
  position: relative;
  pointer-events: none;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.gt :deep(a),
.gt button,
.gt input,
.gt label {
  pointer-events: auto;
}
.gw {
  /* The design measures the column without its padding. */
  width: calc(min(38%, 490px) + var(--p));
  padding: 22px 0 0 var(--p);
  flex: 1;
}
.h1 {
  margin: 0;
  font-family: var(--display);
  font-weight: 900;
  letter-spacing: -0.02em;
  font-size: clamp(42px, 5vw, 68px);
  line-height: 0.96;
  text-wrap: balance;
}
.intro {
  margin: 18px 0 0;
  font-size: 20px;
}
.gw.closed {
  visibility: hidden;
}
.back {
  position: absolute;
  left: var(--p);
  top: 84px;
}
/* Close by, the globe reaches behind the panel: this keeps the panel easy to read. */
.shade {
  position: absolute;
  inset: 0 auto 0 0;
  width: 58%;
  background: linear-gradient(90deg, rgba(48, 48, 48, 0.94) 0 62%, rgba(48, 48, 48, 0));
  opacity: 0;
  transition: opacity 0.4s;
  pointer-events: none;
}
.shade.top {
  inset: 0 0 auto;
  width: auto;
  height: 110px;
  background: linear-gradient(rgba(40, 40, 40, 0.88), rgba(40, 40, 40, 0));
}
.shade.on {
  opacity: 1;
}
.tabs {
  display: flex;
  gap: 24px;
  margin-top: 20px;
  border-bottom: 1px solid #8c8c8c;
}
.tabs button {
  font: inherit;
  font-weight: 600;
  color: #e2e2e2;
  background: none;
  border: 0;
  border-bottom: 3px solid transparent;
  margin-bottom: -1px;
  padding: 8px 0;
  min-height: 44px;
  cursor: pointer;
}
.tabs button[aria-pressed='true'] {
  color: #f4f8fb;
  border-color: #f4f8fb;
}
.tabs .hide {
  margin-left: auto;
  font-weight: 400;
}
.vw {
  padding-top: 4px;
}
.row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 11px 0;
  border-bottom: 1px solid #8c8c8c;
}
.row b {
  font-weight: 600;
  min-width: 5.4em;
}
.row input {
  flex: 1;
  min-width: 80px;
  accent-color: #f4f8fb;
  height: 32px;
}
.row output {
  min-width: 2.6em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.row.slim {
  display: none;
}
.chip {
  font: inherit;
  font-size: 16px;
  color: #f4f8fb;
  background: #2b2b2b;
  border: 1.5px solid #b9b9b9;
  border-radius: 999px;
  min-height: 40px;
  padding: 5px 14px;
  cursor: pointer;
}
.chip.round {
  width: 40px;
  padding: 0;
  font-size: 20px;
  line-height: 1;
}
.chip[aria-pressed='true'] {
  background: #f4f8fb;
  border-color: #f4f8fb;
  color: #1e1e1e;
  font-weight: 600;
}
/* The reading and the time controls stay at the bottom of the screen while the globe is in view. */
.foot {
  position: sticky;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  padding: 0 24px max(16px, env(safe-area-inset-bottom));
}
.dock {
  position: relative;
  align-self: stretch;
  pointer-events: auto;
  background: rgba(24, 24, 24, 0.9);
  border-radius: 22px;
  padding: 12px 24px 9px;
  opacity: 0.6;
  transition: opacity 0.5s;
}
.fold {
  font: inherit;
  color: #f4f8fb;
  cursor: pointer;
}
/* A tab on the upper edge of the time controls. */
.dock:not(.folded) .fold {
  position: absolute;
  top: -15px;
  left: calc(50% - 32px);
  width: 64px;
  height: 27px;
  padding: 0;
  display: grid;
  place-items: center;
  background: #2b2b2b;
  border: 2px solid #b9b9b9;
  border-radius: 99px;
}
/* Larger than it looks, for fingers. */
.dock:not(.folded) .fold::after {
  content: '';
  position: absolute;
  inset: -12px -10px -6px;
}
.fold svg {
  display: block;
  width: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dock.folded {
  align-self: center;
  padding: 0;
  border-radius: 99px;
}
.dock.folded .fold {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: 6px 20px;
  background: none;
  border: 0;
  border-radius: 99px;
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.dock.folded .fold svg {
  transform: rotate(180deg);
}
.dock.folded .status {
  margin: 0;
  padding: 0 20px 10px;
}
.dock.awake,
.dock:has(:focus-visible) {
  opacity: 1;
  transition-duration: 0.15s;
}
@media (hover: hover) {
  .dock:hover {
    opacity: 1;
    transition-duration: 0.15s;
  }
}
@media (prefers-contrast: more) {
  .dock {
    opacity: 1;
  }
}
.dm {
  list-style: none;
  margin: 0;
  padding: 0;
}
.dm li {
  border-bottom: 1px solid #8c8c8c;
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 52px;
}
.sw1 {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 16px;
  text-align: left;
  cursor: pointer;
  min-height: 52px;
  flex: 1;
}
.sw1 b {
  font-weight: 600;
  font-size: 19px;
  min-width: 8.1em;
}
.sw1 span {
  color: #e2e2e2;
}
.sw1 i {
  flex: none;
  width: 44px;
  height: 26px;
  border-radius: 99px;
  background: #2b2b2b;
  border: 2px solid #b9b9b9;
  box-sizing: border-box;
  position: relative;
}
.sw1 i::after {
  content: '';
  position: absolute;
  left: 3px;
  top: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #b9b9b9;
  transition: left 0.2s;
}
.sw1[aria-checked='true'] i {
  background: #f4f8fb;
  border-color: #f4f8fb;
}
.sw1[aria-checked='true'] i::after {
  left: 21px;
  background: #1e1e1e;
}
.lim {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 0 14px 60px;
  border-bottom: 1px solid #8c8c8c;
  margin-top: -1px;
}
.lim[hidden] {
  display: none;
}
.lim input {
  flex: 1;
  min-width: 0;
  accent-color: #f58a3c;
  height: 32px;
}
.lim output {
  font-weight: 600;
  min-width: 9.5em;
  font-variant-numeric: tabular-nums;
}
.tm {
  display: flex;
  align-items: center;
  gap: 28px;
}
.keys {
  display: flex;
  gap: 12px;
  align-items: center;
}
.play {
  min-width: 5.6em;
}
.speed {
  display: flex;
  border: 2px solid #b9b9b9;
  border-radius: 999px;
  overflow: hidden;
  background: #2b2b2b;
}
.speed button {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  min-height: 44px;
  padding: 6px 14px;
  cursor: pointer;
}
.speed button:focus-visible {
  outline-offset: -4px;
}
.speed button[aria-pressed='true'] {
  background: #f4f8fb;
  color: #1e1e1e;
  font-weight: 600;
}
.speed button[aria-pressed='true']:focus-visible {
  outline-color: #1e1e1e;
}
.line {
  flex: 1;
  min-width: 0;
  padding-top: 8px;
}
.line input {
  display: block;
  width: 100%;
  margin: 0;
  height: 28px;
  accent-color: #f4f8fb;
}
/* The slider's handle stops half its width before the ends, and so do the days. */
.days {
  position: relative;
  height: 30px;
  margin: 0 8px;
  border-top: 2px dashed #8c8c8c;
}
.days i {
  position: absolute;
  left: 0;
  top: -2px;
  border-top: 2px solid #f4f8fb;
}
.days b {
  position: absolute;
  top: -7px;
  width: 2px;
  height: 12px;
  margin-left: -1px;
  background: #f4f8fb;
}
.day {
  position: absolute;
  top: 0;
  padding: 3px 0 0 5px;
  font-size: 14px;
  line-height: 1.3;
  color: #e2e2e2;
  border-left: 1px solid #8c8c8c;
}
.day.edge {
  color: transparent;
}
.when {
  margin: 0;
  min-width: 13.6em;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.when output {
  display: block;
  font-weight: 600;
}
.when span {
  display: block;
  min-height: 1.35em;
  color: #e2e2e2;
}
.when.loading output {
  opacity: 0.65;
}
.status {
  margin: 4px 0 0;
  font-size: 14px;
  color: #e2e2e2;
}
.status.warn {
  font-weight: 600;
  color: #ffb27a;
}
.gb:disabled {
  opacity: 0.5;
  cursor: default;
}
.gb {
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  color: #f4f8fb;
  background: #2b2b2b;
  border: 2px solid #b9b9b9;
  border-radius: 999px;
  min-height: 48px;
  padding: 8px 22px;
}
.say {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 380px;
  background: rgba(20, 20, 20, 0.86);
  border-radius: 14px;
  padding: 12px 16px;
  font-weight: 600;
}
.say p {
  margin: 0;
}
.x {
  flex: none;
  width: 36px;
  height: 36px;
  margin: -5px -9px -5px 0;
  padding: 10px;
  color: #f4f8fb;
  background: none;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
}
.x:hover {
  background: #4a4a4a;
}
.x svg {
  display: block;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
}
@media (prefers-reduced-motion: reduce) {
  .globe {
    transition: none;
  }
  .sw1 i::after {
    transition: none;
  }
}
@media (max-width: 1200px) {
  .globe {
    height: 560px;
    bottom: auto;
  }
  .slot {
    height: 560px;
  }
  .gw {
    width: auto;
    padding: 26px var(--p) 0;
    flex: none;
  }
  .sw1 {
    gap: 12px;
  }
  .sw1 b {
    min-width: 7.4em;
    font-size: 18px;
  }
  .sw1 span {
    font-size: 16px;
  }
  .lim {
    padding-left: 0;
    flex-wrap: wrap;
  }
  .lim input {
    flex: 1 0 100%;
  }
  .tm {
    gap: 4px 16px;
    flex-wrap: wrap;
  }
  .line {
    order: 3;
    flex: 1 0 100%;
    padding-top: 0;
  }
  .shade,
  .tabs .hide,
  .back {
    display: none;
  }
  .gw,
  .gw.closed {
    visibility: visible;
  }
  .gw {
    padding-bottom: 28px;
  }
  .foot {
    gap: 24px;
    padding: 0 12px max(12px, env(safe-area-inset-bottom));
  }
  .dock {
    padding: 10px 14px 8px;
  }
}
@media (max-width: 700px) {
  .globe,
  .slot {
    height: 390px;
  }
  .keys {
    gap: 8px;
  }
  .gb {
    padding: 8px 14px;
    font-size: 16px;
  }
  .play {
    min-width: 5em;
  }
  .speed {
    display: none;
  }
  .row.slim {
    display: flex;
  }
  .when {
    min-width: 0;
    font-size: 15px;
  }
  /* The text above already says that hexagons can be picked. */
  .say.hint {
    display: none;
  }
  .day {
    font-size: 13px;
    padding-left: 3px;
  }
}
/* Low windows: a tighter panel, so that it ends above the time controls. */
@media (min-width: 1201px) and (max-height: 880px) {
  .gw {
    padding-top: 10px;
  }
  .h1 {
    font-size: 48px;
  }
  .intro {
    margin-top: 10px;
    font-size: 17px;
  }
  .tabs {
    margin-top: 8px;
  }
  .dm li,
  .sw1 {
    min-height: 42px;
  }
  .row {
    padding: 7px 0;
    gap: 6px;
  }
  .chip {
    min-height: 36px;
    padding: 3px 12px;
  }
}
@media (min-width: 1201px) and (max-height: 780px) {
  .intro {
    display: none;
  }
}
</style>

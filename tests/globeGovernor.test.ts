import { describe, expect, it } from 'vitest';
import { FrameGovernor } from '../src/lib/globeGovernor';

/** Feeds frame gaps; returns every action that was not "none". */
const feed = (g: FrameGovernor, gaps: number[]) => gaps.map((x) => g.frame(x)).filter((a) => a !== 'none');

describe('the slow-device rule of the globe (A4)', () => {
  it('fast frames change nothing', () => {
    const g = new FrameGovernor(2, -0.5);
    expect(feed(g, Array(600).fill(8.3))).toEqual([]);
    expect([g.ratio, g.cull]).toEqual([2, -0.5]);
  });

  it('slow frames: fewer pixels a quarter at a time down to 0.5, then fewer cells, then stop moving once', () => {
    const g = new FrameGovernor(1.5, -0.5);
    const acts = feed(g, Array(400).fill(60));
    expect(acts).toEqual(['fewer-pixels', 'fewer-pixels', 'fewer-pixels', 'fewer-pixels', 'fewer-cells']);
    expect([g.ratio, g.cull]).toEqual([0.5, -0.2]);
    // 60 ms is slow but not over 150 ms: it keeps moving.
    expect(g.stopped).toBe(false);
  });

  it('frames over 1,000 ms count too, and are judged after two frames, not six', () => {
    const g = new FrameGovernor(1.5, -0.5);
    const acts: string[] = [];
    for (let i = 0; i < 5; i++) acts.push(g.frame(1500));
    // The first frame after the start is left out; then every two frames (3 s) are one measurement.
    expect(acts.filter((a) => a !== 'none')).toEqual(['lowest', 'stop-moving']);
    expect(g.stopped).toBe(true);
    // Only once: after the visitor switches movement on again, it does not ask again.
    expect(feed(g, Array(20).fill(1500))).toEqual([]);
  });

  it('A6 of P2-008: over 150 ms per frame, the lowest level at once; still that slow at the next measurement, stop moving', () => {
    const g = new FrameGovernor(2, -0.5);
    const at: [number, string][] = [];
    let t = 0;
    g.frame(1500);
    for (let i = 0; i < 40; i++) {
      t += 1500;
      const a = g.frame(1500);
      if (a !== 'none') at.push([t / 1000, a]);
    }
    // At 1.5 s per frame: the lowest level after 3 s (two frames), Time and Motion off after 6 s, not about 24 s.
    expect(at).toEqual([
      [3, 'lowest'],
      [6, 'stop-moving'],
    ]);
    expect([g.ratio, g.cull]).toEqual([0.5, -0.2]);
  });

  it('A6: when the lowest level helps (frames under 150 ms), it keeps moving', () => {
    const g = new FrameGovernor(2, -0.5);
    g.frame(200);
    const acts = feed(g, [...Array(10).fill(200), ...Array(400).fill(60)]);
    expect(acts).toEqual(['lowest']);
    expect(g.stopped).toBe(false);
  });

  it('A6: between 25 and 150 ms per frame, it still steps down one level at a time', () => {
    const g = new FrameGovernor(1.5, -0.5);
    expect(feed(g, Array(400).fill(120))).toEqual(['fewer-pixels', 'fewer-pixels', 'fewer-pixels', 'fewer-pixels', 'fewer-cells']);
  });

  it('the first frame after the page was hidden or the globe off screen is left out', () => {
    const g = new FrameGovernor(1, -0.5);
    g.frame(10);
    g.frame(10);
    g.away();
    // A huge gap: the time away, not a slow frame.
    expect(g.frame(60000)).toBe('none');
    expect(feed(g, Array(200).fill(10))).toEqual([]);
    expect(g.ratio).toBe(1);
  });

  it('a few slow frames among fast ones are no reason to draw less', () => {
    const g = new FrameGovernor(2, -0.5);
    const gaps = Array.from({ length: 900 }, (_, i) => (i % 5 === 0 ? 40 : 9));
    expect(feed(g, gaps)).toEqual([]);
  });
});

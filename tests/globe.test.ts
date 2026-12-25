import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildGrid, cellCount, LEVELS, N6 } from '../src/lib/globeGrid';
import { landCount, readLand } from '../src/lib/globeLand';
import { TestSea } from '../src/lib/testSea';
import { seaState, phaseOf } from '../src/lib/globeSeaState';
import { cellSlots, chooseCells, levelOfSlot, seaCounts } from '../src/lib/globeCells';
import type { GlobeGrid } from '../src/types/GlobeGrid';
import type { GlobeLand } from '../src/types/GlobeLand';
import type { SeaState } from '../src/types/SeaState';
import type { CellMode } from '../src/types/CellMode';

let g: GlobeGrid;
let land: GlobeLand;
let bytes: Uint8Array<ArrayBuffer>;
let sea: TestSea;
const states: SeaState[] = [];

beforeAll(() => {
  g = buildGrid();
  bytes = new Uint8Array(readFileSync(new URL('../public/land.bin', import.meta.url)));
  land = readLand(bytes);
  sea = new TestSea(g, land.land);
  let warm: Float32Array | undefined;
  for (let s = 0; s < 41; s++) {
    const st = seaState(g, land.land, sea.step(s), warm);
    warm = phaseOf(st);
    states.push(st);
  }
}, 120000);

describe('grids and land', () => {
  it('level n has 10 x 4^n + 2 cells: 162, 642, 2,562, 10,242, 40,962', () => {
    expect(LEVELS.map(cellCount)).toEqual([162, 642, 2562, 10242, 40962]);
    for (const l of LEVELS) {
      expect(g.L[l].N).toBe(cellCount(l));
      // Every cell has 5 (the twelve first points) or 6 neighbours.
      let five = 0;
      for (let i = 0; i < g.L[l].N; i++) if (g.L[l].nb[i * 6 + 5] === -1) five++;
      expect(five).toBe(12);
    }
  });

  it('the points of a level are the first points of the next one', () => {
    // Level 5 cell i and level 6 cell i are the same point; level 6 neighbours of a level-5 point lie between it and its level-5 neighbours.
    for (let i = 0; i < cellCount(5); i += 97) {
      const j = g.L[6].nb[i * 6]!;
      const [a, b] = [g.up[j * 2]!, g.up[j * 2 + 1]!];
      expect(a === i || b === i).toBe(true);
    }
  });

  it('land.bin: 53,257 bytes, SHA-256 of the README, 12,034 land cells', async () => {
    expect(bytes.length).toBe(53257);
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    expect([...d].map((b) => b.toString(16).padStart(2, '0')).join('')).toBe('f6dc21e02319885504095da3fd11a84bb30d26944d8362935d05b4c0c752361d');
    expect(landCount(land)).toBe(12034);
  });
});

describe('the test sea', () => {
  it('gives the full table of the README', () => {
    const slots = cellSlots();
    const want: Record<number, [number, number, number, number, number, number]> = {
      0: [0, 7, 306, 4992, 5051, 9.87],
      10: [0, 24, 360, 4644, 4985, 10.49],
      20: [3, 56, 421, 4054, 4835, 11.41],
      30: [6, 90, 521, 3247, 4659, 9.24],
      40: [9, 137, 605, 2338, 4323, 7.28],
    };
    for (const [s, w] of Object.entries(want)) {
      const st = states[+s]!;
      const c = seaCounts(chooseCells(g, land.land, st, 'size', slots), slots, land.land);
      let hi = 0;
      for (let i = 0; i < N6; i++) if (!land.land[i]) hi = Math.max(hi, st.H[i]!);
      expect([c[2], c[3], c[4], c[5], c[6], Math.round(hi * 100) / 100], `step ${s}`).toEqual(w);
    }
  });

  it('gives height, period and direction for the 10,242 points of level 5, through a small interface', () => {
    expect([sea.steps, sea.hours, sea.points]).toEqual([41, 3, 10242]);
    const f = sea.step(5);
    expect([f.height.length, f.period.length, f.direction.length]).toEqual([10242, 10242, 30726]);
  });

  it('every place at sea is covered in every forecast step, in every way of drawing', () => {
    const slots = cellSlots();
    for (const mode of ['size', 'even'] as CellMode[])
      for (let s = 0; s < 41; s++) {
        const set = chooseCells(g, land.land, states[s]!, mode, slots);
        const fine = new Uint8Array(N6);
        for (let k = 0; k < set.list.length; k += 2) if (levelOfSlot(slots, set.list[k]!) === 6) fine[set.list[k + 1]!] = 1;
        let open = 0;
        for (let i = 0; i < N6; i++) {
          if (land.land[i] || fine[i]) continue;
          let covered = false;
          for (const l of [2, 3, 4, 5] as const) {
            const O = g.near[l];
            for (let k = 0; k < 3 && O[i * 3 + k]! >= 0; k++) if (set.on[l]?.[O[i * 3 + k]!]) covered = true;
          }
          if (!covered) open++;
        }
        expect(open, `${mode}, step ${s}`).toBe(0);
      }
  });
});

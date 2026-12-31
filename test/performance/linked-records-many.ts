/**
 * TOTALS-FREE-1: what saving a linked record costs once its record has 10,
 * 1,000, 10,000 and 100,000 of them, and what the record's page and a save of
 * the record itself (two rules go by the totals) cost. In a throwaway database, in
 * no suite:
 *
 *   node --import tsx test/performance/linked-records-many.ts
 */
import assert from 'node:assert/strict';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import {
  BERTHING,
  COUNTED,
  HARBOUR,
  harbourDesign,
  MOST_ALLOWED,
  withHarbours,
} from '../helpers/totals-free-design.js';

const PEOPLE = 20;
const ROUNDS = 15;
const middle = (all: readonly number[]) =>
  Math.round([...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!);

const run = withHarbours(
  'linked-records-many',
  harbourDesign(100_000),
  async (w) => {
    const timed = async (work: () => Promise<unknown>) => {
      const from = performance.now();
      await work();
      return performance.now() - from;
    };
    // The first saves of a process are slower: not measured.
    const warm = await w.made(HARBOUR, { name: 'Warm' });
    for (let k = 0; k < 30; k += 1)
      await w.made(BERTHING, { name: 'Warm', weight: '1' }, { harbour: warm });
    const sizes = [10, 1_000, 10_000, 99_600, 10, 1_000];
    for (const size of sizes) {
      const harbour = await w.made(HARBOUR, { name: `Of ${String(size)}` });
      const save = () =>
        w.made(BERTHING, { name: 'Boat', weight: '2' }, { harbour });
      const first = await w.made(
        BERTHING,
        { name: 'Boat', weight: '2' },
        { harbour },
      );
      await w.copied(BERTHING, first, size - 1);
      const alone: number[] = [];
      for (let k = 0; k < 9; k += 1) alone.push(await timed(save));
      const each: number[] = [];
      const all: number[] = [];
      for (let k = 0; k < ROUNDS; k += 1)
        all.push(
          await timed(() =>
            Promise.all(
              Array.from({ length: PEOPLE }, async () =>
                each.push(await timed(save)),
              ),
            ),
          ),
        );
      const page: number[] = [];
      for (let k = 0; k < 5; k += 1)
        page.push(await timed(() => w.get(HARBOUR, harbour)));
      const own: number[] = [];
      for (let k = 0; k < 5; k += 1)
        own.push(
          await timed(() =>
            w.act(HARBOUR, 'update', harbour, {
              patch: { [MOST_ALLOWED]: String(200_000 + k) },
            }),
          ),
        );
      const there = (await w.get(HARBOUR, harbour))!.values[COUNTED];
      assert.equal(there, String(size + 9 + PEOPLE * ROUNDS));
      console.log(
        `${String(size)} linked: a save alone ${String(middle(alone))} ms; ${String(PEOPLE)} at once: each ${String(middle(each))} ms, all done in ${String(middle(all))} ms; the record's read ${String(middle(page))} ms; saving the record itself (with a read) ${String(middle(own))} ms`,
      );
    }
  },
);
run.then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);

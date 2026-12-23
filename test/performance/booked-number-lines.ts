/**
 * BOOKED-NUMBER-1: what keeping the booked NUMBER adds to a movement beside the
 * count of booked units (migration 0242). In a throwaway database, in no suite;
 * four minutes, most of it making the company:
 *
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx test/performance/booked-number-lines.ts
 *
 * 600 serials of one item at one place, 100 of them booked and 50 of those out.
 * One slip takes 10 free serials away; the same slip is posted in turn under the
 * check of 0242 and of 0246, and the page's list is read with and without it.
 */
import console from 'node:console';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import { withBookedNumbers } from '../helpers/booked-number-world.js';
import { comesIn } from '../helpers/tracked-documents.js';
import { COMPANY } from '../agent/agent-world.js';
import { MANAGER } from '../helpers/line-stock-world.js';

const LINES = 10;
const ROUNDS = 12;
const serial = (n: number) => `M-${String(n).padStart(4, '0')}`;

/** One function of a migration, ready to be put back. */
const from = (file: string, name: string) => {
  const sql = readFileSync(`db/migrations/${file}`, 'utf8').replace(
    /CREATE (?:OR REPLACE )?FUNCTION/gu,
    'CREATE OR REPLACE FUNCTION',
  );
  const at = sql.indexOf(`FUNCTION north_star_internal.${name}(`);
  if (at < 0) throw new Error(`no ${name} in ${file}`);
  return `CREATE OR REPLACE ${sql.slice(at, sql.indexOf('END $$;', at) + 7)}`;
};
const checks = {
  'count only (0242)': from('0242_booked_unit_stock.sql', 'booking_stock_keep'),
  'count and number': from('0246_booked_unit_number.sql', 'booking_stock_keep'),
};
const middle = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

withBookedNumbers('booked-number-lines', async (w) => {
  const item = await w.pages.item('unit', 'Meter');
  for (let at = 0; at < 600; at += 100)
    await comesIn(
      w.world,
      item,
      w.yard,
      Array.from({ length: 100 }, (_, n) => [serial(at + n + 1), '1'] as const),
    );
  for (let n = 1; n <= 100; n += 1) {
    const visit = await w.book(await w.tool(serial(n), item), `Visit ${n}`);
    if (n % 2 === 0) await visit.handOver();
  }
  await w.pool.query('ANALYZE');
  let next = 101;
  const times = new Map<string, number[]>();
  for (let round = 0; round <= ROUNDS; round += 1)
    for (const [name, sql] of Object.entries(checks)) {
      await w.pool.query(sql);
      const post = await w.slip(
        item,
        Array.from({ length: LINES }, () => serial(next++)),
      );
      const started = performance.now();
      await post();
      const took = performance.now() - started;
      // The first of each is a warm-up.
      if (round) times.set(name, [...(times.get(name) ?? []), took]);
    }
  const [before, after] = [...times].map(([name, all]) => {
    console.log(
      `${name}: ${LINES} lines posted in ${middle(all).toFixed(1)} ms (median of ${all.length}, ${Math.min(...all).toFixed(1)} to ${Math.max(...all).toFixed(1)})`,
    );
    return middle(all);
  }) as [number, number];
  console.log(
    `added to a movement: ${((after - before) / LINES).toFixed(2)} ms`,
  );
  const lists: number[] = [];
  for (let n = 0; n < 9; n += 1) {
    const started = performance.now();
    await w.line.app.runtime.entry.run(MANAGER, (view) =>
      w.line.app.runtime.stockNumbers.onHand(view, {
        company: COMPANY,
        itemId: item,
        locationId: w.yard,
        asked: [serial(1)],
      }),
    );
    lists.push(performance.now() - started);
  }
  console.log(`the page's list of numbers: ${middle(lists).toFixed(0)} ms`);
}).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

/**
 * BOOKED-NUMBER-1: what keeping the booked NUMBER adds to a movement beside the
 * count of booked units (migration 0242). In a throwaway database, in no suite;
 * four minutes, most of it making the company:
 *
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx test/performance/booked-number-lines.ts
 *
 * 600 serials of one item at one place, 100 of them booked and 50 of those out;
 * with BOOKED=1000, 1,500 serials and 1,000 booked, all at that place (15 minutes).
 * One slip takes 10 free serials away; the same slip is posted in turn under the
 * check of 0242 and of 0248. Then Ship is opened and prepared for an order of 40
 * lines, with the bookings read and without.
 */
import console from 'node:console';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import { withBookedNumbers } from '../helpers/booked-number-world.js';
import { comesIn } from '../helpers/tracked-documents.js';

const LINES = 10;
const ROUNDS = 12;
const BOOKED = Number(process.env.BOOKED ?? 100);
const SERIALS = BOOKED + 500;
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
  'count and number': from('0248_booked_unit_number.sql', 'booking_stock_keep'),
};
const middle = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

withBookedNumbers('booked-number-lines', async (w) => {
  const item = await w.pages.item('unit', 'Meter');
  for (let at = 0; at < SERIALS; at += 100)
    await comesIn(
      w.world,
      item,
      w.yard,
      Array.from({ length: 100 }, (_, n) => [serial(at + n + 1), '1'] as const),
    );
  let unit = 1;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (unit <= BOOKED) {
        const n = unit++;
        const visit = await w.book(await w.tool(serial(n), item), `Visit ${n}`);
        if (BOOKED === 100 && n % 2 === 0) await visit.handOver();
      }
    }),
  );
  await w.pool.query('ANALYZE');
  let next = BOOKED + 1;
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

  // The page's own work, with the bookings read and with that read refused: a
  // person who may not read bookings gets the page as it was before them.
  const sale = await w.pages.sell(
    Array.from({ length: 40 }, () => [item, '1'] as const),
  );
  const gateway = w.line.app.runtime.queryGateway;
  const invoke = gateway.invoke.bind(gateway);
  const press = async (reads: boolean) => {
    let read = 0;
    gateway.invoke = (view, request) => {
      if ('availability' in (request as { arguments: object }).arguments) {
        read += 1;
        if (!reads) throw new Error('booking.endpointUnavailable');
      }
      return invoke(view, request);
    };
    const started = performance.now();
    // One POST opens the Task, the second prepares it: 40 rows, twice listed.
    await w.pages.task(w.pages.salesPage(sale.orderId), 'ship_lines', {
      ship_lines_location: w.yard,
      ...Object.fromEntries(
        sale.lines.map((line, n) => [
          `ship_lines_numbers@${line}`,
          serial(n + 1),
        ]),
      ),
    });
    gateway.invoke = invoke;
    return { took: performance.now() - started, read };
  };
  const pages = { with: [] as number[], without: [] as number[] };
  let read = 0;
  for (let n = 0; n < 6; n += 1) {
    const without = await press(false);
    const all = await press(true);
    read = all.read;
    if (n) {
      pages.without.push(without.took);
      pages.with.push(all.took);
    }
  }
  console.log(
    `Ship opened and prepared with 40 booked numbers typed: ${middle(pages.with).toFixed(0)} ms, bookings read ${read} times; without that read ${middle(pages.without).toFixed(0)} ms`,
  );
}).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

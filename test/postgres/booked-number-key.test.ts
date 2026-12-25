// postgres-suite: postgres-110 (estimate 18 s)
/**
 * BOOKED-NUMBER-1: the canonical form of a lot or serial number exists twice,
 * in TypeScript (the ledger's key) and in SQL (what a booking's unit is called).
 * When they differ, a booked number is silently not found and can be sold.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { canonicalStockTrackingNumber } from '../../packages/canonical-model/src/stock-tracking.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

/**
 * Whole blocks, less two letters that got an upper case in 2024: PostgreSQL's
 * ICU may be older than Node's, and case pairs newer than either tool differ.
 */
const SETTLED: readonly (readonly [number, number])[] = [
  [0x1, 0x52f],
  [0x600, 0x6ff],
  [0x1100, 0x11ff],
  [0x1e00, 0x1fff],
  [0x2000, 0x20a0],
  [0x2100, 0x2189],
  [0x24b0, 0x24ea],
  [0x3000, 0x33ff],
  [0xf900, 0xfaff],
  [0xfb00, 0xffff],
  [0x10400, 0x1044f],
  [0x1d400, 0x1d4ff],
  [0xe0000, 0xe01ff],
];

const HARD = [
  '',
  ' ',
  '\u200b',
  'S-001',
  's-001',
  ' s-001 ',
  'S-0\u200b01',
  'ｄ-2',
  'Ｓ－００１',
  'straße 7',
  'ŉ-1',
  'ﬁ-1',
  'ǆ-1',
  'ὖ-1',
  'ΐ-1',
  'i̇-1',
  'İ-1',
  'ı-1',
  'σς-1',
  'e\u0301-1',
  'é-1',
  'E\u0301-1',
  'a\u0323\u0307',
  'a\u0307\u0323',
  '\u0344',
  '\u0345-1',
  'α\u0345\u0301',
  'a\u034f\u0301',
  'a  \t b',
  'a \u00a0\u2003 b',
  'a\u2028b\u2029c',
  'a\u1680 b',
  '\ufeffa\u0085b',
  'a\nb',
  '½-1',
  '①',
  '가\u11a8',
  '\u1100\u1161\u11a8',
  '👩‍🔧-1',
  '10%_\\x',
  "O'Neil",
];

test('SQL and TypeScript make the same key of a number: case, width, combining marks, spaces, empty', async () => {
  await withEphemeralPostgres('booked-number-key', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const settled = SETTLED.flatMap(([from, to]) =>
        Array.from({ length: to - from + 1 }, (_, i) =>
          String.fromCodePoint(from + i),
        ),
      ).filter((c) => !/[\p{Cn}\p{Cs}\u019b\u0264]/u.test(c));
      const asked = [
        ...HARD,
        ...settled.map((c) => `x${c}y`),
        ...settled.map((c) => `${c}\u0301 ${c}`),
      ];
      const { rows } = await client.query<{ key: string }>(
        `SELECT north_star_internal.stock_number_key(v) AS key
           FROM unnest($1::text[]) WITH ORDINALITY a(v,n) ORDER BY n`,
        [asked],
      );
      assert.ok(asked.length > 10_000);
      assert.deepEqual(
        asked.flatMap((entered, at) =>
          rows[at]!.key === canonicalStockTrackingNumber(entered)
            ? []
            : [
                [
                  JSON.stringify(entered),
                  rows[at]!.key,
                  canonicalStockTrackingNumber(entered),
                ],
              ],
        ),
        [],
        'a number has two canonical forms',
      );
      assert.equal(
        (
          await client.query<{ key: string }>(
            "SELECT north_star_internal.stock_number_key(E' d\\u200b-2 ') AS key",
          )
        ).rows[0]!.key,
        'D-2',
      );
    } finally {
      client.release();
    }
  });
});

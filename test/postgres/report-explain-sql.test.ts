// postgres-suite: postgres-597 (estimate 14 s)
/**
 * EXPLAIN-1, the statement alone: a quarry's loads, by weight and by money, that
 * no code names. Worked out by hand first; then drawn loads against a model that
 * goes row by row: the causes always make the change; then 100,000 loads with
 * eight columns to try. The same for two lists beside each other.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import type { PoolClient } from 'pg';

import type { ProvidedSource } from '../../packages/canonical-model/src/engine-sources.js';
import {
  linesOfLists,
  linesOfTimes,
  type SourceExplained,
} from '../../packages/canonical-model/src/source-explain.js';
import { composeBeside } from '../../packages/canonical-model/src/source-beside-read.js';
import {
  composeSourceReport,
  sourceExact,
} from '../../packages/canonical-model/src/source-report-read.js';
import {
  SourceReportChoicesSchema,
  sourceReportProblem,
  theirChoices,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import {
  besideStatement,
  type BesideSql,
} from '../../packages/postgres-provider/src/source-beside-sql.js';
import { explainLines } from '../../packages/postgres-provider/src/source-explain-run.js';
import {
  causesOfLists,
  causesOfTimes,
  timesAtOnce,
} from '../../packages/postgres-provider/src/source-explain-sql.js';
import {
  sortSourceStatement,
  type SourceStatement,
  type SqlInput,
} from '../../packages/postgres-provider/src/source-report-sql.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'invented.quarry:column.';
const c = (local: string) => `${NS}${local}`;
const WORDS = ['stone', 'pit', 'driver', 'lorry', 'road', 'shift', 'gate'];
const NAMES = [...WORDS, 'buyer', 'buyer_name', 'day', 'coin', 'worth', 'tons'];
const sourceOf = (local: string): ProvidedSource => ({
  provider: 'invented.quarry',
  sourceId: `invented.quarry:source.${local}`,
  label: local,
  row: 'one load',
  columns: [
    ...[...WORDS, 'buyer_name', 'coin'].map((name) => ({
      columnId: c(name),
      label: name,
      value: { kind: 'text' as const },
      empty: true as const,
    })),
    {
      columnId: c('buyer'),
      label: 'buyer',
      value: {
        kind: 'record',
        typeIds: ['invented.quarry:entity.buyer'],
        title: { columnId: c('buyer_name') },
      },
      empty: true,
    },
    { columnId: c('day'), label: 'day', value: { kind: 'date' }, empty: true },
    {
      columnId: c('worth'),
      label: 'worth',
      value: { kind: 'money', currency: { columnId: c('coin') } },
      adds: true,
      empty: true,
    },
    {
      columnId: c('tons'),
      label: 'tons',
      value: { kind: 'quantity', unit: 't' },
      adds: true,
      empty: true,
    },
  ],
  parts: [
    {
      partId: 'invented.quarry:part.all',
      label: 'All',
      rests: { queryIds: ['invented.quarry:query.all'], fieldIds: [] },
    },
  ],
  speaksOf: 'now',
  companies: 'one',
  order: [],
  limits: { rows: 1_000_000 },
});
const LOADS = sourceOf('loads');
const SLIPS = sourceOf('slips');
const MAY = { from: '2027-05-01', through: '2027-05-31' };
const JUNE = { from: '2027-06-01', through: '2027-06-30' };
type Load = Partial<Record<(typeof NAMES)[number], string | null>>;
const statement = (text: string, values: unknown[]): SourceStatement => ({
  kind: 'statement',
  text,
  values,
  columns: Object.fromEntries(NAMES.map((n) => [n, c(n)])),
});
const relation = (rows: readonly Load[]) =>
  statement(
    `SELECT row_number() OVER ()::text AS row_id,x.* FROM jsonb_to_recordset($1::jsonb) AS x(${NAMES.map(
      (n) =>
        `${n} ${n === 'day' ? 'date' : n === 'worth' || n === 'tons' ? 'numeric' : 'text'}`,
    ).join(',')})`,
    [JSON.stringify(rows)],
  );
const buyer = (n: number) => ({
  buyer: `invented.quarry:entity.buyer 0000000${String(n)}-0000-4000-8000-000000000000`,
  buyer_name: 'Weir',
});

function choicesOf(more: Record<string, unknown>): SourceReportChoices {
  const choices = SourceReportChoicesSchema.parse({
    sourceId: LOADS.sourceId,
    rows: { kind: 'by', columns: [{ columnId: c('stone') }] },
    figures: [{ columnId: c('worth'), label: 'Sold', show: 'net' }],
    csv: true,
    ...more,
  });
  assert.equal(
    sourceReportProblem(choices, (id) =>
      [LOADS, SLIPS].find((one) => one.sourceId === id),
    ),
    null,
  );
  return choices;
}
const explainOf = (more: Record<string, unknown> = {}) => ({
  limits: [
    {
      columnId: c('worth'),
      show: 'net',
      more: [{ per: 'CAD', amount: '100' }],
      over: 'both',
    },
  ],
  try: [c('driver')],
  most: 2,
  ...more,
});
const inputOf = (
  choices: SourceReportChoices,
  source: ProvidedSource,
  rows: SourceStatement,
  period: { from: string; through: string },
): SqlInput => ({
  source,
  choices,
  now: {
    company: '00000000-0000-4000-8000-000000000001',
    day: '2027-06-30',
    zone: 'UTC',
    boundary: '00:00',
  },
  relation: rows,
  kept: new Set(),
  hidden: new Set(),
  most: 10_000,
  ...(choices.day !== undefined && { day: choices.day, period }),
});
const plenty = () => 60_000;

/** June beside May, as a report reads it, and what is said of its changes. */
async function times(
  client: PoolClient,
  choices: SourceReportChoices,
  rows: SourceStatement,
  kept: readonly string[] = [],
  remaining = plenty,
) {
  const both = [JUNE, MAY].map((period) =>
    inputOf(choices, LOADS, rows, period),
  ) as [SqlInput, SqlInput];
  const readings = [];
  for (const input of both)
    readings.push({ sorted: (await sortSourceStatement(client, input))! });
  const parts = composeSourceReport({ source: LOADS, choices, readings });
  const explained = await explainLines(client, {
    source: LOADS,
    choices,
    lines: linesOfTimes(parts),
    kept: (id) => kept.includes(id),
    remaining,
    read: (asks) => causesOfTimes(client, both, asks),
  });
  return { parts, explained: explained! };
}
/** Short: the change, and what is said of why. */
const told = (explained: SourceExplained) =>
  explained.lines.map(({ change, per, percent, why }) => [
    `${change} ${String(per)} ${String(percent)}`,
    ...(why.kind === 'causes'
      ? [
          why.by.map((id) => id.slice(NS.length)).join('+'),
          ...why.parts.map((one) => `${one.names.join('/')} ${one.change}`),
          `rest ${String(why.rest.causes)} ${why.rest.change}`,
        ]
      : [why.kind]),
  ]);
const cad = (
  stone: string | null,
  day: string,
  worth: string | null,
  more: Load = {},
): Load => ({ stone, day, worth, coin: 'CAD', ...more });

test('what changed, taken apart by the database', async (t) => {
  await withEphemeralPostgres('report-explain-sql', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await t.test('worked out by hand', async () => {
        const rows = [
          cad('Slate', '2027-05-03', '1200.00', { driver: 'Weir' }),
          cad('Slate', '2027-06-02', '1850.50', { driver: 'Weir' }),
          cad('Slate', '2027-06-09', '210.25', { driver: 'Moss' }),
          cad('Slate', '2027-06-09', '9.99', { driver: 'Tarn' }),
          cad('Slate', '2027-05-09', '60.00', { driver: 'Fell' }),
          cad('Slate', '2027-05-09', '50.00', { driver: null }),
          // Of another month, of no known worth, and in another currency.
          cad('Slate', '2027-04-30', '9999.00', { driver: 'Weir' }),
          cad('Slate', '2027-06-11', null, { driver: 'Weir' }),
          { ...cad('Slate', '2027-06-11', '700.00'), coin: 'USD' },
          // Under the limit, and exactly on it.
          cad('Chalk', '2027-06-01', '100.00', { driver: 'Weir' }),
        ];
        const { explained } = await times(
          client,
          choicesOf({
            day: c('day'),
            compare: 'before',
            explain: explainOf(),
          }),
          relation(rows),
        );
        assert.deepEqual(
          told(explained),
          [
            [
              '760.74 CAD 58.1',
              'driver',
              'Weir 650.50',
              'Moss 210.25',
              'rest 3 -100.01',
            ],
          ],
          'the causes do not make the change',
        );
        assert.equal(explained.lines[0]!.unknown, 1);
        assert.deepEqual(explained.said, [
          '“Sold” has no limit in USD, so no change in it is taken apart.',
        ]);
      });

      const compared = (more: Record<string, unknown>) =>
        choicesOf({ day: c('day'), compare: 'before', ...more });
      await t.test('the first column that says enough', async () => {
        const rows = [
          // Every road is alike, so it says nothing; each driver has a little.
          ...Array.from({ length: 30 }, (_, i) =>
            cad('Slate', '2027-06-02', '10.00', {
              road: 'A9',
              driver: `D${String(i)}`,
              pit: i < 20 ? 'North' : 'South',
            }),
          ),
        ];
        const explain = explainOf({ try: [c('road'), c('driver'), c('pit')] });
        const { explained } = await times(
          client,
          compared({ explain }),
          relation(rows),
        );
        assert.deepEqual(told(explained), [
          [
            '300.00 CAD null',
            'pit',
            'North 200.00',
            'South 100.00',
            'rest 0 0.00',
          ],
        ]);
        const none = await times(
          client,
          compared({ explain: explainOf({ try: [c('road'), c('driver')] }) }),
          relation(rows),
        );
        assert.deepEqual(told(none.explained), [
          ['300.00 CAD null', 'nothingSaysWhy'],
        ]);
      });

      await t.test(
        'two of one name stay two, and columns go together',
        async () => {
          const rows = [
            cad('Slate', '2027-06-02', '300.00', { ...buyer(1), pit: 'North' }),
            cad('Slate', '2027-06-02', '200.00', { ...buyer(2), pit: 'North' }),
            cad('Slate', '2027-06-02', '5.00', { ...buyer(2), pit: 'South' }),
          ];
          const { try: _none, ...rest } = explainOf({
            by: [c('buyer'), c('pit')],
          }) as Record<string, unknown>;
          void _none;
          const { explained } = await times(
            client,
            compared({ explain: rest }),
            relation(rows),
          );
          assert.deepEqual(
            told(explained),
            [
              [
                '505.00 CAD null',
                'buyer+pit',
                'Weir/North 300.00',
                'Weir/North 200.00',
                'rest 1 5.00',
              ],
            ],
            'the causes do not make the change',
          );
          const [line] = explained.lines;
          assert.ok(line!.why.kind === 'causes');
          assert.notEqual(
            line!.why.parts[0]!.opens?.[0]?.recordId,
            line!.why.parts[1]!.opens?.[0]?.recordId,
          );
        },
      );

      const is = (columnId: string, value: string) => ({
        where: {
          schemaVersion: 'v6',
          kind: 'comparison',
          left: { schemaVersion: 'v6', kind: 'engine', valueId: columnId },
          operator: 'equal',
          right: {
            schemaVersion: 'v6',
            kind: 'literal',
            scalar: { kind: 'text', value },
          },
        },
      });
      await t.test('named lines, one turned, and what fits none', async () => {
        const choices = SourceReportChoicesSchema.safeParse({
          sourceId: LOADS.sourceId,
          day: c('day'),
          compare: 'before',
          rows: {
            kind: 'lines',
            against: false,
            onlyFilled: false,
            rest: 'Others',
            restBy: c('stone'),
            lines: [
              {
                kind: 'sorted',
                lineId: 'slate',
                label: 'Slate',
                when: is(c('stone'), 'Slate'),
                turned: true,
              },
              { kind: 'sum', lineId: 'all', label: 'All', of: ['slate'] },
            ],
          },
          figures: [{ columnId: c('worth'), label: 'Sold', show: 'net' }],
          csv: true,
          explain: explainOf({ try: [c('driver')] }),
        });
        assert.ok(choices.success, JSON.stringify(choices.error?.issues));
        const { explained, parts } = await times(
          client,
          choices.data,
          relation([
            cad('Slate', '2027-05-02', '1000.00', { driver: 'Weir' }),
            cad('Slate', '2027-06-02', '1300.00', { driver: 'Moss' }),
            cad('Chalk', '2027-06-02', '400.00', { driver: 'Moss' }),
            cad('Chalk', '2027-06-02', '40.00', { driver: 'Tarn' }),
            cad(null, '2027-05-02', '101.00', { driver: 'Tarn' }),
            cad(null, '2027-05-02', '1.00', { driver: 'Moss' }),
          ]),
        );
        assert.deepEqual(told(explained), [
          // As the line shows it: with the other sign.
          [
            '-300.00 CAD 30.0'.replace(' 30.0', ' -30.0'),
            'driver',
            'Moss -1300.00',
            'Weir 1000.00',
            'rest 0 0.00',
          ],
          [
            '440.00 CAD null',
            'driver',
            'Moss 400.00',
            'Tarn 40.00',
            'rest 0 0.00',
          ],
          [
            '-102.00 CAD -100.0',
            'driver',
            'Tarn -101.00',
            'Moss -1.00',
            'rest 0 0.00',
          ],
        ]);
        assert.deepEqual(
          explained.lines.map(({ row }) => parts[0]!.rows[row]!.kind),
          ['line', 'own', 'rest'],
          'a sum is taken apart',
        );
      });

      await t.test(
        'a column that is kept is passed over, and said',
        async () => {
          const rows = relation([
            cad('Slate', '2027-06-02', '300.00', {
              driver: 'Weir',
              pit: 'North',
            }),
            cad('Slate', '2027-06-02', '200.00', {
              driver: 'Moss',
              pit: 'South',
            }),
          ]);
          const choices = compared({
            explain: explainOf({ try: [c('driver'), c('pit')] }),
          });
          const one = await times(client, choices, rows, [c('driver')]);
          assert.equal(
            told(one.explained)[0]![1],
            'pit',
            'a cause was told without its right',
          );
          assert.equal(one.explained.passedOver, true);
          assert.doesNotMatch(
            JSON.stringify(one.explained),
            /Weir|Moss|driver/u,
          );
          const none = await times(client, choices, rows, [
            c('driver'),
            c('pit'),
          ]);
          assert.deepEqual(told(none.explained), [
            ['500.00 CAD null', 'notShown'],
          ]);
        },
      );

      await t.test('it never costs the report', async () => {
        const slow = statement(
          `SELECT n::text AS row_id,${NAMES.map((name) =>
            name === 'day'
              ? "date '2027-06-01' AS day"
              : name === 'worth'
                ? '1000::numeric AS worth'
                : name === 'tons'
                  ? '1::numeric AS tons'
                  : name === 'coin'
                    ? "'CAD' AS coin"
                    : `'x'||n AS ${name}`,
          ).join(',')} FROM generate_series(1,2) n,pg_sleep(0.4)`,
          [],
        );
        let left = 900;
        const { explained, parts } = await times(
          client,
          compared({ explain: explainOf() }),
          slow,
          [],
          () => left,
        );
        assert.equal(parts[0]!.rows.length, 2);
        assert.deepEqual(
          explained.lines.map(({ why }) => why.kind),
          ['tooMuch', 'tooMuch'],
        );
        // The snapshot is still there for whatever is read after it.
        await client.query('SELECT 1');
        // Whatever else the database says against it: the report stands.
        const choices = compared({ explain: explainOf() });
        const lines = linesOfTimes(parts);
        const other = await explainLines(client, {
          source: LOADS,
          choices,
          lines,
          kept: () => false,
          remaining: plenty,
          read: async () => {
            await client.query('SELECT 1/0');
            return [];
          },
        });
        assert.deepEqual(
          other!.lines.map(({ why }) => why.kind),
          ['notWorked', 'notWorked'],
        );
        await client.query('SELECT 1');
        // More lines than are taken apart: a column that is kept is not named.
        const many = await explainLines(client, {
          source: LOADS,
          choices,
          lines: Array.from({ length: 101 }, () => lines).flat(),
          kept: () => true,
          remaining: plenty,
          read: () => Promise.reject(new Error('it was asked')),
        });
        assert.deepEqual(
          [many!.lines.length, many!.passedOver],
          [0, true],
          'a column that is kept is named',
        );
        left = 100;
        const never = await times(
          client,
          compared({ explain: explainOf() }),
          slow,
          [],
          () => left,
        );
        assert.equal(never.explained.lines[0]!.why.kind, 'tooMuch');
        await client.query("SELECT set_config('statement_timeout','0',true)");
      });

      let at = 11;
      const below = (n: number) => {
        at = (at * 48_271) % 2_147_483_647;
        return at % n;
      };
      const draw = (day: () => string) =>
        Array.from({ length: 3 + below(40) }, (): Load => ({
          stone: ['Slate', 'Chalk', null][below(3)]!,
          driver: ['Weir', 'Moss', 'Tarn', 'Fell', null][below(5)]!,
          pit: ['North', 'South', null][below(3)]!,
          day: day(),
          coin: below(5) ? 'CAD' : 'USD',
          worth: below(12)
            ? `${String(below(60) - 25)}.${String(10 + below(80))}`
            : null,
        }));
      const cents = (text: string) =>
        Number(sourceExact(text).units / 10n ** 16n);
      /** Which lines are over five percent, worked out from the rows alone, by
       * their stone and currency. Two lists are set against each other only
       * where every figure is known and both hold the same currencies. */
      const overOf = (
        now: readonly Load[],
        before: readonly Load[],
        lists: boolean,
      ) => {
        const lines: string[] = [];
        let both = 0;
        for (const stone of ['Slate', 'Chalk', null]) {
          const sums = [now, before].map((rows) => {
            const found = new Map<string, number>();
            for (const one of rows)
              if (one.stone === stone && one.worth !== null)
                found.set(
                  one.coin!,
                  (found.get(one.coin!) ?? 0) + cents(one.worth!),
                );
            return found;
          }) as [Map<string, number>, Map<string, number>];
          const there = [now, before].map((rows) =>
            rows.filter((one) => one.stone === stone),
          );
          if (
            lists &&
            (there.flat().some(({ worth }) => worth === null) ||
              // A side without any row counts as nothing in each currency.
              (there.every((rows) => rows.length) &&
                [...sums[0].keys()].sort().join() !==
                  [...sums[1].keys()].sort().join()))
          )
            continue;
          const coins = new Set(sums.flatMap((one) => [...one.keys()]));
          let mine = 0;
          for (const coin of coins) {
            const [a, b] = sums.map((one) => one.get(coin) ?? 0) as [
              number,
              number,
            ];
            if (a === b || (b && Math.abs(a - b) * 100 <= Math.abs(b) * 5))
              continue;
            lines.push(`${stone ?? 'Not given'} ${coin}`);
            mine += 1;
          }
          if (mine > 1) both += 1;
        }
        return { lines: lines.sort(), both };
      };
      let twoCoins = 0;
      /** Every line against a model of each row; the lines that were explained. */
      const agree = (
        explained: SourceExplained,
        nameOf: (row: number) => string | null,
        now: readonly Load[],
        before: readonly Load[],
        lists = false,
      ) => {
        const wanted = overOf(now, before, lists);
        assert.deepEqual(
          explained.lines
            .map(
              ({ row, per }) => `${nameOf(row) ?? 'Not given'} ${String(per)}`,
            )
            .sort(),
          wanted.lines,
          'a line over the limit is not told',
        );
        twoCoins += wanted.both;
        for (const line of explained.lines) {
          assert.ok(
            line.why.kind === 'causes',
            `a line is not taken apart: ${line.why.kind}`,
          );
          const { why } = line;
          const mine = (rows: readonly Load[]) =>
            rows.filter(
              (one) =>
                (one.stone ?? 'Not given') ===
                  (nameOf(line.row) ?? 'Not given') &&
                one.coin === line.per &&
                one.worth !== null,
            );
          const by = new Map<string, number>();
          for (const [rows, sign] of [
            [mine(now), 1],
            [mine(before), -1],
          ] as const)
            for (const one of rows) {
              const key = JSON.stringify(
                why.by.map((id) => one[id.slice(NS.length)] ?? null),
              );
              by.set(key, (by.get(key) ?? 0) + sign * cents(one.worth!));
            }
          const whole = [...by.values()].reduce((a, b) => a + b, 0);
          assert.equal(cents(line.change), whole, 'the change is another one');
          for (const { names, change } of why.parts)
            assert.equal(cents(change), by.get(JSON.stringify(names)));
          assert.equal(
            why.parts.reduce((sum, one) => sum + cents(one.change), 0) +
              cents(why.rest.change),
            whole,
            'the causes do not make the change',
          );
          const moved = [...by.values()].filter(Boolean);
          assert.equal(why.parts.length + why.rest.causes, moved.length);
        }
        return explained.lines.length;
      };
      const together = {
        limits: [
          { columnId: c('worth'), show: 'net', percent: '5', over: 'both' },
        ],
        by: [c('driver'), c('pit')],
        most: 3,
      };
      await t.test('drawn loads agree with a model of each row', async () => {
        let lines = 0;
        for (let n = 0; n < 80; n += 1) {
          const [now, before] = [
            draw(() => `2027-06-${String(10 + below(20))}`),
            draw(() => `2027-05-${String(10 + below(20))}`),
          ];
          const { explained, parts } = await times(
            client,
            compared({ explain: together }),
            relation([...now, ...before]),
          );
          const nameOf = (row: number) => parts[0]!.rows[row]!.keys[0]!;
          lines += agree(explained, nameOf, now, before);
          // The same by itself, each time read once: the report and its causes.
          const rows = relation([...now, ...before]);
          const choices = compared({
            explain: together,
            figures: [
              { columnId: c('worth'), label: 'Sold', show: 'net' },
              { columnId: c('worth'), label: 'Came', show: 'in' },
              { columnId: c('tons'), label: 'Tons', show: 'net' },
            ],
          });
          const both = [JUNE, MAY].map((period) =>
            inputOf(choices, LOADS, rows, period),
          ) as [SqlInput, SqlInput];
          const { explain } = choices;
          const all = (await timesAtOnce(client, both, {
            explain: explain!,
            asked: [0, 1],
          }))!;
          const whole = await times(client, choices, rows);
          const alone = composeSourceReport({
            source: LOADS,
            choices,
            readings: all.readings,
          });
          assert.deepEqual(
            alone,
            whole.parts,
            'by itself it says other figures',
          );
          assert.deepEqual(
            await explainLines(client, {
              source: LOADS,
              choices,
              lines: linesOfTimes(alone),
              kept: () => false,
              remaining: plenty,
              known: true,
              read: ({ over }) => Promise.resolve(all.found(over)),
            }),
            whole.explained,
            'by itself it is taken apart in another way',
          );
        }
        assert.ok(lines > 150, `only ${String(lines)} lines were tried`);
      });

      const listed = async (
        choices: SourceReportChoices,
        ours: SourceStatement,
        theirs: SourceStatement,
      ) => {
        const input: BesideSql = {
          ours: inputOf(choices, LOADS, ours, JUNE),
          theirs: inputOf(theirChoices(choices)!, SLIPS, theirs, JUNE),
          choices,
          differs: null,
          only: new Map(),
          most: 1000,
        };
        const part = composeBeside({
          choices,
          ours: LOADS,
          reading: (await besideStatement(client, input))!,
          partly: new Set(),
          hidden: new Set(),
        });
        const explained = await explainLines(client, {
          source: LOADS,
          theirs: SLIPS,
          choices,
          lines: linesOfLists(part),
          kept: () => false,
          remaining: plenty,
          read: (asks) => causesOfLists(client, input, asks),
        });
        return { part, explained: explained! };
      };
      const two = (explain: Record<string, unknown>, more = {}) =>
        choicesOf({
          beside: {
            ours: 'Loads',
            theirs: 'Slips',
            sourceId: SLIPS.sourceId,
            on: [{ columnId: c('stone'), emptyMeets: true }],
            pairs: [
              {
                columnId: c('worth'),
                label: 'Slip',
                show: 'net',
                difference: 'Difference',
              },
            ],
            missingIsNothing: { ours: true, theirs: true },
            ...more,
          },
          explain,
        });
      await t.test('two lists: each currency of a line is asked', async () => {
        const usd = (worth: string, driver: string): Load => ({
          ...cad('Slate', '2027-06-01', worth, { driver }),
          coin: 'USD',
        });
        const both = [
          { per: 'cad', amount: '100' },
          { per: 'USD', amount: '100' },
        ];
        const { explained } = await listed(
          two(
            explainOf({
              limits: [
                {
                  columnId: c('worth'),
                  show: 'net',
                  more: both,
                  over: 'both',
                },
              ],
              on: [{ columnId: c('driver') }],
            }),
          ),
          relation([
            cad('Slate', '2027-06-01', '500.00', { driver: 'Weir' }),
            usd('700.00', 'Weir'),
            usd('200.00', 'Moss'),
          ]),
          relation([
            cad('Slate', '2027-06-01', '490.00', { driver: 'Weir' }),
            usd('100.00', 'Weir'),
          ]),
        );
        assert.deepEqual(
          told(explained),
          [
            [
              '800.00 USD 800.0',
              'driver',
              'Weir 600.00',
              'Moss 200.00',
              'rest 0 0.00',
            ],
          ],
          'the second currency of a line is not asked',
        );
      });
      await t.test(
        'two lists: several of one name are one cause, and it is said',
        async () => {
          const { explained } = await listed(
            two(
              explainOf({
                try: [c('buyer')],
                on: [{ columnId: c('buyer'), by: 'name' }],
              }),
            ),
            relation([
              cad('Slate', '2027-06-01', '500.00', buyer(1)),
              cad('Slate', '2027-06-01', '300.00', buyer(2)),
              cad('Slate', '2027-06-01', '40.00', {
                ...buyer(3),
                buyer_name: 'Moss',
              }),
            ]),
            relation([cad('Slate', '2027-06-01', '100.00', buyer(1))]),
          );
          const [line] = explained.lines;
          assert.ok(line?.why.kind === 'causes', JSON.stringify(explained));
          assert.deepEqual(
            line.why.parts.map(({ names, change }) => [names[0], change]),
            [
              ['Weir (several with this name, added up)', '700.00'],
              ['Moss', '40.00'],
            ],
          );
          assert.equal(line.why.parts[0]!.opens?.[0] ?? null, null);
          assert.ok(line.why.parts[1]!.opens?.[0]);
        },
      );
      await t.test(
        'two lists: drawn loads against the same model',
        async () => {
          let lines = 0;
          twoCoins = 0;
          const on = [{ columnId: c('driver') }, { columnId: c('pit') }];
          for (let n = 0; n < 200; n += 1) {
            const [ours, theirs] = [
              draw(() => '2027-06-01'),
              draw(() => '2027-06-01'),
            ];
            const { explained, part } = await listed(
              two({ ...together, on }),
              relation(ours),
              relation(theirs),
            );
            lines += agree(
              explained,
              (row) => part.rows[row]!.keys[0]!,
              ours,
              theirs,
              true,
            );
          }
          assert.ok(lines > 60, `only ${String(lines)} lines were tried`);
          assert.ok(
            twoCoins > 5,
            `only ${String(twoCoins)} with two currencies`,
          );
        },
      );
      await t.test(
        'two lists: turned figures and causes by their words',
        async () => {
          const { explained } = await listed(
            two(explainOf({ on: [{ columnId: c('driver'), loose: true }] }), {
              pairs: [
                {
                  columnId: c('worth'),
                  label: 'Slip',
                  show: 'net',
                  turned: true,
                  difference: 'Difference',
                },
              ],
            }),
            relation([
              cad('Slate', '2027-06-01', '500.00', { driver: 'Weir' }),
              cad('Slate', '2027-06-01', '40.00', { driver: 'Moss' }),
            ]),
            relation([
              cad('Slate', '2027-06-01', '-120.00', { driver: ' weir ' }),
              cad('Slate', '2027-06-01', '-90.00', { driver: 'MOSS' }),
            ]),
          );
          assert.deepEqual(told(explained), [
            [
              '330.00 CAD 157.1',
              'driver',
              'Weir 380.00',
              'Moss -50.00',
              'rest 0 0.00',
            ],
          ]);
        },
      );

      await t.test(
        'a hundred thousand loads, eight columns to try',
        async () => {
          const many = statement(
            `SELECT n::text AS row_id,'S-'||n%40 AS stone,'P-'||n%7 AS pit,'D-'||n%150 AS driver,'L-'||n%90 AS lorry,'R-'||n%5000 AS road,
               'H-'||n%3 AS shift,'G-'||n%400 AS gate,'invented.quarry:entity.buyer '||lpad((n%60)::text,8,'0')||'-0000-4000-8000-000000000000' AS buyer,
               'B-'||n%60 AS buyer_name,date '2027-05-01'+(n%61) AS day,'CAD' AS coin,((n*37)%1000)::numeric/10 AS worth,1::numeric AS tons
             FROM generate_series(1,100000) n`,
            [],
          );
          const choices = compared({
            explain: explainOf({
              limits: [
                {
                  columnId: c('worth'),
                  show: 'net',
                  more: [{ per: 'CAD', amount: '0' }],
                  over: 'both',
                },
              ],
              try: [
                ...WORDS.filter((one) => one !== 'stone'),
                'buyer',
                'coin',
              ].map(c),
              most: 5,
            }),
          });
          const both = [JUNE, MAY].map((period) =>
            inputOf(choices, LOADS, many, period),
          ) as [SqlInput, SqlInput];
          const parts = composeSourceReport({
            source: LOADS,
            choices,
            readings: [
              { sorted: (await sortSourceStatement(client, both[0]))! },
              { sorted: (await sortSourceStatement(client, both[1]))! },
            ],
          });
          const took: number[] = [];
          for (let i = 0; i < 5; i += 1) {
            const from = performance.now();
            const explained = await explainLines(client, {
              source: LOADS,
              choices,
              lines: linesOfTimes(parts),
              kept: () => false,
              remaining: plenty,
              read: (asks) => causesOfTimes(client, both, asks),
            });
            took.push(performance.now() - from);
            assert.equal(explained!.lines.length, 40);
          }
          t.diagnostic(
            `100,000 rows, 8 columns, 40 lines: ${took.map((ms) => ms.toFixed(0)).join(', ')} ms`,
          );
          // The report itself needs its own time of the five seconds it has.
          assert.ok(took.toSorted((a, b) => a - b)[2]! < 2500, took.join(' '));
        },
      );
    } finally {
      client.release();
    }
  });
});

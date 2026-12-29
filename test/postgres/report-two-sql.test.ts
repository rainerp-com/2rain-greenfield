// postgres-suite: postgres-242 (estimate 25 s)
/**
 * REPORT-TWO-1, the statement alone: two sides that no code names, a bakery's
 * trays and what its shops say they got. Worked out by hand first, then drawn
 * rows against a model that goes row by row, then fifty thousand rows a side.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import type { PoolClient } from 'pg';

import type { ProvidedSource } from '../../packages/canonical-model/src/engine-sources.js';
import type { SourceBeside } from '../../packages/canonical-model/src/source-beside.js';
import {
  composeBeside,
  hiddenFigure,
  type BesidePair,
  type Side,
} from '../../packages/canonical-model/src/source-beside-read.js';
import {
  SourceReportChoicesSchema,
  sourceReportProblem,
  theirChoices,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import {
  besideStatement,
  openedStatement,
  type BesideSql,
} from '../../packages/postgres-provider/src/source-beside-sql.js';
import type { SourceStatement } from '../../packages/postgres-provider/src/source-report-sql.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'invented.bakery:column.';
const NAMES = [
  'loaf',
  'shop',
  'day',
  'unit',
  'many',
  'coin',
  'worth',
  'recipe',
  'recipe_name',
  'recipe_code',
];
const sourceOf = (local: string, label: string): ProvidedSource => ({
  provider: 'invented.bakery',
  sourceId: `invented.bakery:source.${local}`,
  label,
  row: 'one tray',
  columns: [
    ...(
      ['loaf', 'shop', 'unit', 'coin', 'recipe_name', 'recipe_code'] as const
    ).map((name) => ({
      columnId: `${NS}${name}`,
      label: name,
      value: { kind: 'text' as const },
      empty: true as const,
    })),
    {
      columnId: `${NS}recipe`,
      label: 'recipe',
      value: {
        kind: 'record',
        typeIds: ['invented.bakery:entity.recipe'],
        title: { columnId: `${NS}recipe_name` },
        code: { columnId: `${NS}recipe_code` },
      },
      empty: true,
    },
    {
      columnId: `${NS}day`,
      label: 'day',
      value: { kind: 'date' },
      empty: true,
    },
    {
      columnId: `${NS}many`,
      label: 'many',
      value: { kind: 'quantity', unit: { columnId: `${NS}unit` } },
      adds: true,
      empty: true,
    },
    {
      columnId: `${NS}worth`,
      label: 'worth',
      value: { kind: 'money', currency: { columnId: `${NS}coin` } },
      adds: true,
      empty: true,
    },
  ],
  parts: [
    {
      partId: 'invented.bakery:part.all',
      label: 'All',
      rests: { queryIds: ['invented.bakery:query.all'], fieldIds: [] },
    },
  ],
  speaksOf: 'now',
  companies: 'one',
  order: [],
  limits: { rows: 1_000_000 },
});
const OURS = sourceOf('trays', 'Trays');
const THEIRS = sourceOf('slips', 'Slips');
const NOW = {
  company: '00000000-0000-4000-8000-000000000001',
  day: '2027-06-15',
  zone: 'UTC',
  boundary: '00:00',
};
type Tray = Partial<Record<(typeof NAMES)[number], string | null>>;
const statement = (
  text: string,
  values: unknown[],
): Extract<SourceStatement, { kind: 'statement' }> => ({
  kind: 'statement',
  text,
  values,
  columns: Object.fromEntries(NAMES.map((n) => [n, `${NS}${n}`])),
});
const TYPES = NAMES.map(
  (n) =>
    `${n} ${n === 'day' ? 'date' : n === 'many' || n === 'worth' ? 'numeric' : 'text'}`,
).join(',');
const relation = (rows: readonly Tray[]) =>
  statement(
    `SELECT row_number() OVER ()::text AS row_id,x.* FROM jsonb_to_recordset($1::jsonb) AS x(${TYPES})`,
    [JSON.stringify(rows)],
  );

function report(
  beside: Partial<SourceBeside> = {},
  more: Record<string, unknown> = {},
  figure = 'worth',
): SourceReportChoices {
  const choices = SourceReportChoicesSchema.parse({
    sourceId: OURS.sourceId,
    rows: { kind: 'by', columns: [{ columnId: `${NS}loaf` }] },
    figures: [{ columnId: `${NS}${figure}`, label: 'Baked', show: 'net' }],
    total: 'All',
    csv: true,
    beside: {
      ours: 'Bakery',
      theirs: 'Shops',
      sourceId: THEIRS.sourceId,
      on: [{ columnId: `${NS}loaf`, emptyMeets: true }],
      pairs: [
        {
          columnId: `${NS}${figure}`,
          label: 'Got',
          show: 'net',
          difference: 'Difference',
          ofOurs: 'Of baked',
          ofTheirs: 'Of got',
        },
      ],
      ...beside,
    },
    ...more,
  });
  assert.equal(
    sourceReportProblem(choices, (id) =>
      [OURS, THEIRS].find((one) => one.sourceId === id),
    ),
    null,
  );
  return choices;
}
const inputOf = (
  choices: SourceReportChoices,
  ours: SourceStatement,
  theirs: SourceStatement,
  hidden: ReadonlySet<Side> = new Set(),
): BesideSql => {
  const side = (
    source: ProvidedSource,
    of: SourceReportChoices,
    rows: SourceStatement,
    kept: boolean,
  ) => ({
    source,
    choices: of,
    now: NOW,
    relation: rows,
    kept: new Set<string>(),
    hidden: new Set(kept ? of.figures.map((f) => f.columnId) : []),
    most: 0,
    ...(of.day !== undefined && {
      day: of.day,
      period: { from: '2027-06-01', through: '2027-06-30' },
    }),
  });
  return {
    ours: side(OURS, choices, ours, hidden.has('ours')),
    theirs: side(THEIRS, theirChoices(choices)!, theirs, hidden.has('theirs')),
    choices,
    differs: choices.beside!.differs ?? null,
    only: new Map(),
    most: 2000,
  };
};
const cell = ({ amounts, none, pers }: BesidePair['ours']) =>
  amounts.length
    ? amounts
        .map(({ per, value }) => `${value}${per ? ` ${per}` : ''}`)
        .join('+')
    : `${none!}${pers ? ` ${pers.join('/')}` : ''}`;
const line = ({ ours, theirs, difference, ofOurs, ofTheirs }: BesidePair) =>
  [ours, theirs, difference, ofOurs, ofTheirs].map(cell);

async function run(
  client: PoolClient,
  choices: SourceReportChoices,
  ours: readonly Tray[],
  theirs: readonly Tray[],
  partly: readonly Side[] = [],
  kept: readonly Side[] = [],
) {
  const reading = await besideStatement(
    client,
    inputOf(choices, relation(ours), relation(theirs), new Set(kept)),
  );
  assert.ok(reading);
  const part = composeBeside({
    choices,
    ours: OURS,
    theirs: THEIRS,
    reading,
    partly: new Set(partly),
    hidden: new Set(kept.map((side) => hiddenFigure(side, 0))),
  });
  return {
    part,
    rows: part.rows.map((row) => [
      ...row.keys,
      ...row.pairs.flatMap((pair) => line(pair)),
    ]),
    total: part.total?.flatMap((pair) => line(pair)),
  };
}
const SEVERAL = ['several', 'several', 'several'] as const;
const cad = (loaf: string | null, worth: string | null): Tray => ({
  loaf,
  worth,
  coin: 'CAD',
});

void test('two sides, worked out by hand', async (t) => {
  await withEphemeralPostgres('report-two-sql', async ({ pool }) => {
    const client = await pool.connect();
    const ours = [
      cad('Rye', '60.00'),
      cad('Rye', '40.00'),
      cad('Spelt', '30.00'),
      cad('Bun', '12.50'),
      cad(null, '7.00'),
    ];
    const theirs = [
      cad('Rye', '80.00'),
      cad('Bun', '12.50'),
      cad('Oat', '5.00'),
      cad(null, '10.00'),
    ];
    try {
      await t.test('a missing row is not there, never 0', async () => {
        const { rows, total, part } = await run(client, report(), ours, theirs);
        assert.deepEqual(rows, [
          ['Bun', '12.50 CAD', '12.50 CAD', '0.00 CAD', '0.0', '0.0'],
          ['Oat', 'notThere', '5.00 CAD', 'oneSide', 'oneSide', 'oneSide'],
          ['Rye', '100.00 CAD', '80.00 CAD', '20.00 CAD', '20.0', '25.0'],
          ['Spelt', '30.00 CAD', 'notThere', 'oneSide', 'oneSide', 'oneSide'],
          [null, '7.00 CAD', '10.00 CAD', '-3.00 CAD', '-42.9', '-30.0'],
        ]);
        // 149.50 less 107.50; 42.00 of 149.50 is 28.1, and no sum of percents.
        assert.deepEqual(total, [
          '149.50 CAD',
          '107.50 CAD',
          '42.00 CAD',
          '28.1',
          '39.1',
        ]);
        assert.deepEqual(part.count, {
          all: 5,
          onlyOurs: 1,
          onlyTheirs: 1,
          apart: 0,
        });
      });
      await t.test('missing is nothing where the company says so', async () => {
        const { rows, total } = await run(
          client,
          report({ missingIsNothing: { theirs: true } }),
          ours,
          theirs,
        );
        assert.deepEqual(rows[1]!.slice(0, 4), [
          'Oat',
          'notThere',
          '5.00 CAD',
          'oneSide',
        ]);
        assert.deepEqual(rows[3], [
          'Spelt',
          '30.00 CAD',
          '0.00 CAD',
          '30.00 CAD',
          '100.0',
          'nothing',
        ]);
        assert.equal(total![2], '42.00 CAD');
      });
      await t.test('only what differs, with the totals of all', async () => {
        const by = async (
          differs: NonNullable<SourceBeside['differs']>,
          nothing = false,
        ) => {
          const { rows, total, part } = await run(
            client,
            report({
              differs,
              ...(nothing && {
                missingIsNothing: { ours: true, theirs: true },
              }),
            }),
            ours,
            theirs,
          );
          assert.equal(total![2], '42.00 CAD');
          assert.equal(part.count.all, 5);
          return rows.map(([key]) => key);
        };
        assert.deepEqual(await by({ by: 'amount', more: '0' }), [
          'Oat',
          'Rye',
          'Spelt',
          null,
        ]);
        assert.deepEqual(await by({ by: 'amount', more: '3' }), [
          'Oat',
          'Rye',
          'Spelt',
        ]);
        assert.deepEqual(await by({ by: 'amount', more: '5' }, true), [
          'Rye',
          'Spelt',
        ]);
        assert.deepEqual(await by({ by: 'ofOurs', more: '20' }, true), [
          'Oat',
          'Spelt',
          null,
        ]);
      });
      await t.test('two currencies are never subtracted', async () => {
        const { rows, total } = await run(
          client,
          report({ missingIsNothing: { ours: true, theirs: true } }),
          [
            cad('Rye', '10.00'),
            { loaf: 'Bun', worth: '4.00', coin: 'CAD' },
            { loaf: 'Bun', worth: '6.00', coin: 'USD' },
          ],
          [
            { loaf: 'Rye', worth: '9.00', coin: 'USD' },
            { loaf: 'Bun', worth: '1.00', coin: 'CAD' },
            { loaf: 'Bun', worth: '6.50', coin: 'USD' },
          ],
        );
        assert.deepEqual(rows, [
          [
            'Bun',
            '4.00 CAD+6.00 USD',
            '1.00 CAD+6.50 USD',
            '3.00 CAD+-0.50 USD',
            '75.0 CAD+-8.3 USD',
            '300.0 CAD+-7.7 USD',
          ],
          [
            'Rye',
            '10.00 CAD',
            '9.00 USD',
            'units CAD/USD',
            'units CAD/USD',
            'units CAD/USD',
          ],
        ]);
        assert.equal(total![2], '13.00 CAD+-9.50 USD');
      });
      await t.test('a unit is turned as the company wrote it', async () => {
        const many = (loaf: string, n: string, unit: string): Tray => ({
          loaf,
          many: n,
          unit,
        });
        const [a, b] = [
          [many('Rye', '30', 'EA'), many('Bun', '5', 'ea')],
          [many('Rye', '2', 'Box'), many('Bun', '4', 'EA')],
        ];
        const plain = await run(client, report({}, {}, 'many'), a, b);
        assert.equal(plain.rows[1]![3], 'units EA/Box');
        // Capitals make no other unit.
        assert.match(plain.rows[0]![3]!, /^1 (?:EA|ea)$/u);
        const turned = await run(
          client,
          report({ turns: [{ from: 'BOX', is: '12', to: 'EA' }] }, {}, 'many'),
          a,
          b,
        );
        assert.deepEqual(turned.rows[1]!.slice(1, 4), [
          '30 EA',
          '24 EA',
          '6 EA',
        ]);
      });
      await t.test('what nobody knows is in no difference', async () => {
        const { rows, total } = await run(
          client,
          report(),
          [cad('Rye', '10.00'), cad('Rye', null), cad('Bun', '1.00')],
          [cad('Rye', '9.00'), cad('Bun', '1.00')],
        );
        assert.deepEqual(rows[1], [
          'Rye',
          '10.00 CAD',
          '9.00 CAD',
          'unknown',
          'unknown',
          'unknown',
        ]);
        assert.equal(total![2], 'unknown');
      });
      await t.test('a part of a side, and a figure that is kept', async () => {
        const part = await run(client, report(), ours, theirs, ['theirs']);
        assert.deepEqual(part.rows[2], [
          'Rye',
          '100.00 CAD',
          '80.00 CAD',
          'partly',
          'partly',
          'partly',
        ]);
        assert.equal(part.rows[3]![2], 'notShown');
        assert.equal(part.total![2], 'partly');
        const kept = await run(client, report(), ours, theirs, [], ['ours']);
        assert.deepEqual(kept.rows[2], [
          'Rye',
          'hidden',
          '80.00 CAD',
          'hidden',
          'hidden',
          'hidden',
        ]);
        assert.deepEqual(kept.total, [
          'hidden',
          '107.50 CAD',
          'hidden',
          'hidden',
          'hidden',
        ]);
      });
      await t.test(
        'days meet by month, words loosely, signs turn',
        async () => {
          const choices = report(
            {
              on: [
                { columnId: `${NS}day`, by: 'month' },
                { columnId: `${NS}shop`, loose: true, emptyMeets: true },
              ],
              day: `${NS}day`,
            },
            {
              rows: {
                kind: 'by',
                columns: [
                  { columnId: `${NS}day` },
                  { columnId: `${NS}shop`, none: 'No shop' },
                ],
              },
              figures: [
                {
                  columnId: `${NS}worth`,
                  label: 'Baked',
                  show: 'net',
                  turned: true,
                },
              ],
            },
          );
          const at = (day: string, shop: string | null, worth: string) => ({
            ...cad('Rye', worth),
            day,
            shop,
          });
          const { rows } = await run(
            client,
            choices,
            [
              at('2027-05-02', 'Éclair  Place', '-3.00'),
              at('2027-06-02', 'Éclair  Place', '-3.00'),
              at('2027-06-03', null, '-1.00'),
            ],
            [
              at('2027-06-30', ' éclair place', '2.00'),
              // Not in the period that its day counts in.
              at('2027-07-01', 'Éclair Place', '9.00'),
              at('2027-06-01', null, '1.00'),
            ],
          );
          assert.deepEqual(rows, [
            ['2027-05', 'Éclair  Place', '3.00 CAD', ...rows[0]!.slice(3)],
            [
              '2027-06',
              'Éclair  Place',
              '3.00 CAD',
              '2.00 CAD',
              '1.00 CAD',
              '33.3',
              '50.0',
            ],
            [
              '2027-06',
              'No shop',
              '1.00 CAD',
              '1.00 CAD',
              '0.00 CAD',
              '0.0',
              '0.0',
            ],
          ]);
          assert.equal(rows[0]![3], 'notThere');
        },
      );
      await t.test('a figure opens its own rows and their sum', async () => {
        const input = inputOf(report(), relation(ours), relation(theirs));
        const open = (keys: readonly (string | null)[] | null, side: Side) =>
          openedStatement(
            client,
            input,
            { side, pair: 0, keys, apart: '' },
            { from: 0, most: 50 },
          );
        const rye = await open(['Rye'], 'ours');
        assert.deepEqual(
          rye.rows.map((one) => one.value),
          ['60.00', '40.00'],
        );
        assert.deepEqual(rye.sums, [{ per: 'CAD', value: '100.00' }]);
        const without = await open([null], 'theirs');
        assert.deepEqual(without.sums, [{ per: 'CAD', value: '10.00' }]);
        assert.deepEqual((await open(null, 'theirs')).sums, [
          { per: 'CAD', value: '107.50' },
        ]);
        assert.equal((await open(['Oat'], 'ours')).all, 0);
      });
      await t.test(
        'two records of one name are never one row, by the code they are two',
        async () => {
          const baked = (id: string, code: string, worth: string): Tray => ({
            ...cad(null, worth),
            recipe: `invented.bakery:entity.recipe ${id}`,
            recipe_name: 'Bracket loaf',
            recipe_code: code,
          });
          const a = [
            baked('r1', 'B1', '10.00'),
            baked('r2', 'B2', '7.00'),
            baked('r2', 'B2', '1.00'),
          ];
          // Many lines of a slip with one word are simply added up.
          const b = [cad('Bracket loaf', '4.00'), cad('Bracket loaf', '6.00')];
          const rows = {
            rows: { kind: 'by', columns: [{ columnId: `${NS}recipe` }] },
          };
          const by = (how: 'name' | 'code') =>
            report({ on: [{ columnId: `${NS}loaf`, by: how }] }, rows);
          for (const choices of [
            by('name'),
            // The column of the name alone says the same record.
            report(
              { on: [{ columnId: `${NS}loaf` }] },
              {
                rows: {
                  kind: 'by',
                  columns: [{ columnId: `${NS}recipe_name` }],
                },
              },
            ),
          ]) {
            const named = await run(client, choices, a, b);
            assert.deepEqual(named.rows.toSorted(), [
              ['Bracket loaf', '10.00 CAD', 'apart', ...SEVERAL],
              ['Bracket loaf', '8.00 CAD', 'apart', ...SEVERAL],
              ['Bracket loaf', 'apart', '10.00 CAD', ...SEVERAL],
            ]);
            assert.deepEqual(named.total!.slice(0, 3), [
              '18.00 CAD',
              '10.00 CAD',
              '8.00 CAD',
            ]);
            assert.deepEqual(named.part.count, {
              all: 3,
              onlyOurs: 0,
              onlyTheirs: 0,
              apart: 3,
            });
            assert.deepEqual(named.part.rows[0]!.pairs[0]!.difference.called, {
              ours: 2,
              theirs: 1,
              word: 'Bracket loaf',
            });
            const second = named.part.rows.find((row) =>
              row.apart.endsWith('r2'),
            )!;
            // Each opens its own rows alone.
            const behind = await openedStatement(
              client,
              inputOf(choices, relation(a), relation(b)),
              {
                side: 'ours',
                pair: 0,
                keys: second.raw,
                apart: second.apart,
              },
              { from: 0, most: 50 },
            );
            assert.deepEqual(behind.sums, [{ per: 'CAD', value: '8.00' }]);
          }
          const coded = await run(client, by('code'), a, [
            cad('B1', '9.00'),
            cad('B2', '8.00'),
          ]);
          assert.deepEqual(
            coded.rows.map((row) => row.slice(0, 4)),
            [
              ['Bracket loaf', '10.00 CAD', '9.00 CAD', '1.00 CAD'],
              ['Bracket loaf', '8.00 CAD', '8.00 CAD', '0.00 CAD'],
            ],
          );
        },
      );
      await t.test(
        'without a word nothing is the same, unless the company says so',
        async () => {
          const a = [cad(null, '40.00'), cad('Rye', '2.00')];
          const b = [cad(null, '5.00'), cad('Rye', '2.00')];
          const apart = await run(
            client,
            report(
              {
                on: [{ columnId: `${NS}loaf` }],
                missingIsNothing: { ours: true, theirs: true },
              },
              {
                rows: {
                  kind: 'by',
                  columns: [{ columnId: `${NS}loaf`, none: 'Without a code' }],
                },
              },
            ),
            a,
            b,
          );
          assert.deepEqual(apart.rows.slice(1), [
            ['Without a code', '40.00 CAD', 'apart', 'empty', 'empty', 'empty'],
            ['Without a code', 'apart', '5.00 CAD', 'empty', 'empty', 'empty'],
          ]);
          assert.deepEqual(
            apart.part.without.map(({ side, value, share }) => [
              side,
              value,
              share,
            ]),
            [
              ['ours', '40.00', '95.2'],
              ['theirs', '5.00', '71.4'],
            ],
          );
        },
      );
      await t.test('drawn rows agree with a model of each row', async () => {
        let at = 7;
        const below = (n: number) => {
          at = (at * 48_271) % 2_147_483_647;
          return at % n;
        };
        const draw = () =>
          Array.from({ length: below(30) }, () => ({
            ...cad(
              ['Rye', 'Bun', 'Oat', 'Spelt', null][below(5)]!,
              `${String(below(40) - 12)}.${String(10 + below(80))}`,
            ),
            coin: below(6) ? 'CAD' : 'USD',
          }));
        const cents = (text: string) => Math.round(Number(text) * 100);
        for (let n = 0; n < 150; n += 1) {
          const [a, b] = [draw(), draw()];
          const { rows, part } = await run(client, report(), a, b);
          const sum = (of: readonly Tray[], loaf: string | null) => {
            const by = new Map<string, number>();
            for (const one of of)
              if (one.loaf === loaf)
                by.set(one.coin!, (by.get(one.coin!) ?? 0) + cents(one.worth!));
            return by;
          };
          const names = new Set([...a, ...b].map((one) => one.loaf ?? null));
          assert.equal(rows.length, names.size);
          for (const row of part.rows) {
            const loaf = row.keys[0]!;
            const [x, y] = [sum(a, loaf), sum(b, loaf)];
            const pair = row.pairs[0]!;
            const read = (one: BesidePair['ours']) =>
              new Map(one.amounts.map((v) => [v.per!, cents(v.value)]));
            assert.deepEqual([...read(pair.ours)].sort(), [...x].sort());
            assert.deepEqual([...read(pair.theirs)].sort(), [...y].sort());
            const alike =
              x.size === y.size && [...x.keys()].every((per) => y.has(per));
            assert.equal(pair.difference.amounts.length > 0, alike);
            if (alike)
              for (const [per, value] of read(pair.difference))
                assert.equal(value, x.get(per)! - y.get(per)!);
          }
        }
      });
      await t.test(
        'fifty thousand rows a side in under two seconds',
        async () => {
          // 5,000 loaves in 10 shops; one in a thousand differs.
          const many = (off: string) =>
            statement(
              `SELECT n::text AS row_id,'L-'||n%5000 AS loaf,'S-'||n%10 AS shop,date '2027-06-01' AS day,'EA' AS unit,
               1::numeric AS many,'CAD' AS coin,(n%97)::numeric+CASE WHEN n%1000=0 THEN ${off} ELSE 0 END AS worth,
               NULL::text AS recipe,NULL::text AS recipe_name,NULL::text AS recipe_code
             FROM generate_series(1,50000) n`,
              [],
            );
          const choices = report(
            {
              on: [{ columnId: `${NS}loaf` }, { columnId: `${NS}shop` }],
              differs: { by: 'amount', more: '0' },
            },
            {
              rows: {
                kind: 'by',
                columns: [{ columnId: `${NS}loaf` }, { columnId: `${NS}shop` }],
              },
            },
          );
          const input = inputOf(choices, many('0'), many('0.50'));
          const took: number[] = [];
          for (let i = 0; i < 5; i += 1) {
            const from = performance.now();
            const reading = await besideStatement(client, input);
            took.push(performance.now() - from);
            assert.equal(reading?.count.all, 5000);
            assert.equal(
              reading.sums.filter((one) => one.what === 'row').length,
              5,
            );
          }
          t.diagnostic(
            `50,000 rows a side: ${took.map((ms) => ms.toFixed(0)).join(', ')} ms`,
          );
          assert.ok(took.toSorted((a, b) => a - b)[2]! < 2000, took.join(' '));
        },
      );
    } finally {
      client.release();
    }
  });
});

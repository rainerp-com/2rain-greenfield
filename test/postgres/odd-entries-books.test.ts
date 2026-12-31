// postgres-suite: postgres-469 (estimate 85 s)
/**
 * EXPLAIN-1: the same rules over the posted lines of the books. An entry booked
 * twice is found once, however many lines it has; what was taken back and booked
 * again is not twice; a job on an account it never stood on is found, and only
 * what was before it counts. An entry stands there once for each different
 * finding, with every line of it, and a yes to one never hides another. An engine
 * the test makes up shows what no window of days may change. And the speed: twenty rules together over 100,000
 * rows of a type without money, inside the time a list has.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { bindCondition } from '../../packages/canonical-model/src/condition.js';
import { BOOKS_COLUMNS as C } from '../../packages/canonical-model/src/books-sources.js';
import type { ProvidedSource } from '../../packages/canonical-model/src/engine-sources.js';
import type { OddRule } from '../../packages/canonical-model/src/odd-rules.js';
import {
  ODD,
  ODD_PROVIDER,
  ODD_SOURCE,
  oddPartId,
} from '../../packages/canonical-model/src/odd-source.js';
import {
  isOneOf,
  sourceValues,
} from '../../packages/canonical-model/src/source-condition.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import { applied } from '../helpers/books-ask-design.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import { opened } from '../helpers/books-proof-world.js';
import { UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import {
  cask,
  CASK,
  CASKS,
  made,
  oddList,
  oddReaders,
  RIGHT,
  withCasks,
} from '../helpers/odd-entries-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import {
  withResultMarks,
  type MarksWorld,
} from '../helpers/result-marks-world.js';

const LINES = 'northstar.ledger:source.posted_lines';
const NS = 'northstar.app';
const books = (label: string, more: object) => ({
  kind: 'declareOddRule',
  source: LINES,
  label,
  day: C.day,
  figure: C.net,
  ...more,
});
/** Every rule there may be: four over the books, the others over the casks. */
const RULES = [
  books('Booked twice', {
    how: 'twice',
    by: [C.code, C.party, C.job],
    days: '0',
    ...RIGHT,
  }),
  books('Round costs', {
    how: 'round',
    round: ['CAD 1000 from 5000'],
    only: [`${C.group}=operating`],
    ...RIGHT,
  }),
  books('A new account for a job', {
    how: 'together',
    first: C.job,
    second: C.code,
    least: '3',
    ...RIGHT,
  }),
  books('A cost below zero', {
    how: 'side',
    must: 'above',
    only: [`${C.group}=operating`],
  }),
  ...Array.from({ length: 16 }, (_, n) => {
    const kinds = [
      { how: 'twice', by: [cask('name'), cask('cellar')], days: String(n % 4) },
      {
        how: 'together',
        first: cask('name'),
        second: cask('cellar'),
        least: String(n + 3),
      },
      { how: 'side', by: [cask('cellar')], least: '5' },
      { how: 'round', round: ['1000 from 5000'] },
    ];
    return {
      kind: 'declareOddRule',
      source: CASKS,
      label: `Casks ${String(n)}`,
      day: cask('filled_on'),
      figure: cask('litres'),
      ...kinds[n % kinds.length],
    };
  }),
];
const added = (authored: Json): Json => {
  const ruled = applied(withCasks(authored), RULES);
  return applied(ruled, [oddList(ruled)]);
};

test(
  'EXPLAIN-1: odd entries of the books, and twenty rules over 100,000 rows',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'odd-entries-books',
      'bill',
      async (w) => {
        const company = await w.company();
        const app = await opened(w, 'odd-entries-books');
        const { list, right } = oddReaders(app.runtime);
        const today = Date.now();
        const ago = (days: number) =>
          new Date(today - days * 86_400_000).toISOString().slice(0, 10);
        for (const [code, kind, label] of [
          ['1010', 'cash', 'Bank'],
          ['5000', 'cost_of_sales', 'Steel'],
        ])
          await w.pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
            [
              ...w.scope,
              company,
              code,
              `northstar.ledger:role.${kind!}`,
              label,
            ],
          );
        const weir = await w.job(company, 'Weir');
        const book = async (
          day: string,
          debit: string,
          amount: string,
          job?: string,
        ) =>
          (
            await w.journal(
              company,
              [
                [debit, 'debit', amount, job ? { [UNIT_LINK]: job } : {}],
                ['1010', 'credit', amount],
              ],
              {},
              { date: day },
            )
          ).post();
        const under = async (label: string) =>
          (await list(company)).rows.filter(({ rule }) => rule === label);

        await book(ago(40), '5000', '120', weir);
        await book(ago(35), '5000', '130', weir);
        await book(ago(30), '5000', '140', weir);
        await book(ago(25), '6000', '55.5', weir);
        await book(ago(20), '6000', '150');

        await t.test('nothing is odd that was there once', async () => {
          assert.deepEqual(await under('Booked twice'), []);
        });
        await t.test('booked twice, it is found once', async () => {
          await book(ago(20), '6000', '150');
          const [found, ...more] = await under('Booked twice');
          assert.ok(found);
          assert.deepEqual(more, [], 'one entry stands under a rule twice');
          assert.equal(found.title, 'By hand', 'the entry is not named');
          assert.match(String(found.about), /Account number: \d{4}/u);
          assert.match(String(found.beside), /2 are alike/u);
        });
        await t.test('a job on an account it never had', async () => {
          const found = await under('A new account for a job');
          assert.equal(found.length, 1);
          assert.match(
            String(found[0]!.beside),
            /^Weir stood 3 times in the 12 months before, never with 6000; the last time with 5000$/u,
          );
          // The same slip again next time does not make the first one vanish.
          await book(ago(5), '6000', '57', weir);
          assert.equal(
            (await under('A new account for a job')).length,
            1,
            'a mistake that was copied is hidden by its copy',
          );
        });
        await t.test(
          'taken back and booked again is neither twice nor below zero',
          async () => {
            const bill = async () => {
              const paper = await w.document('fee_note', company, ago(15), [
                { amount: '640' },
              ]);
              await paper.issue('640');
              return paper;
            };
            const before = (await under('Booked twice')).length;
            const wrong = await bill();
            await wrong.void();
            await bill();
            assert.equal(
              (await under('Booked twice')).length,
              before,
              'what was taken back counts as booked',
            );
            assert.deepEqual(
              await under('A cost below zero'),
              [],
              'what takes an entry back stands on the wrong side',
            );
            await bill();
            assert.equal((await under('Booked twice')).length, before + 1);
          },
        );

        await t.test('each different finding of an entry', async (tt) => {
          const other = await w.company();
          for (const [code, kind, label] of [
            ['1010', 'cash', 'Bank'],
            ['5100', 'expense', 'Rent'],
            ['5200', 'expense', 'Phone'],
            ['5300', 'expense', 'Steel'],
            ['6400', 'expense', 'Repairs'],
          ])
            await w.pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
              [
                ...w.scope,
                other,
                code,
                `northstar.ledger:role.${kind!}`,
                label,
              ],
            );
          /** Costs by account, all paid from the bank. */
          const spend = async (
            days: number,
            costs: readonly (readonly [string, number])[],
            job?: string,
          ) =>
            (
              await w.journal(
                other,
                [
                  ...costs.map(
                    ([code, amount]) =>
                      [
                        code,
                        'debit',
                        String(amount),
                        job ? { [UNIT_LINK]: job } : {},
                      ] as const,
                  ),
                  [
                    '1010',
                    'credit',
                    String(costs.reduce((sum, [, one]) => sum + one, 0)),
                  ],
                ],
                {},
                { date: ago(days) },
              )
            ).post();
          const found = async (label: string, view?: string) =>
            (await list(other, view)).rows.filter(({ rule }) => rule === label);
          /** The size of an amount as a list writes it: “1,500.00 CAD”. */
          const sum = (of: { readonly amount?: string | null } | undefined) =>
            Number(String(of?.amount).replace(/[^\d.]/gu, ''));
          const amounts = (rows: Awaited<ReturnType<typeof found>>) =>
            rows.map(sum).sort((x, y) => x - y);
          const agree = async (rowId: string) => {
            const button = await right(other, rowId);
            const seen = await button.read({ why: 'It is' });
            assert.ok(seen?.kind === 'review', JSON.stringify(seen));
            const done = await button.yes(seen, { why: 'It is' });
            assert.equal(done?.kind, 'done', JSON.stringify(done));
            return JSON.stringify(seen);
          };

          await tt.test('one entry in two pairs', async () => {
            await spend(12, [
              ['5100', 1500],
              ['5200', 80],
            ]);
            await spend(12, [['5100', 1500]]);
            await spend(12, [['5200', 80]]);
            const both = await found('Booked twice');
            assert.deepEqual(
              amounts(both),
              [80, 1500],
              'a second pair of one entry is not told',
            );
            await agree(both.find((one) => sum(one) === 80)!.rowId);
            assert.deepEqual(
              amounts(await found('Booked twice')),
              [1500],
              'a yes to one pair hides the other',
            );
          });
          await tt.test(
            'a journal copied whole stands there once',
            async () => {
              for (let n = 0; n < 2; n += 1)
                await spend(14, [
                  ['5100', 1501],
                  ['5200', 81],
                ]);
              const rows = (await found('Booked twice')).filter(
                (one) => sum(one) === 1582,
              );
              assert.equal(rows.length, 1);
              assert.equal((await found('Booked twice')).length, 2);
              assert.match(
                String(rows[0]!.about),
                /; and 2 more lines of this entry$/u,
              );
              const read = await agree(rows[0]!.rowId);
              for (const line of [
                /Account number 1010[^;"]*: -1582(?:\.00)? CAD/u,
                /Account number 5100[^;"]*: 1501(?:\.00)? CAD/u,
                /Account number 5200[^;"]*: 81(?:\.00)? CAD/u,
              ])
                assert.match(read, line, 'a line is not read before the yes');
            },
          );
          await tt.test('two odd lines of one entry are one row', async () => {
            await spend(10, [
              ['5100', 5000],
              ['5200', 20000],
              ['5300', 7],
            ]);
            const [row, ...more] = await found('Round costs');
            assert.deepEqual(more, []);
            assert.equal(sum(row), 20000, 'not by its largest line');
            assert.equal(row!.about, 'and 1 more line of this entry');
            const read = await agree(row!.rowId);
            assert.match(
              read,
              /Account number 5200: 20000(?:\.00)? CAD; Account number 5100: 5000(?:\.00)? CAD/u,
            );
            assert.deepEqual(await found('Round costs'), []);
          });
          await tt.test(
            'two entries on the first day of a new pair',
            async () => {
              const job = await w.job(other, 'Weir');
              for (let n = 0; n < 5; n += 1)
                await spend(40 - n, [['5300', 31 + n]], job);
              await spend(8, [['6400', 120]], job);
              await spend(8, [['6400', 9800]], job);
              const both = await found('A new account for a job');
              assert.deepEqual(amounts(both), [120, 9800]);
              await agree(both.find((one) => sum(one) === 120)!.rowId);
              assert.deepEqual(
                amounts(await found('A new account for a job')),
                [9800],
              );
            },
          );
        });

        await t.test('of an engine that the test makes up', async (tt) => {
          // It says "Behind a door" where it hides a name.
          const fog = (local: string) => `fog.engine:column.${local}`;
          const FOG = 'fog.engine:source.sightings';
          const words = { kind: 'text' } as const;
          const source: ProvidedSource = {
            provider: 'fog.engine',
            sourceId: FOG,
            label: 'Sightings',
            row: 'one sighting',
            columns: [
              { columnId: fog('day'), label: 'Day', value: { kind: 'date' } },
              { columnId: fog('who'), label: 'Who', value: words },
              { columnId: fog('where'), label: 'Where', value: words },
              { columnId: fog('walk'), label: 'Walk', value: words },
              {
                columnId: fog('back'),
                label: 'Undoes',
                value: { kind: 'yesNo' },
              },
              {
                columnId: fog('how_many'),
                label: 'How many',
                value: { kind: 'count', unit: 'birds' },
              },
            ],
            parts: [],
            companies: 'one',
            speaksOf: 'period',
            order: [],
            limits: { rows: 100 },
            together: { columnId: fog('walk') },
            takesBack: { columnId: fog('back') },
          };
          /** Walk, days ago, who, where, how many, and if it undoes another. */
          type Sighting = readonly [
            walk: string,
            days: number,
            who: string,
            where: string,
            many: number,
            back?: true,
          ];
          let sightings: readonly Sighting[] | null | 'notYet' = [];
          let since = '';
          /** Seconds the engine takes for its rows, and what the list has. */
          let slow = 0;
          let time = 60_000;
          registerEngineSourceReader({
            provider: 'fog.engine',
            source: (at) => {
              since = at.period!.from;
              return Promise.resolve(
                sightings === null
                  ? { kind: 'refused' as const }
                  : sightings === 'notYet'
                    ? { kind: 'refused' as const, notYet: true as const }
                    : {
                        kind: 'statement' as const,
                        text: `SELECT walk||'/'||n AS row_id,walk,day::date AS day,who,"where",many::numeric AS many,back
                        FROM jsonb_to_recordset($1::jsonb) AS s(n int,walk text,day text,who text,"where" text,many int,back text) WHERE day::date BETWEEN $2::date AND $3::date${slow ? ` AND (n>0 OR pg_sleep(${String(slow)}) IS NOT NULL)` : ''}`,
                        values: [
                          JSON.stringify(
                            sightings.map(
                              ([walk, days, who, where, many, back], n) => ({
                                n,
                                walk,
                                day: ago(days),
                                who,
                                where,
                                many,
                                back: back ? 'yes' : 'no',
                              }),
                            ),
                          ),
                          at.period!.from,
                          at.period!.to,
                        ],
                        columns: {
                          walk: fog('walk'),
                          day: fog('day'),
                          who: fog('who'),
                          where: fog('where'),
                          many: fog('how_many'),
                          back: fog('back'),
                        },
                        keptAs: ['Behind a door'],
                      },
              );
            },
          });
          const ask = async (
            is: OddRule['is'],
            rows: readonly Sighting[] | null | 'notYet',
            {
              from = 10,
              rules = 1,
              ...more
            }: Partial<OddRule> & { from?: number; rules?: number } = {},
          ) => {
            sightings = rows;
            const all = Array.from({ length: rules }, (_, n): OddRule => ({
              id: `fog.engine:odd.rule${n ? String(n) : ''}`,
              label: 'Seen',
              sourceId: FOG,
              day: fog('day'),
              figure: fog('how_many'),
              months: 1,
              is,
              ...more,
            }));
            const end = performance.now() + time;
            // In a transaction, as every block asks it.
            const client = await w.pool.connect();
            await client.query('BEGIN');
            const answer = await engineSourceReader(ODD_PROVIDER).source!(
              {
                client,
                remaining: () => Math.max(1, end - performance.now()),
                view: {},
                storage: { entities: [] },
                companies: [{ company, day: ago(0) }],
                period: { from: ago(from), to: ago(0) },
                declared: {
                  detail: {
                    rules: all,
                    bases: { [FOG]: source },
                    rightLists: {},
                  },
                },
              } as never,
              ODD_SOURCE,
              all.map(oddPartId),
            ).finally(async () => {
              await client.query('ROLLBACK');
              client.release();
            });
            assert.ok(answer.kind === 'rows');
            return {
              ...answer,
              marks: answer.rows.map(({ rowId }) => rowId).sort(),
              said: answer.rows
                .map(
                  ({ values }) =>
                    `${values[ODD.about]!} ${values[ODD.quantity]!}`,
                )
                .sort(),
            };
          };
          const twice = (days: number) =>
            ({ kind: 'twice', same: [fog('who')], days }) as const;

          await tt.test(
            'a name that is hidden in a row is not compared',
            async () => {
              const { said, partly } = await ask(twice(0), [
                ['1', 0, 'Heron', 'Pond', 4],
                ['2', 0, 'Heron', 'Pond', 4],
                ['3', 0, 'Behind a door', 'Pond', 7],
                ['4', 0, 'Behind a door', 'Pond', 7],
              ]);
              assert.deepEqual(
                said,
                ['Who: Heron 4'],
                'two hidden names were taken for one',
              );
              assert.equal(partly, true, 'nothing says what is missing');
            },
          );
          await tt.test('more days between two than its months', async () => {
            const { said } = await ask(twice(62), [
              ['1', 58, 'Heron', 'Pond', 4],
              ['2', 5, 'Heron', 'Pond', 4],
            ]);
            assert.deepEqual(said, ['Who: Heron 4']);
            assert.equal(since, ago(72));
          });
          await tt.test(
            'no mark goes by the days somebody looks at',
            async () => {
              const weekly = Array.from({ length: 20 }, (_, n): Sighting => [
                String(n),
                3 + n * 7,
                'Heron',
                'Pond',
                4,
              ]);
              const [near, far] = [
                await ask(twice(7), weekly),
                await ask(twice(7), weekly, { from: 100 }),
              ];
              assert.equal(near.marks.length, 1);
              assert.deepEqual(far.marks, near.marks);
              const two: readonly Sighting[] = [
                ['1', 20, 'Heron', 'Pond', 40],
                ['1', 5, 'Heron', 'Pond', 30],
              ];
              const round = {
                kind: 'round',
                amounts: [{ per: 'Birds', step: '10', from: '10' }],
              } as const;
              const [short, long] = [
                await ask(round, two),
                await ask(round, two, { from: 30 }),
              ];
              assert.equal(short.marks.length, 1);
              assert.equal(long.marks.length, 2);
              assert.ok(long.marks.includes(short.marks[0]!));
            },
          );
          await tt.test(
            'all odd lines of an entry are in its mark',
            async () => {
              const round = {
                kind: 'round',
                amounts: [{ per: 'birds', step: '10', from: '10' }],
              } as const;
              const of = (small: number) =>
                ask(round, [
                  ['1', 5, 'Heron', 'Pond', 50],
                  ['1', 5, 'Gull', 'Pond', small],
                ]);
              const [was, same, now] = [
                await of(20),
                await of(20),
                await of(30),
              ];
              assert.deepEqual(was.said, ['and 1 more line of this entry 50']);
              assert.deepEqual(same.marks, was.marks);
              assert.notDeepEqual(
                now.marks,
                was.marks,
                'a line nobody read was said to be right',
              );
            },
          );
          await tt.test(
            'on the wrong side, each entry of that day',
            async () => {
              const { said, marks } = await ask(
                { kind: 'side', by: [fog('who')], least: 3 },
                [
                  ...[20, 19, 18].map((days): Sighting => [
                    String(days),
                    days,
                    'Heron',
                    'Pond',
                    4,
                  ]),
                  ['1', 5, 'Heron', 'Pond', -2],
                  ['2', 5, 'Heron', 'Pond', -90],
                ],
              );
              assert.deepEqual(said, ['Who: Heron -2', 'Who: Heron -90']);
              assert.equal(new Set(marks).size, 2);
            },
          );
          await tt.test(
            'what takes back a row outside of “only” leaves those inside alone',
            async () => {
              const { said } = await ask(
                twice(2),
                [
                  ['1', 5, 'Heron', 'Pond', 4],
                  ['2', 5, 'Heron', 'Pond', 4],
                  ['3', 4, 'Heron', 'Marsh', 4],
                  ['4', 3, 'Heron', 'Marsh', -4, true],
                ],
                {
                  keep: bindCondition(
                    isOneOf(fog('where'), ['Pond']),
                    sourceValues(source),
                  ),
                },
              );
              assert.deepEqual(said, ['Who: Heron 4']);
            },
          );
          await tt.test(
            'what is taken back is first what the rule keeps to alike',
            async () => {
              const pond = {
                keep: bindCondition(
                  isOneOf(fog('where'), ['Pond']),
                  sourceValues(source),
                ),
              };
              const marsh: Sighting = ['1', 6, 'Heron', 'Marsh', 4];
              const ponds: readonly Sighting[] = [
                ['2', 5, 'Heron', 'Pond', 4],
                ['3', 5, 'Heron', 'Pond', 4],
              ];
              const back = (walk: string, days: number): Sighting => [
                walk,
                days,
                'Heron',
                'Marsh',
                -4,
                true,
              ];
              const { said } = await ask(
                twice(2),
                [marsh, ...ponds, back('4', 4)],
                pond,
              );
              assert.deepEqual(
                said,
                ['Who: Heron 4'],
                'a row that nothing took back was left out without a word',
              );
              // Only where none of its own is left does it close another.
              for (const rows of [
                [...ponds, back('4', 4)],
                [marsh, ...ponds, back('4', 4), back('5', 3)],
              ])
                assert.deepEqual(
                  (await ask(twice(2), rows, pond)).said,
                  [],
                  'one that was taken back still counts',
                );
            },
          );
          await tt.test('no more than fifty lines are named', async () => {
            const round = {
              kind: 'round',
              amounts: [{ per: 'birds', step: '10', from: '10' }],
            } as const;
            const of = (last: number) =>
              ask(
                round,
                Array.from({ length: 60 }, (_, n): Sighting => [
                  '1',
                  5,
                  `Heron ${String(n)}`,
                  'Pond',
                  n === 59 ? last : 1000 - n * 10,
                ]),
              );
            const [was, now] = [await of(10), await of(20)];
            const named = was.rows[0]!.values[ODD.lines]!.split('; ');
            assert.equal(named.length, 51);
            assert.equal(named.at(-1), 'and 10 more');
            assert.deepEqual(was.said, [
              'and 59 more lines of this entry 1000',
            ]);
            assert.notDeepEqual(
              now.marks,
              was.marks,
              'a line that is not named is not in the mark',
            );
          });
          await tt.test('a source that refuses is named', async () => {
            const { rows, unread, notYet } = await ask(twice(0), null);
            assert.deepEqual(rows, []);
            assert.deepEqual(unread, ['northstar.odd:part.odd.rule']);
            assert.equal(notYet, undefined);
          });
          await tt.test('one that keeps nothing yet says so', async () => {
            const { rows, unread, notYet, said } = await ask(
              twice(0),
              'notYet',
            );
            assert.deepEqual(rows, []);
            assert.equal(unread, undefined);
            assert.deepEqual(notYet, ['northstar.odd:part.odd.rule']);
            assert.deepEqual(said, []);
          });
          await tt.test(
            'of many rules over many rows, those that fit are told',
            async () => {
              const pair: readonly Sighting[] = [
                ['1', 0, 'Heron', 'Pond', 4],
                ['2', 0, 'Heron', 'Pond', 4],
              ];
              const of = async (seconds: number, milliseconds: number) => {
                [slow, time] = [seconds, milliseconds];
                try {
                  const { rows, unread = [] } = await ask(twice(0), pair, {
                    rules: 12,
                  });
                  // Each rule is told or named, and never both.
                  assert.equal(rows.length + unread.length, 12);
                  assert.equal(new Set(unread).size, unread.length);
                  return rows.length;
                } finally {
                  [slow, time] = [0, 60_000];
                }
              };
              assert.equal(await of(0.4, 60_000), 12);
              // Time for two or three statements of 0.8 s, not for all twelve.
              const some = await of(0.8, 2_400);
              assert.ok(some > 0 && some < 12, String(some));
              // Not one statement fits: they are named, and nothing breaks.
              assert.equal(await of(0.8, 1_000), 0);
            },
          );
        });

        await t.test('books that have not started', async () => {
          const young = await w.company();
          await w.pool.query(
            'UPDATE platform.ledger_companies SET books_start=NULL WHERE company_id=$1',
            [young],
          );
          const ofBooks = RULES.slice(0, 4).map(({ label }) => label);
          const before = await list(young);
          assert.deepEqual([...before.notYet].sort(), ofBooks.sort());
          assert.deepEqual(before.unread, []);
          // Without the right to the books it is a missing right, as ever.
          await withoutRight(w)(
            'northstar.ledger:permission.journal_read',
            async () => {
              const { notYet, rows } = await list(young);
              assert.deepEqual(notYet, [], 'it is told whether they started');
              assert.deepEqual(rows, []);
            },
          );
        });
        await t.test('twenty rules over 100,000 rows', async () => {
          const recordId = await made(w, company, CASK, {
            [cask('name')]: 'One',
            [cask('filled_on')]: ago(3),
            [cask('litres')]: '5',
            [cask('cellar')]: `${NS}:option.custom_cask_cellar_upper`,
          });
          await many(w, recordId);
          const took: number[] = [];
          for (let i = 0; i < 3; i += 1) {
            const start = performance.now();
            const { rows, unread } = await list(company);
            took.push(Math.round(performance.now() - start));
            assert.ok(rows.length > 0);
            assert.deepEqual(unread, []);
          }
          t.diagnostic(`20 rules, 100,000 rows: ${took.join(', ')} ms`);
        });
        await app.close();
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      added,
    );
  },
);

/** The one cask 100,000 times over two years, by the database alone. */
async function many(
  { pool, trusted, scope }: MarksWorld,
  recordId: string,
): Promise<void> {
  const [found] = await trusted<{
    entity: {
      physicalTableName: string;
      columns: { canonicalFieldId?: string; physicalName: string }[];
    };
  }>([
    [
      `SELECT s AS entity FROM platform.active_release_pointers p,
         jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
           'northstar.compiler:projection-family.storage-target')->'entities') s
        WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
      [...scope, CASK],
    ],
  ]);
  const { physicalTableName, columns } = found!.entity;
  const of = (local: string) =>
    columns.find(({ canonicalFieldId }) => canonicalFieldId === cask(local))!
      .physicalName;
  const table = `north_star_module."${physicalTableName}"`;
  // Its triggers judge one record at a time, as a person writes them.
  await pool.query('BEGIN');
  await pool.query('SET LOCAL session_replication_role=replica');
  const { rows: own } = await pool.query<{ name: string }>(
    `SELECT string_agg(quote_ident(column_name),',') AS name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER' AND is_identity='NO'`,
    [physicalTableName],
  );
  await pool.query(
    `INSERT INTO ${table}(${own[0]!.name}) SELECT ${own[0]!.name} FROM (SELECT (jsonb_populate_record(c,jsonb_build_object(
        'record_id',gen_random_uuid(),$2::text,(c."${of('filled_on')}"-(n%700)),$3::text,((n*7919)%99991)/100.0+0.01,$4::text,'Cask '||(n%500),
        $5::text,CASE WHEN n%97=0 THEN $6::text ELSE c."${of('cellar')}" END))).*
       FROM ${table} c,generate_series(1,99999) n WHERE c.record_id=$1) many`,
    [
      recordId,
      of('filled_on'),
      of('litres'),
      of('name'),
      of('cellar'),
      `${NS}:option.custom_cask_cellar_lower`,
    ],
  );
  await pool.query('COMMIT');
  await pool.query(`ANALYZE ${table}`);
}

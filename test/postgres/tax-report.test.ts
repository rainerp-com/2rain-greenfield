// postgres-suite: postgres-451 (estimate 110 s)
/**
 * SALES-TAX-T8: the tax report of a period and its tie to the books, on
 * PostgreSQL. Each case has a company of its own, so no case leans on another.
 * Every rate, name and number is invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type {
  TaxReport,
  TaxReportAnswer,
  TaxReportFigure,
  TaxReportRequest,
} from '../../packages/postgres-provider/src/tax-report.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  READS_LEDGER,
  TAX_A,
  TAX_B,
  taxReportWorld,
} from '../helpers/tax-report-world.js';

const QUARTER = { from: '2026-01-01', through: '2026-03-31' };
const THREE = ['33.33', '33.33', '33.33'].map((amount) => ({ amount }));
type Actor = 'manager' | 'buyer';

test(
  'SALES-TAX-T8: the tax report and its tie to the books',
  { timeout: 900_000 },
  async (t) => {
    const slug = 'tax-report';
    await withEphemeralPostgres(
      slug,
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const w = await taxReportWorld(pool, databaseUrl, slug);
        const { app, issue, voided, company, scope } = w;
        try {
          const as = <T>(
            actor: Actor,
            work: (
              view: Parameters<typeof app.runtime.taxReport.read>[0],
            ) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              work,
            );
          const ask = (
            request: TaxReportRequest,
            actor: Actor = 'manager',
          ): Promise<TaxReportAnswer> =>
            as(actor, (view) => app.runtime.taxReport.read(view, request));
          const read = async (
            company: string,
            period: Partial<TaxReportRequest> = QUARTER,
            actor: Actor = 'manager',
          ): Promise<TaxReport> => {
            const answer = await ask({ company, ...period }, actor);
            assert.equal(answer.kind, 'report', JSON.stringify(answer));
            return answer as TaxReport;
          };
          const taxes = (report: TaxReport) =>
            report.taxes.map((r) => [
              r.currency,
              r.label,
              r.taxed,
              r.untaxed,
              r.collected,
              r.claimed,
              r.difference,
              r.unclaimed,
            ]);
          const accounts = (report: TaxReport) =>
            report.accounts.map((r) => [
              r.currency,
              r.code,
              r.bills,
              r.hand,
              r.opening,
              r.movement,
              r.difference,
            ]);
          /** Every figure of the report, opened: its rows add up to it. */
          const opened = async (
            company: string,
            period: Partial<TaxReportRequest> = QUARTER,
          ) => {
            const report = await read(company, period);
            const figures: [TaxReportFigure, string][] = [
              ...report.sales.map((r): [TaxReportFigure, string] => [
                {
                  figure: 'sales',
                  currency: r.currency,
                  tax: null,
                  account: null,
                },
                r.net,
              ]),
              ...report.taxes.flatMap((r) =>
                (
                  [
                    'taxed',
                    'untaxed',
                    'collected',
                    'claimed',
                    'difference',
                    'unclaimed',
                  ] as const
                ).map((figure): [TaxReportFigure, string] => [
                  { figure, currency: r.currency, tax: r.tax, account: null },
                  r[figure],
                ]),
              ),
              ...report.accounts.flatMap((r) =>
                (['bills', 'hand', 'opening', 'movement'] as const).map(
                  (figure): [TaxReportFigure, string] => [
                    {
                      figure,
                      currency: r.currency,
                      tax: null,
                      account: r.account,
                    },
                    r[figure],
                  ],
                ),
              ),
            ];
            for (const [behind, shown] of figures) {
              const { behind: rows } = await read(company, {
                ...period,
                behind,
              });
              assert.ok(rows);
              const cents = rows.rows.reduce(
                (sum, row) => sum + Math.round(Number(row.amount) * 100),
                0,
              );
              assert.deepEqual(
                [Number(rows.sum), cents],
                [Number(shown), Math.round(Number(shown) * 100)],
                `the rows behind ${JSON.stringify(behind)} do not add up to it`,
              );
            }
            return figures.length;
          };

          const first = await company('Example');
          const invoice = await issue('fee_note', '2026-01-15', THREE, {
            company: first.id,
          });
          const bill = await issue(
            'supplier_bill',
            '2026-02-10',
            [{ amount: '50' }],
            { company: first.id },
          );
          await t.test(
            'an invoice of 113.99 and a supplier bill of 57.00: A 10.00, 5.00, 5.00; B 4.00, 0.00',
            async () => {
              const report = await read(first.id);
              assert.deepEqual(taxes(report), [
                [
                  'CAD',
                  'Tax A',
                  '99.99',
                  '0.00',
                  '10.00',
                  '5.00',
                  '5.00',
                  '0.00',
                ],
                [
                  'CAD',
                  'Tax B',
                  '99.99',
                  '0.00',
                  '4.00',
                  '0.00',
                  '4.00',
                  '2.00',
                ],
              ]);
              assert.deepEqual(accounts(report), [
                ['CAD', '1300', '5.00', '0.00', '0.00', '5.00', '0.00'],
                ['CAD', '2100', '10.00', '0.00', '0.00', '10.00', '0.00'],
                ['CAD', '2110', '4.00', '0.00', '0.00', '4.00', '0.00'],
              ]);
              assert.equal(report.ties, true);
              assert.deepEqual(report.unposted, { counts: [], rows: [] });
            },
          );
          await t.test(
            'every figure opens the documents behind it, by name, and they add up to it',
            async () => {
              assert.equal(await opened(first.id), 25);
              const names = async (
                figure: TaxReportFigure['figure'],
                tax: string,
              ) =>
                (
                  await read(first.id, {
                    ...QUARTER,
                    behind: { figure, currency: 'CAD', tax, account: null },
                  })
                ).behind!.rows.map((row) => [
                  row.document?.record,
                  row.document?.number,
                  row.day,
                  row.amount,
                ]);
              const sold = [invoice, 'FN-000001', '2026-01-15', '10.00'];
              const bought = [bill, 'SB-000001', '2026-02-10'];
              assert.deepEqual(await names('collected', TAX_A), [sold]);
              assert.deepEqual(await names('claimed', TAX_A), [
                [...bought, '5.00'],
              ]);
              assert.deepEqual(await names('difference', TAX_A), [
                sold,
                [...bought, '-5.00'],
              ]);
              assert.deepEqual(await names('unclaimed', TAX_B), [
                [...bought, '2.00'],
              ]);
            },
          );
          await t.test(
            'a day before or after the bill leaves it out',
            async () => {
              const of = async (from: string, through: string) =>
                taxes(await read(first.id, { from, through })).map((r) => r[4]);
              assert.deepEqual(await of('2026-01-15', '2026-01-15'), [
                '10.00',
                '4.00',
              ]);
              assert.deepEqual(await of('2026-01-16', '2026-02-09'), []);
            },
          );

          await t.test(
            '2.00 entered by hand stands apart and still ties; so does tax brought over',
            async () => {
              const one = await company('By hand');
              await issue('fee_note', '2026-01-15', THREE, { company: one.id });
              await w.byHand(
                '2026-02-01',
                [
                  [one.at['6000']!, 'D', 200],
                  [one.at['2100']!, 'C', 200],
                ],
                'manual',
                one.id,
              );
              const report = await read(one.id);
              assert.deepEqual(accounts(report)[0], [
                'CAD',
                '2100',
                '10.00',
                '2.00',
                '0.00',
                '12.00',
                '0.00',
              ]);
              assert.deepEqual(
                taxes(report).map((r) => [r[1], r[4]]),
                [
                  ['Tax A', '10.00'],
                  ['Tax B', '4.00'],
                ],
                'an entry by hand counts as tax collected',
              );
              assert.equal(report.ties, true);
              await opened(one.id);
              await w.byHand(
                '2019-12-31',
                [
                  [one.at['3000']!, 'D', 4200],
                  [one.at['2100']!, 'C', 4200],
                ],
                'opening',
                one.id,
              );
              const before = await read(one.id, {
                from: '2019-12-01',
                through: '2026-03-31',
              });
              assert.deepEqual(accounts(before)[0], [
                'CAD',
                '2100',
                '10.00',
                '2.00',
                '42.00',
                '54.00',
                '0.00',
              ]);
              assert.equal(before.ties, true);
              assert.equal(taxes(before)[0]![4], '10.00');
            },
          );

          await t.test('one account for both taxes ties at 14.00', async () => {
            const one = await company('One account');
            await w.choose('tax_payable', TAX_B, one.at['2100']!, one.id);
            await issue('fee_note', '2026-01-15', THREE, { company: one.id });
            const report = await read(one.id);
            assert.deepEqual(accounts(report), [
              ['CAD', '2100', '14.00', '0.00', '0.00', '14.00', '0.00'],
            ]);
            assert.deepEqual(
              taxes(report).map((r) => r[4]),
              ['10.00', '4.00'],
            );
            assert.equal(report.ties, true);
            await opened(one.id);
          });

          await t.test(
            'a bill from before the account changed ties on the account it used',
            async () => {
              const one = await company('Changed');
              await issue('fee_note', '2026-01-15', THREE, { company: one.id });
              await w.choose(
                'tax_payable',
                TAX_A,
                await w.account('2120', 'tax_payable', one.id),
                one.id,
              );
              await issue('fee_note', '2026-02-15', [{ amount: '50' }], {
                company: one.id,
              });
              const report = await read(one.id);
              assert.deepEqual(
                accounts(report).map((r) => [r[1], r[2], r[5], r[6]]),
                [
                  ['2100', '10.00', '10.00', '0.00'],
                  ['2110', '6.00', '6.00', '0.00'],
                  ['2120', '5.00', '5.00', '0.00'],
                ],
                'a bill was looked for on an account it never used',
              );
              assert.equal(report.ties, true);
              assert.equal(taxes(report)[0]![4], '15.00');
            },
          );

          await t.test('two currencies are never added', async () => {
            const one = await company('Two currencies');
            await issue('fee_note', '2026-01-15', THREE, { company: one.id });
            await issue('fee_note', '2026-01-16', [{ amount: '70' }], {
              company: one.id,
              currency: 'USD',
            });
            const report = await read(one.id);
            assert.deepEqual(
              taxes(report).map((r) => [r[0], r[1], r[2], r[3], r[4]]),
              [
                ['CAD', 'Tax A', '99.99', '0.00', '10.00'],
                ['CAD', 'Tax B', '99.99', '0.00', '4.00'],
                ['USD', 'Tax A', '70.00', '0.00', '7.00'],
                ['USD', 'Tax B', '70.00', '0.00', '2.80'],
              ],
            );
            assert.deepEqual(
              accounts(report).map((r) => [r[0], r[1], r[5]]),
              [
                ['CAD', '2100', '10.00'],
                ['CAD', '2110', '4.00'],
                ['USD', '2100', '7.00'],
                ['USD', '2110', '2.80'],
              ],
            );
            assert.equal(report.ties, true);
            await opened(one.id);
          });

          await t.test(
            'a sale without one tax, or without any, is a sale without it; a credit is a minus',
            async () => {
              const one = await company('Not taxed');
              await issue('fee_note', '2026-01-15', THREE, { company: one.id });
              await issue(
                'fee_note',
                '2026-01-16',
                [
                  { amount: '20', code: 'ONLY-A' },
                  { amount: '30', code: 'NONE' },
                ],
                { company: one.id },
              );
              // A credit of an invoice from before tax is stored without a line.
              const old = await issue(
                'credit_note',
                '2026-02-02',
                [{ amount: '70', code: 'NONE' }],
                { company: one.id },
              );
              assert.equal(
                await w.planted(
                  `DELETE FROM platform.document_tax_lines l USING platform.document_tax_assessments a
                    WHERE a.assessment_id = l.assessment_id AND a.record_id = $1`,
                  [old],
                ),
                1,
              );
              await issue('credit_note', '2026-02-01', [{ amount: '9.99' }], {
                company: one.id,
              });
              const report = await read(one.id);
              assert.deepEqual(
                taxes(report).map((r) => [r[1], r[2], r[3], r[4]]),
                [
                  ['Tax A', '110.00', '30.00', '11.00'],
                  ['Tax B', '90.00', '50.00', '3.60'],
                ],
              );
              assert.deepEqual(
                report.sales.map((r) => r.net),
                ['140.00'],
              );
              assert.equal(report.ties, true);
              await opened(one.id);
            },
          );

          await t.test(
            'a voided bill stays in its own period and comes back as a minus on the day of the void',
            async () => {
              const one = await company('Voided');
              const gone = await issue('fee_note', '2026-01-15', THREE, {
                company: one.id,
              });
              await voided('fee_note', gone);
              const quarter = await read(one.id);
              assert.deepEqual(
                taxes(quarter).map((r) => [r[2], r[4]]),
                [
                  ['99.99', '10.00'],
                  ['99.99', '4.00'],
                ],
              );
              assert.equal(quarter.ties, true);
              const since = await read(one.id, { from: '2026-04-01' });
              assert.deepEqual(
                taxes(since).map((r) => [r[2], r[4]]),
                [
                  ['-99.99', '-10.00'],
                  ['-99.99', '-4.00'],
                ],
              );
              assert.equal(since.ties, true);
              const whole = await read(one.id, { from: '2026-01-01' });
              assert.deepEqual(
                taxes(whole).map((r) => [r[2], r[4]]),
                [
                  ['0.00', '0.00'],
                  ['0.00', '0.00'],
                ],
              );
              await opened(one.id, { from: '2026-04-01' });
            },
          );

          await t.test(
            'a tie that fails is named, each bill by itself, never netted',
            async () => {
              const one = await company('Broken');
              const id: string[] = [];
              for (const day of ['11', '12', '13', '14', '15'])
                id.push(
                  await issue('fee_note', `2026-01-${day}`, THREE, {
                    company: one.id,
                  }),
                );
              assert.equal((await read(one.id)).ties, true);
              const [up, down, lost, bare, undone] = id as [
                string,
                string,
                string,
                string,
                string,
              ];
              const shift = (record: string, cents: number) =>
                w.planted(
                  `UPDATE platform.ledger_lines l SET amount = l.amount + $2 FROM platform.ledger_entries x
                    WHERE x.entry_id = l.entry_id AND x.record_id = $1 AND l.qualifier = '${TAX_A}'`,
                  [record, cents],
                );
              // One cent too much on one bill, one too little on the next.
              assert.equal(await shift(up, 1), 1);
              assert.equal(await shift(down, -1), 1);
              const netted = await read(one.id);
              assert.deepEqual(accounts(netted)[0], [
                'CAD',
                '2100',
                '50.00',
                '0.00',
                '0.00',
                '50.00',
                '0.00',
              ]);
              const named = (report: TaxReport) =>
                report.broken.map((r) => [
                  r.document?.record,
                  r.why,
                  r.label,
                  r.stored,
                  r.booked,
                ]);
              assert.equal(
                netted.ties,
                false,
                'two wrong bills that cancel out were hidden',
              );
              assert.deepEqual(named(netted), [
                [up, 'differs', 'Tax A', '10.00', '10.01'],
                [down, 'differs', 'Tax A', '10.00', '9.99'],
              ]);
              await shift(up, -1);
              await shift(down, 1);

              await w.planted(
                `DELETE FROM platform.document_tax_component_totals k USING platform.document_tax_assessments a
                  WHERE a.assessment_id = k.assessment_id AND a.record_id = $1 AND k.component_id = '${TAX_B}'`,
                [bare],
              );
              await voided('fee_note', undone);
              for (const [record, reason] of [
                [lost, 'openItem.issue'],
                [undone, 'openItem.void'],
              ])
                for (const table of ['ledger_lines', 'ledger_entries'])
                  assert.ok(
                    await w.planted(
                      table === 'ledger_lines'
                        ? 'DELETE FROM platform.ledger_lines l USING platform.ledger_entries x WHERE x.entry_id = l.entry_id AND x.record_id = $1 AND x.reason_code = $2'
                        : 'DELETE FROM platform.ledger_entries WHERE record_id = $1 AND reason_code = $2',
                      [record, reason],
                    ),
                  );
              const report = await read(one.id, { from: '2026-01-01' });
              assert.equal(report.ties, false);
              assert.deepEqual(
                named(report),
                [
                  [lost, 'noEntry', 'Tax A', '10.00', '0.00'],
                  [lost, 'noEntry', 'Tax B', '4.00', '0.00'],
                  [bare, 'noStoredTax', 'Tax B', '0.00', '4.00'],
                  [undone, 'noVoidEntry', 'Tax A', '-10.00', '0.00'],
                  [undone, 'noVoidEntry', 'Tax B', '-4.00', '0.00'],
                ],
                'what does not tie is not named',
              );
              assert.deepEqual(
                report.accounts.map((r) => [r.code, r.difference]),
                [
                  ['2100', '0.00'],
                  ['2110', '4.00'],
                ],
              );
            },
          );

          await t.test(
            'a bill issued before the books started is counted and named as not in them',
            async () => {
              const one = await company('Early');
              const start = (day: string | null) =>
                pool.query(
                  'UPDATE platform.ledger_companies SET books_start = $2 WHERE company_id = $1',
                  [one.id, day],
                );
              await start(null);
              const early = await issue('fee_note', '2026-01-15', THREE, {
                company: one.id,
                total: '113.99',
              });
              await start('2026-02-01');
              const report = await read(one.id);
              assert.deepEqual(report.taxes, []);
              assert.equal(report.ties, false);
              assert.deepEqual(
                report.broken.map((r) => [r.document?.record, r.why]),
                [
                  [early, 'noEntry'],
                  [early, 'noEntry'],
                ],
              );
              assert.deepEqual(report.unposted!.counts, [
                { currency: 'CAD', reason: 'booksNotStarted', count: 1 },
              ]);
              assert.equal(report.unposted!.rows[0]!.document?.record, early);
              assert.equal(
                (await read(one.id, { ...QUARTER, from: '2026-02-01' })).ties,
                true,
              );
            },
          );

          await t.test(
            'days that cannot be, and books not started',
            async () => {
              const kind = async (request: Partial<TaxReportRequest>) =>
                (await ask({ company: first.id, ...request })).kind;
              assert.equal(
                await kind({ from: '2026-04-01', through: '2026-03-31' }),
                'wrongDays',
              );
              assert.equal(await kind({ from: '2026-02-30' }), 'badDate');
              assert.equal(await kind({ from: '2999-01-01' }), 'wrongDays');
              assert.equal(
                await kind({ company: randomUUID() }),
                'unavailable',
              );
              const none = await company('No books');
              await pool.query(
                'UPDATE platform.ledger_companies SET books_start = NULL WHERE company_id = $1',
                [none.id],
              );
              assert.equal(await kind({ company: none.id }), 'booksNotStarted');
            },
          );

          await t.test(
            'who reads the ledger reports of a company reads its report, nobody else, and no name they may not open',
            async () => {
              const other = await company('Other');
              await issue('fee_note', '2026-01-15', THREE, {
                company: other.id,
              });
              const offered = () =>
                as('buyer', (view) => app.runtime.taxReport.offered(view));
              const { holds, everything } = await w.secondPerson();
              await holds(first.id, everything);
              const collected = {
                ...QUARTER,
                behind: {
                  figure: 'collected',
                  currency: 'CAD',
                  tax: TAX_A,
                  account: null,
                },
              } as const;
              /** The database asked by itself, without the reader over it. */
              const asked = (id: string) =>
                as('buyer', async (view) => {
                  const client = await pool.connect();
                  try {
                    await client.query('BEGIN READ ONLY');
                    await client.query(
                      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                      [...scope, view.principalId],
                    );
                    return (
                      await client.query<{
                        answer: {
                          behind: {
                            rows: { amount: string; record: string }[];
                          };
                        } | null;
                      }>(
                        'SELECT platform.tax_report_page($1,$2,$3,$4,$5,$6,$7,0,50) AS answer',
                        [
                          id,
                          view.release.releaseId,
                          view.pointer.fence,
                          view.entryPolicyVersion,
                          QUARTER.from,
                          QUARTER.through,
                          JSON.stringify(collected.behind),
                        ],
                      )
                    ).rows[0]!.answer;
                  } finally {
                    await client.query('ROLLBACK');
                    client.release();
                  }
                });
              const kind = async (id: string) =>
                (await ask({ company: id, ...QUARTER }, 'buyer')).kind;
              assert.equal(
                await kind(first.id),
                'unavailable',
                'a person without the ledger reports read the tax report',
              );
              assert.equal(
                await asked(first.id),
                null,
                'the database gave the report to a person without the right',
              );
              assert.equal(await offered(), false);
              await holds(other.id, [READS_LEDGER]);
              assert.equal(await offered(), true);
              assert.equal(
                await kind(first.id),
                'unavailable',
                'the right in one company opened the report of another',
              );
              const seen = await read(other.id, collected, 'buyer');
              assert.deepEqual(
                seen.behind!.rows.map((r) => [r.amount, r.source, r.document]),
                [['10.00', true, null]],
                'a document the reader may not open was named',
              );
              assert.deepEqual(
                (await asked(other.id))!.behind.rows.map((r) => [
                  r.amount,
                  r.record,
                ]),
                [['1000', null]],
                'the database named a document the reader may not open',
              );
              await holds(first.id, [READS_LEDGER]);
              const named = await read(first.id, collected, 'buyer');
              assert.equal(
                named.behind!.rows[0]!.document?.number,
                'FN-000001',
              );
            },
          );

          await t.test(
            '3000 bills are added up in time; past the limit no figure is shown',
            async () => {
              const one = await company('Many');
              const many = (from: number, to: number) =>
                [
                  `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
                   SELECT $1,$2,md5('a'||n||$3)::uuid,$3::uuid,'northstar.app:entity.custom_fee_note',md5('r'||n||$3)::uuid,md5('i'||n||$3)::uuid,'output','charge','CAD','2026-02-01','documentDate',2,100,14,114 FROM generate_series(${String(from)},${String(to)}) n`,
                  `INSERT INTO platform.document_tax_lines(tenant_id,environment_id,assessment_id,line_id,code_id,code_version,base)
                   SELECT $1,$2,md5('a'||n||$3)::uuid,gen_random_uuid(),gen_random_uuid(),1,100 FROM generate_series(${String(from)},${String(to)}) n`,
                  `INSERT INTO platform.document_tax_component_totals(tenant_id,environment_id,assessment_id,component_id,jurisdiction_id,taxable_base,exempt_base,unrounded,tax,recoverable)
                   SELECT $1,$2,md5('a'||n||$3)::uuid,k,'place-1',100,0,v,v,0 FROM generate_series(${String(from)},${String(to)}) n CROSS JOIN (VALUES ('${TAX_A}',10),('${TAX_B}',4)) x(k,v)`,
                  `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,recorded_at,entry_kind,source_type_id,record_id,source_header_revision,source_line_set_version,rule_id,rule_version,reason_code,entry_number,inputs_digest)
                   SELECT $1,$2,md5('e'||n||$3)::uuid,$3::uuid,'CAD','2026-02-01',now(),'posting','northstar.app:entity.custom_fee_note',md5('r'||n||$3)::uuid,1,0,'t8:rule',1,'openItem.issue',n,repeat('a',64) FROM generate_series(${String(from)},${String(to)}) n`,
                  `INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,qualifier,side,currency_code,amount)
                   SELECT $1,$2,md5('e'||n||$3)::uuid,m,$3::uuid,a.account_id,'northstar.ledger:role.tax_payable',k,'C','CAD',v FROM generate_series(${String(from)},${String(to)}) n
                     CROSS JOIN (VALUES (1,'2100','${TAX_A}',1000),(2,'2110','${TAX_B}',400)) x(m,code,k,v)
                     JOIN platform.ledger_accounts a ON (a.company_id,a.account_code)=($3::uuid,x.code)`,
                ].map((sql) => w.planted(sql, [...scope, one.id]));
              await Promise.all(many(1, 3000));
              await pool.query('ANALYZE');
              const began = performance.now();
              const report = await read(one.id);
              const took = performance.now() - began;
              assert.deepEqual(
                taxes(report).map((r) => r[4]),
                ['30000.00', '12000.00'],
              );
              assert.equal(report.ties, true);
              const paged = await read(one.id, {
                ...QUARTER,
                page: 60,
                behind: {
                  figure: 'collected',
                  currency: 'CAD',
                  tax: TAX_A,
                  account: null,
                },
              });
              assert.deepEqual(
                [
                  paged.behind!.count,
                  paged.behind!.pages,
                  paged.behind!.sum,
                  paged.behind!.rows.length,
                ],
                [3000, 60, '30000.00', 50],
              );
              t.diagnostic(`3000 bills read in ${took.toFixed(0)} ms`);
              const whole = await ask({
                company: one.id,
                ...QUARTER,
                whole: true,
                behind: {
                  figure: 'collected',
                  currency: 'CAD',
                  tax: TAX_A,
                  account: null,
                },
              });
              assert.equal(whole.kind, 'tooManyRows');
              await Promise.all(many(3001, 5100));
              assert.equal(
                (await ask({ company: one.id, ...QUARTER })).kind,
                'narrow',
                'a part of the bills was shown as the whole',
              );
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-621 (estimate 60 s)
/**
 * REPORT-TWO-1 on PostgreSQL: sold less cost, from the posted books, by a kind
 * the company made up and named itself ("Blend", a list that all its companies
 * share) and by another of one company alone ("Shop"). By hand, in CAD:
 *
 *   Blend     sold    cost    left
 *   Peat    500.00  300.00  200.00   40.0 %
 *   Oak     200.00  250.00  -50.00  -25.0 %
 *   none     50.00  182.04 -132.04        (goods 120.00, rent 40.00, bank fee
 *                                          12.00, rounding 0.04, count 10.00)
 *   in all  750.00  732.04   17.96    2.4 %
 *
 * and 17.96 is the result of the ledger's own income statement.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BOOKS_COLUMNS as C,
  BOOKS_LINES_SOURCE,
  BOOKS_WHEN_PAID_SOURCE,
  markColumns,
} from '../../packages/canonical-model/src/books-sources.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { NOTE_LINES } from '../helpers/open-item-fixture.js';
import {
  SHOP,
  LINE_SHOP,
  NS,
  withResultMarks,
} from '../helpers/result-marks-world.js';
import { PERIOD, reportOf } from '../helpers/result-report-world.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { askedBy, readReportPage } from '../helpers/source-report-pages.js';

type Json = Record<string, unknown>;
const BLEND = `${NS}entity.custom_blend`;
const LINE_BLEND = `${NS}relation.custom_fee_note_lines_blend`;
const LIST = `${NS}surface.bookkeeping_draft_list`;
const SOLD = 'Income, Other income';
const COST = 'Cost of sales, Operating expenses, Other costs';
const applied = (authored: Json, patches: readonly Json[]) => {
  const done = applyCustomizationPatches(
    authored as never,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(done.status === 'applied', JSON.stringify(done));
  return done.authored as unknown as Json;
};
/** Sold and cost side by side, by the record of a kind. */
const margin = (authored: Json, label: string, dimension: string) =>
  sourceReportPatch(
    authored as never,
    LIST,
    { reads: BOOKS_LINES_SOURCE, beside: BOOKS_LINES_SOURCE },
    {
      label,
      'keep0.column': C.group,
      'keep0.answers': SOLD,
      'by0.column': markColumns(dimension).record,
      'by0.none': `Without a ${dimension}`,
      'figure0.column': C.net,
      'figure0.label': 'Sold',
      'figure0.turned': 'on',
      ours: 'Income',
      theirs: 'Cost',
      'besideKeep0.column': C.group,
      'besideKeep0.answers': COST,
      'on0.column': markColumns(dimension).record,
      'pair0.column': C.net,
      'pair0.label': 'Cost',
      'pair0.difference': 'Left',
      'pair0.ofOurs': 'Margin',
      nothingOurs: 'on',
      nothingTheirs: 'on',
    },
  );
/** Costs in the books beside what was paid, goods counted one way (BATCH-291). */
const paidBeside = (authored: Json, goods: 'paid' | 'sold') =>
  sourceReportPatch(
    authored as never,
    LIST,
    { reads: BOOKS_LINES_SOURCE, beside: BOOKS_WHEN_PAID_SOURCE },
    {
      label: `Booked and paid, goods when ${goods}`,
      chosen0: goods,
      'keep0.column': C.group,
      'keep0.answers': COST,
      'by0.column': C.currency,
      'figure0.column': C.net,
      'figure0.label': 'Booked',
      ours: 'Books',
      theirs: 'Money',
      'besideKeep0.column': C.counts,
      'besideKeep0.answers': 'Yes',
      'on0.column': C.currency,
      'pair0.column': C.paidAmount,
      'pair0.label': 'Paid',
      nothingOurs: 'on',
      nothingTheirs: 'on',
    },
  );
const reports: Record<'blend' | 'shop' | 'paid' | 'sold', Json> = {} as never;
function added(authored: Json): Json {
  const typed = applied(authored, [
    {
      kind: 'addRecordType',
      label: 'Blend',
      companyOwnership: 'tenantShared',
      fields: [{ type: 'text', label: 'Name' }],
    },
    { kind: 'addLink', entity: NOTE_LINES, label: 'Blend', target: BLEND },
    {
      kind: 'declareResultMark',
      entity: BLEND,
      name: 'Blend',
      sources: [LINE_BLEND],
    },
  ]);
  reports.blend = margin(typed, 'Margin by blend', 'blend');
  reports.shop = margin(typed, 'Margin by shop', 'shop');
  reports.paid = paidBeside(typed, 'paid');
  reports.sold = paidBeside(typed, 'sold');
  return applied(typed, [
    reports.blend,
    reports.shop,
    reports.paid,
    reports.sold,
  ]);
}

test(
  'sold less cost by a kind of the company’s own is the result of the period',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'report-two-books',
      'lines',
      async (w) => {
        const r = await reportOf(w);
        const read = (
          report: Json,
          of: string,
          asked: Record<string, string> | URLSearchParams = {
            from: PERIOD.from,
            through: PERIOD.asOf,
          },
        ) =>
          w.app.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              readReportPage(
                w.app.queryGateway as never,
                view as never,
                report,
                of,
                asked,
              ),
          );
        const company = async () => {
          const owner = await w.company();
          const id: Record<string, string> = {};
          for (const [code, kind] of [
            ['1000', 'cash'],
            ['1300', 'inventory_asset'],
            ['5000', 'cost_of_sales'],
            ['5200', 'stock_differences'],
            ['6000', 'expense'],
            ['6500', 'bank_fees'],
            ['6600', 'rounding_difference'],
          ] as const)
            id[code] = await r.accountOf(owner, code, kind);
          return { owner, id };
        };
        const blend = async (name: string) => {
          const recordId = crypto.randomUUID();
          const made = await w.world.invoke('custom_blend_create', {
            recordId,
            values: { [`${NS}field.custom_blend_name`]: name },
            relations: {},
          } as never);
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return recordId;
        };
        const invoice = async (
          owner: string,
          lines: readonly (readonly [string, Record<string, string>])[],
        ) => {
          const paper = await w.document(
            'fee_note',
            owner,
            '2025-01-10',
            lines.map(([amount, links]) => ({ amount, links })),
            undefined,
            undefined,
            {},
          );
          await paper.issue(
            String(lines.reduce((sum, [amount]) => sum + Number(amount), 0)),
          );
        };
        /** A cost entry as its writer takes one, marked with these records. */
        const cost = async (
          of: string,
          account: string,
          cash: string,
          amount: number,
          marks: Readonly<Record<string, string>> = {},
        ) => {
          const [released] = await w.trusted<{ id: string }>([
            [
              'SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
              w.scope,
            ],
          ]);
          const dimensions = Object.entries(marks)
            .sort(([x], [y]) => (x < y ? -1 : 1))
            .map(([dimensionId, recordId]) => ({
              dimensionId,
              entityId: dimensionId === 'blend' ? BLEND : SHOP,
              recordId,
            }));
          await w.trusted([
            [
              "SELECT set_config('north_star.principal_id',$1,true)",
              [w.principal],
            ],
            [
              "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)",
              [
                released!.id,
                of,
                JSON.stringify({ civil: '2025-03-01' }),
                JSON.stringify([
                  {
                    accountId: account,
                    side: 'D',
                    amount,
                    ...(dimensions.length && { dimensions }),
                  },
                  { accountId: cash, side: 'C', amount },
                ]),
                JSON.stringify({
                  operationReceiptId: crypto.randomUUID(),
                  entryOrdinal: 1,
                }),
              ],
            ],
          ]);
        };

        const { owner, id } = await company();
        const [peat, oak] = [await blend('Peat'), await blend('Oak')];
        const north = await w.shop(owner, 'North');
        await invoice(owner, [
          ['500', { [LINE_BLEND]: peat, [LINE_SHOP]: north }],
          ['200', { [LINE_BLEND]: oak }],
          ['50', {}],
        ]);
        const spend = (amount: number, marks?: Record<string, string>) =>
          cost(owner, id['6000']!, id['1000']!, amount, marks);
        await spend(300_00, { blend: peat, shop: north });
        await spend(250_00, { blend: oak });
        await spend(40_00);
        await r.book(owner, 'bank.fee', id['6500']!, id['1000']!, 1_200);
        await r.book(owner, 'stock.issue', id['5000']!, id['1300']!, 12_000);
        // Only a count may book a stock difference; here it is a storage step,
        // for what the report has to show is where such a line stands.
        await w.pool.query(
          'DELETE FROM platform.ledger_origin_accounts WHERE account_id=$1',
          [id['5200']],
        );
        await r.book(owner, 'stock.issue', id['5200']!, id['1300']!, 1_000);
        await r.book(owner, 'bank.fee', id['6600']!, id['1000']!, 4);

        await t.test('by hand, and equal to the income statement', async () => {
          const page = await read(reports.blend, owner);
          assert.deepEqual(page.rows, [
            ['Oak', '200.00 CAD', '250.00 CAD', '-50.00 CAD', '-25.0%'],
            ['Peat', '500.00 CAD', '300.00 CAD', '200.00 CAD', '40.0%'],
            [
              'Without a blend',
              '50.00 CAD',
              '182.04 CAD',
              '-132.04 CAD',
              '-264.1%',
            ],
            ['Total', '750.00 CAD', '732.04 CAD', '17.96 CAD', '2.4%'],
          ]);
          const statement = (await r.report(owner, PERIOD))!;
          assert.equal(
            statement.tables[1]!.rows.at(-1)!.cells[2],
            '17.96',
            'the total is not the result of the income statement',
          );
          assert.match(
            page.text,
            /Without a blend: Sold 50\.00 CAD, 6\.7 % of it; Cost 182\.04 CAD, 24\.9 % of it\./u,
          );
        });

        await t.test(
          'how goods count is asked once and reaches the second side',
          async () => {
            // Paid: 300, 250, 40, a fee of 12 and 0.04. Goods of 130 went out,
            // and nobody was paid for them in this time.
            const paid = await read(reports.paid, owner);
            assert.deepEqual(
              paid.rows.at(-1),
              ['Total', '732.04 CAD', '-602.04 CAD', '1,334.08 CAD'],
              paid.text.slice(0, 900),
            );
            const sold = await read(reports.sold, owner);
            assert.deepEqual(sold.rows.at(-1), [
              'Total',
              '732.04 CAD',
              '-732.04 CAD',
              '1,464.08 CAD',
            ]);
          },
        );

        await t.test('the same by a list of one company alone', async () => {
          const { rows } = await read(reports.shop, owner);
          assert.deepEqual(rows, [
            ['North', '500.00 CAD', '300.00 CAD', '200.00 CAD', '40.0%'],
            [
              'Without a shop',
              '250.00 CAD',
              '432.04 CAD',
              '-182.04 CAD',
              '-72.8%',
            ],
            ['Total', '750.00 CAD', '732.04 CAD', '17.96 CAD', '2.4%'],
          ]);
        });

        await t.test('a figure opens the posted lines behind it', async () => {
          const page = await read(reports.blend, owner);
          const row =
            /<tr data-report-line="group">(?:(?!<\/tr>)[\s\S])*Peat[\s\S]*?<\/tr>/u.exec(
              page.html,
            )![0];
          const [, spent] = [
            ...row.matchAll(/data-report-figure href="([^"]*)"/gu),
          ];
          const opened = await read(reports.blend, owner, askedBy(spent![1]!));
          assert.equal(opened.rows.length, 2, opened.text.slice(0, 500));
          assert.equal(opened.rows[1]!.at(-1), '300.00 CAD');
        });

        await t.test('another company has none of it', async () => {
          const other = await company();
          await cost(other.owner, other.id['6000']!, other.id['1000']!, 7_00, {
            blend: peat,
          });
          const { rows } = await read(reports.blend, other.owner);
          assert.deepEqual(rows, [
            ['Peat', '0.00 CAD', '7.00 CAD', '-7.00 CAD', rows[0]![4]],
            ['Total', rows[1]![1], '7.00 CAD', rows[1]![3], rows[1]![4]],
          ]);
          assert.match(rows[0]![4]!, /Of nothing there is no percent/u);
          assert.equal(
            (await read(reports.blend, owner)).rows[1]![2],
            '300.00 CAD',
          );
        });

        await t.test(
          'a mark is told only with the right to its list',
          async () => {
            await w.withoutShopRead(async () => {
              await w.pool.query(
                'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1',
              );
              const page = await read(reports.shop, owner);
              assert.deepEqual(page.rows, [], 'the shop of a line was told');
              assert.doesNotMatch(page.text, /North|300\.00/u);
              // By the other kind the same person reads on.
              assert.equal((await read(reports.blend, owner)).rows.length, 4);
            });
          },
        );

        /** What the database answers this person, before any page looks. */
        const marks = async () => {
          const rows = await w.trusted<{ shop: string | null }>([
            [
              "SELECT set_config('north_star.principal_id',$1,true)",
              [w.principal],
            ],
            [
              `SELECT DISTINCT l.marks->>'shop' AS shop FROM platform.active_release_pointers p
                 CROSS JOIN LATERAL north_star_internal.ledger_source_lines($3,p.release_id,p.fence,'northstar.current-policy/'||coalesce(
                   (SELECT policy_version::text FROM platform.current_policy_epochs e WHERE (e.tenant_id,e.environment_id)=($1,$2)),'0'),
                   '2025-01-01','2025-12-31') l
                WHERE (p.tenant_id,p.environment_id)=($1,$2) AND l.marks ? 'shop'`,
              [...w.scope, owner],
            ],
          ]);
          return rows.map(({ shop }) => shop);
        };
        await t.test(
          'the function says a mark only as hidden, and one login runs it',
          async () => {
            assert.deepEqual(await marks(), [north]);
            await w.withoutShopRead(async () => {
              assert.deepEqual(
                await marks(),
                ['hidden'],
                'a shop was told without the right to read shops',
              );
            });
            const { rows } = await w.pool.query<{ who: string }>(
              `SELECT CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END AS who
               FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
              WHERE p.oid='north_star_internal.ledger_source_lines(uuid,uuid,bigint,text,date,date)'::regprocedure
                AND a.grantee<>p.proowner AND a.privilege_type='EXECUTE'`,
            );
            assert.deepEqual(
              rows.map(({ who }) => who),
              ['north_star_module_runtime'],
            );
          },
        );
      },
      false,
      undefined,
      added as never,
    );
  },
);

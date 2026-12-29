// postgres-suite: postgres-593 (estimate 60 s)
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
  markColumns,
} from '../../packages/canonical-model/src/books-sources.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { NOTE_LINES } from '../helpers/open-item-fixture.js';
import {
  JOURNAL,
  JOURNAL_LINE_SHOP,
  LINE_SHOP,
  NS,
  withResultMarks,
} from '../helpers/result-marks-world.js';
import { PERIOD, reportOf } from '../helpers/result-report-world.js';
import {
  booksReportUrl,
  reportRows,
  sourceReportPatch,
} from '../helpers/source-report-designs.js';
import { withoutTags } from '../helpers/visible-text.js';

type Json = Record<string, unknown>;
const BLEND = `${NS}entity.custom_blend`;
const LINE_BLEND = `${NS}relation.custom_fee_note_lines_blend`;
const JOURNAL_LINE_BLEND = `${NS}relation.custom_bookkeeping_draft_line_blend`;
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
const reports: Record<'blend' | 'shop', Json> = {} as never;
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
      sources: [LINE_BLEND, JOURNAL],
    },
  ]);
  reports.blend = margin(typed, 'Margin by blend', 'blend');
  reports.shop = margin(typed, 'Margin by shop', 'shop');
  return applied(typed, [reports.blend, reports.shop]);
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
        const visit = async (url: string, actor = 'manager') => {
          const response = await fetch(url, {
            headers: { cookie: `northstar-demo-actor=${actor}` },
          });
          const html = await response.text();
          const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
          return {
            html: main,
            rows: reportRows(main),
            text: withoutTags(main),
          };
        };
        const read = (report: Json, company: string) =>
          visit(
            booksReportUrl(w.app.baseUrl, report as never, company, {
              from: PERIOD.from,
              through: PERIOD.asOf,
            }),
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
        const cost = async (
          owner: string,
          amount: string,
          links: Record<string, string> = {},
        ) =>
          (
            await w.journal(owner, [
              ['6000', 'debit', amount, links],
              ['1000', 'credit', amount],
            ])
          ).post();

        const { owner, id } = await company();
        const [peat, oak] = [await blend('Peat'), await blend('Oak')];
        const north = await w.shop(owner, 'North');
        await invoice(owner, [
          ['500', { [LINE_BLEND]: peat, [LINE_SHOP]: north }],
          ['200', { [LINE_BLEND]: oak }],
          ['50', {}],
        ]);
        await cost(owner, '300', {
          [JOURNAL_LINE_BLEND]: peat,
          [JOURNAL_LINE_SHOP]: north,
        });
        await cost(owner, '250', { [JOURNAL_LINE_BLEND]: oak });
        await cost(owner, '40');
        await r.book(owner, 'bank.fee', id['6500']!, id['1000']!, 1_200);
        await r.book(owner, 'stock.issue', id['5000']!, id['1300']!, 12_000);
        await r.book(owner, 'stock.count', id['5200']!, id['1300']!, 1_000);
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
          const opened = await visit(
            new URL(
              spent![1]!.replaceAll('&amp;', '&'),
              w.app.baseUrl,
            ).toString(),
          );
          assert.equal(opened.rows.length, 2, opened.text.slice(0, 500));
          assert.equal(opened.rows[1]!.at(-1), '300.00 CAD');
        });

        await t.test('another company has none of it', async () => {
          const other = await company();
          await cost(other.owner, '7', { [JOURNAL_LINE_BLEND]: peat });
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

        await t.test(
          'the function says a mark only as hidden, and one login runs it',
          async () => {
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

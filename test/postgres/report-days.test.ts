// postgres-suite: postgres-410 (estimate 100 s)
/**
 * NEW-YEAR-1 on PostgreSQL: on 2 January somebody opens a report and asks for
 * the end of the year that is over, by its last day alone. Every report of the
 * company answers alike: the ones of the books, the ones made over the books on
 * the form, and one over a record type the code never names. The first day moves
 * to the start of that day's own book year, here one from January and one from
 * July, and the page says so. A day that cannot be is refused in its box, with
 * all that was typed; an ordinary day changes nothing.
 */
import { readFileTables } from '../../packages/runtime/src/file-table.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BOOKS_COLUMNS as C } from '../../packages/canonical-model/src/books-sources.js';
import { measureChoices } from '../../apps/web/src/customize-report.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import {
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import { COMPANY } from '../agent/agent-world.js';
import { companyDays } from '../helpers/company-days.js';
import {
  baseAuthored,
  booksAuthored,
  NS,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { formWith } from '../helpers/page-form.js';
import {
  booksReportUrl,
  cashFlowReport,
  sourceReportPatch,
} from '../helpers/source-report-designs.js';
import { pageText } from '../helpers/visible-text.js';

const JOURNALS = `${NS}:surface.bookkeeping_draft_list`;
const FERRY = 'custom_ferry_trip';
const f = (name: string) => `${NS}:field.${FERRY}_${name}`;
/** A record type of this company; no code knows it. */
const TRIPS: Json = {
  kind: 'addRecordType',
  label: 'Ferry trip',
  companyOwnership: 'entityOwned',
  fields: [
    { type: 'text', label: 'Name' },
    { type: 'text', label: 'Harbour' },
    { type: 'date', label: 'Sailed on' },
  ],
};
const BY_HARBOUR = (() => {
  const target = reportTargets(catalogDefinition(booksAuthored([TRIPS]))).find(
    (one) => one.source.entityId === `${NS}:entity.${FERRY}`,
  );
  assert.ok(target, 'no report is offered on the trips');
  const count = measureChoices(target)[0];
  assert.ok(count);
  return draftReport(target, 'Trips by harbour', {
    dimensions: [{ kind: 'direct', fieldId: f('harbour') }],
    filters: [{ kind: 'dateRange', fieldId: f('sailed_on') }],
    measures: [count.value],
    outputs: [{ kind: 'table' }, { kind: 'csv' }],
  } as never) as unknown as Json;
})();
const BY_ACCOUNT = sourceReportPatch(
  baseAuthored(),
  JOURNALS,
  { reads: 'northstar.ledger:source.posted_lines' },
  {
    label: 'What each account moved',
    'by0.column': C.account,
    'figure0.column': C.net,
    'figure0.label': 'Moved',
  },
);
const CASH = cashFlowReport();

const TODAY = '2027-01-02';
const YEAR_END = '2026-12-31';
const MOVED = (box: string, asked: string, through: string, from: string) =>
  `“${box}” was ${asked}, which is after ${through}. It was moved to ${from}, the first day of that book year.`;

void test(
  'NEW-YEAR-1: the end of the year that is over, asked in January',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'report-days',
      [TRIPS, BY_HARBOUR, BY_ACCOUNT, CASH],
      async (w) => {
        // It is 2 January 2027, for the books and for every other list.
        await (
          await companyDays(w.pool)
        )(COMPANY, TODAY);
        await w.pool.query(
          `CREATE OR REPLACE FUNCTION north_star_internal.ledger_business_day(company uuid, instant timestamptz)
           RETURNS date LANGUAGE sql STABLE AS $$ SELECT date '${TODAY}' $$`,
        );
        await w.asOwner(
          `UPDATE platform.ledger_companies SET books_start='2025-01-01' WHERE company_id=$1`,
          [COMPANY],
        );
        for (const [day, amount] of [
          ['2025-09-10', 5_00],
          ['2026-03-10', 70_00],
          ['2026-12-20', 900_00],
        ] as const)
          await w.asOwner(
            `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
            [
              w.releaseId,
              COMPANY,
              JSON.stringify({ civil: day }),
              JSON.stringify(
                (
                  [
                    ['1010', 'D'],
                    ['4000', 'C'],
                  ] as const
                ).map(([code, side]) => ({
                  accountId: w.accounts.get(`${COMPANY} ${code}`),
                  side,
                  amount,
                })),
              ),
              { operationReceiptId: randomUUID(), entryOrdinal: 1 },
            ],
          );
        for (const [name, harbour, day] of [
          ['Out', 'North', '2026-03-10'],
          ['Back', 'North', '2026-12-31'],
          ['New', 'South', '2027-01-01'],
        ] as const) {
          const made = await w.world.invoke(`${FERRY}_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [f('name')]: name,
              [f('harbour')]: harbour,
              [f('sailed_on')]: day,
            },
            relations: {},
          } as never);
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        }

        /** The company's page, and one of its reports opened from its link. */
        const opened = async (title: string) => {
          const page = await w.visit(
            w.recordUrl('legal_entity', COMPANY, { inquiry: '' }),
          );
          const href = [
            ...page.html.matchAll(
              /<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gu,
            ),
          ].find(([, , words]) => words === title)?.[1];
          assert.ok(href, title);
          return new URL(
            href.replaceAll('&amp;', '&'),
            w.app.baseUrl,
          ).toString();
        };
        const sourceUrl = (report: Json) =>
          booksReportUrl(w.app.baseUrl, report, COMPANY);
        /** The form of a report, with these boxes typed over, sent. */
        const ask = async (
          from: Awaited<ReturnType<typeof w.visit>>,
          button: string,
          typed: Readonly<Record<string, string>>,
        ) => {
          const form = formWith(from.html, button);
          for (const name of Object.keys(typed))
            assert.ok(name in form, `the page has no ${name}`);
          return w.visit(
            `${w.app.baseUrl}/?${new URLSearchParams({ ...form, ...typed }).toString()}`,
          );
        };
        const boxes = (
          page: { html: string },
          button: string,
          names: readonly string[],
        ) => {
          const form = formWith(page.html, button);
          return names.map((name) => form[name]);
        };
        const BOOKS = {
          button: 'Run report',
          names: ['inquiry.from', 'inquiry.asOf'],
        } as const;
        const SOURCE = {
          button: '<button>Show</button>',
          names: ['from', 'through'],
        } as const;
        const REPORTS = [
          ['General ledger detail', 'From', BOOKS, /900\.00/u, '2026-07-01'],
          ['Income statement', 'From', BOOKS, /970\.00/u, '2026-07-01'],
          [
            'Balance sheet',
            'Compare with the day before',
            BOOKS,
            /975\.00/u,
            '2026-07-01',
          ],
          [BY_ACCOUNT, 'From', SOURCE, /970\.00/u, '2027-01-01'],
          [CASH, 'From', SOURCE, /970\.00/u, '2027-01-01'],
        ] as const;
        const nameOf = (report: string | Json) =>
          typeof report === 'string' ? report : String(report.label);
        const open = async (report: string | Json) =>
          w.visit(
            typeof report === 'string'
              ? await opened(report)
              : sourceUrl(report),
          );

        for (const [report, box, { button, names }, figure] of REPORTS)
          await t.test(
            `${nameOf(report)}: 31 December, by its last day alone`,
            async () => {
              const first = await open(report);
              const [from, through] = boxes(first, button, names);
              assert.equal(through, TODAY);
              const page = await ask(first, button, {
                // What a report opens with is its own; here it is 1 January.
                ...(from !== '2027-01-01' && { [names[0]]: '2027-01-01' }),
                [names[1]]: YEAR_END,
              });
              assert.equal(page.status, 200, page.text.slice(0, 800));
              assert.deepEqual(boxes(page, button, names), [
                '2026-01-01',
                YEAR_END,
              ]);
              assert.ok(
                page.text.includes(
                  MOVED(box, '2027-01-01', YEAR_END, '2026-01-01'),
                ),
                page.text.slice(-1500),
              );
              assert.match(page.text, figure);
              assert.doesNotMatch(
                page.text,
                /Report unavailable|View not available/u,
              );
              // Both days typed: the same figures, and nothing is said.
              const both = await ask(page, button, {});
              assert.doesNotMatch(both.text, /It was moved to/u);
              assert.match(both.text, figure);
              // An ordinary day stays what it was.
              const ordinary = await ask(first, button, {
                [names[0]]: '2026-12-01',
                [names[1]]: '2026-12-21',
              });
              assert.deepEqual(boxes(ordinary, button, names), [
                '2026-12-01',
                '2026-12-21',
              ]);
              assert.doesNotMatch(ordinary.text, /It was moved to/u);
              assert.match(ordinary.text, /900\.00/u);
            },
          );

        await t.test(
          'a day that cannot be is refused in its box, and what was typed stays',
          async () => {
            for (const [report, , { button, names }] of REPORTS) {
              const first = await open(report);
              const page = await ask(first, button, {
                [names[0]]: '2026-02-30',
                [names[1]]: YEAR_END,
              });
              assert.deepEqual(
                boxes(page, button, names),
                ['2026-02-30', YEAR_END],
                nameOf(report),
              );
              const refused = new RegExp(
                `name="${names[0].replace('.', '\\.')}" value="2026-02-30" aria-invalid="true"[^>]*></label><small[^>]*>Give a day that exists`,
                'u',
              );
              assert.match(page.html, refused, nameOf(report));
              assert.doesNotMatch(
                page.text,
                /Report unavailable|View not available/u,
              );
            }
            // Nothing stands before the year 1 for what starts from a day before.
            const early = await ask(await open(CASH), SOURCE.button, {
              from: '0001-01-01',
              through: '0001-01-01',
            });
            assert.match(early.text, /Give the first and the last day/u);
            const sheet = await open('Balance sheet');
            const never = await ask(sheet, BOOKS.button, {
              'inquiry.asOf': '0001-01-01',
            });
            assert.match(
              never.text,
              /There is no report for this day\. Choose another one\./u,
            );
            assert.deepEqual(boxes(never, BOOKS.button, BOOKS.names), [
              '2027-01-01',
              '0001-01-01',
            ]);
          },
        );

        const trips = `${w.app.baseUrl}/?${new URLSearchParams({
          surface: String(BY_HARBOUR.reportId).replace(
            ':report.custom_',
            ':surface.custom_report_',
          ),
          [`${NS}:parameter.${FERRY}_list_legal_entity_scope`]: COMPANY,
        }).toString()}`;
        const [since, until] = [
          `${f('sailed_on')}.from`,
          `${f('sailed_on')}.until`,
        ];
        const APPLY = 'Apply filters';
        await t.test('a report over a record type of the company', async () => {
          const first = await w.visit(trips);
          assert.equal(first.status, 200, first.text.slice(0, 800));
          assert.match(first.text, /north 2 .*south 1 /u);
          // "Before" is not counted any more: before 1 January is all of 2026.
          const page = await ask(first, APPLY, {
            [since]: '2027-01-01',
            [until]: '2027-01-01',
          });
          assert.equal(page.status, 200, page.text.slice(0, 800));
          assert.deepEqual(boxes(page, APPLY, [since, until]), [
            '2026-01-01',
            '2027-01-01',
          ]);
          assert.ok(
            page.text.includes(
              MOVED('From', '2027-01-01', YEAR_END, '2026-01-01'),
            ),
            page.text.slice(-1200),
          );
          assert.match(page.text, /north 2 /u);
          assert.doesNotMatch(page.text, /south 1 /u);
          const ordinary = await ask(first, APPLY, {
            [since]: '2026-12-01',
            [until]: '2027-01-02',
          });
          assert.match(ordinary.text, /north 1 .*south 1 /u);
          assert.doesNotMatch(ordinary.text, /It was moved to/u);
          const half = await ask(first, APPLY, { [until]: '2027-01-01' });
          assert.equal(half.status, 422);
          assert.match(
            pageText(half.html),
            /Give this day too, or leave both empty\./u,
          );
          assert.deepEqual(boxes(half, APPLY, [since, until]), [
            '',
            '2027-01-01',
          ]);
        });

        await t.test(
          'the file, the next page and what stands behind a figure, after a day was moved',
          async () => {
            for (let n = 0; n < 60; n += 1) {
              const made = await w.world.invoke(`${FERRY}_create`, {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [f('name')]: `Tour ${String(n)}`,
                  [f('harbour')]: `Quay ${String(n).padStart(2, '0')}`,
                  [f('sailed_on')]: '2026-05-05',
                },
                relations: {},
              } as never);
              assert.equal(made.outcome, 'succeeded');
            }
            const page = await ask(await w.visit(trips), APPLY, {
              [since]: '2027-01-01',
              [until]: '2027-01-01',
            });
            const link = (html: string, words: string) => {
              const href = [
                ...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gu),
              ].find(([, , text]) => text === words)?.[1];
              assert.ok(href, `the page has no "${words}"`);
              return new URL(
                href.replaceAll('&amp;', '&'),
                w.app.baseUrl,
              ).toString();
            };
            const second = await w.visit(link(page.html, 'Next page'));
            assert.equal(second.status, 200, second.text.slice(0, 600));
            assert.match(second.text, /quay 59 1 /u);
            assert.doesNotMatch(second.text, /Results changed/u);
            assert.match(second.text, /All groups 62/u);
            const file = await fetch(link(page.html, 'Export CSV'), {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const text = await file.text();
            assert.equal(file.status, 200, text.slice(0, 400));
            assert.match(file.headers.get('content-type') ?? '', /text\/csv/u);
            const lines = text.toLowerCase().split('\r\n');
            assert.equal(
              lines.filter((one) => /quay \d\d/u.test(one)).length,
              60,
            );
            assert.ok(
              lines.some((one) => /north.*\b2\b/u.test(one)),
              text,
            );
            assert.ok(!text.toLowerCase().includes('south'), 'another year');
            // EXCEL-OUT-1: the same report as an Excel file, read back: the
            // figure is a number, the business date a date, and the file has
            // its own receipt.
            const excel = async (html: string) => {
              const answer = await fetch(link(html, 'Export Excel'), {
                headers: { cookie: 'northstar-demo-actor=manager' },
              });
              const bytes = Buffer.from(await answer.arrayBuffer());
              assert.equal(answer.status, 200, bytes.toString().slice(0, 400));
              assert.match(
                answer.headers.get('content-type') ?? '',
                /spreadsheetml/u,
              );
              const [data, about] = readFileTables(bytes, 'xlsx').tables;
              return {
                cells: data!.rows.flatMap((row) => row.cells),
                rows: data!.rows.map((row) =>
                  row.cells.map((cell) =>
                    cell.kind === 'empty'
                      ? ''
                      : cell.kind === 'date'
                        ? cell.iso
                        : cell.kind === 'boolean'
                          ? String(cell.value)
                          : cell.text,
                  ),
                ),
                about: JSON.stringify(about!.rows),
              };
            };
            const receipts = async () =>
              (
                await w.pool.query<{ n: string }>(
                  "SELECT count(*)::text AS n FROM platform.trust_action_invocations WHERE action_id='northstar.runtime:action.issue_report_csv'",
                )
              ).rows[0]!.n;
            const issued = Number(await receipts());
            const grouped = await excel(page.html);
            assert.equal(grouped.rows.length, lines.filter(Boolean).length);
            const groupRow = grouped.rows.find(
              (row) => row[0] === 'Group' && row.includes('north'),
            );
            assert.ok(groupRow, JSON.stringify(grouped.rows.slice(0, 4)));
            assert.ok(
              grouped.cells.some(
                (cell) => cell.kind === 'number' && cell.text === '2',
              ),
            );
            assert.ok(grouped.cells.some((cell) => cell.kind === 'date'));
            assert.match(grouped.about, /Business date/u);
            assert.equal(Number(await receipts()), issued + 1);
            // The figure "2" of North opens its two trips, and says the days.
            const north = />north<\/td><td[^>]*><a\b[^>]*href="([^"]+)"/u.exec(
              second.html + page.html,
            )?.[1];
            assert.ok(north, 'the figure of North opens nothing');
            const behind = await w.visit(
              new URL(north.replaceAll('&amp;', '&'), w.app.baseUrl).toString(),
            );
            assert.match(behind.text, /2 records/u);
            assert.match(behind.text, /It was moved to 2026-01-01/u);

            // The same over an engine's rows, whose file has the days on it.
            const cash = await ask(await open(CASH), SOURCE.button, {
              from: '2027-01-01',
              through: YEAR_END,
            });
            const sheet = await fetch(link(cash.html, 'Export CSV'), {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            assert.equal(sheet.status, 200);
            const rows = await sheet.text();
            assert.match(rows, /"2026-01-01","2026-12-31"/u);
            assert.match(rows, /It was moved to 2026-01-01/u);
            assert.match(rows, /970\.00/u);
            const source = await excel(cash.html);
            assert.equal(
              source.rows.length,
              rows.trimEnd().split('\r\n').length,
            );
            assert.ok(
              source.cells.some(
                (cell) => cell.kind === 'number' && cell.text === '970',
              ),
              JSON.stringify(source.rows),
            );
            assert.ok(
              source.cells.some(
                (cell) => cell.kind === 'date' && cell.iso === '2026-12-31',
              ),
            );
            assert.match(source.about, /It was moved to 2026-01-01/u);
          },
        );

        // From here on the book year of the company begins in July.
        await w.pool.query(
          'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$1)',
          [COMPANY, w.tenantId, w.environmentId],
        );
        await w.pool.query(
          `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary,fiscal_year_start_month)
           VALUES ($1,$2,1,'2020-01-01T00:00Z','UTC','00:00',7)`,
          [w.tenantId, COMPANY],
        );
        await t.test('a book year that begins in July', async () => {
          for (const [report, box, { button, names }, , opens] of REPORTS) {
            const first = await open(report);
            assert.equal(boxes(first, button, names)[1], TODAY, nameOf(report));
            const page = await ask(first, button, {
              [names[0]]: opens,
              [names[1]]: '2026-06-30',
            });
            assert.deepEqual(
              boxes(page, button, names),
              ['2025-07-01', '2026-06-30'],
              nameOf(report),
            );
            assert.ok(
              page.text.includes(MOVED(box, opens, '2026-06-30', '2025-07-01')),
              page.text.slice(-1500),
            );
            assert.match(page.text, /75\.00/u, nameOf(report));
          }
          const page = await ask(await w.visit(trips), APPLY, {
            [since]: '2027-01-01',
            [until]: '2026-07-01',
          });
          assert.deepEqual(boxes(page, APPLY, [since, until]), [
            '2025-07-01',
            '2026-07-01',
          ]);
          // The spring's tours stand in it too.
          assert.match(page.text, /north 1 /u);
        });
      },
    );
  },
);

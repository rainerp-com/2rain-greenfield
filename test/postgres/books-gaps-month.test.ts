// postgres-suite: postgres-803 (estimate 170 s)
/**
 * BOOKS-GAPS-1, point 4 on PostgreSQL: what still stands open before a month is
 * closed, put on the page of the company in Customize from sources anybody can
 * place: a draft bill and a journal nobody posted, two bank lines without a match,
 * 175.00 owed in the books against 150.00 on the papers, and 300.00 of stock in
 * the books against nothing on the shelves. Nobody typed a page for it, and a
 * right that is missing is said.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BANK_LEFT,
  BANK_LEFT_SOURCE,
  OWED_BESIDE,
  OWED_BESIDE_SOURCE,
  STOCK_BESIDE,
  STOCK_BESIDE_SOURCE,
  UNPOSTED,
  UNPOSTED_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps, cellsOf } from '../helpers/books-gaps-world.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const PAGE = `${NS}:surface.legal_entity_detail`;
const entry = (source: string, columns: readonly string[]) => ({
  source,
  show: 'table' as const,
  columns: columns.map((columnId) => ({ columnId })),
});
/** One part of the company page, as the form in Customize sends it. */
function monthEnd(chain: readonly Json[]): Json {
  const authored = booksAuthored(chain) as Json & {
    surfaces: { surfaceId: string }[];
  };
  const known = knownForPages(authored)(
    authored.surfaces.find(({ surfaceId }) => surfaceId === PAGE) as never,
  );
  const compared = (of: typeof OWED_BESIDE | typeof STOCK_BESIDE) => [
    of.what,
    of.own,
    of.books,
    of.difference,
    of.cure,
  ];
  return layoutCommand(
    { ...layoutOf(authored, PAGE, 'detail'), known },
    {
      action: 'addPart',
      part: {
        label: 'Before the harbour closes its month',
        entries: [
          entry(UNPOSTED_SOURCE, [
            UNPOSTED.record,
            UNPOSTED.kind,
            UNPOSTED.day,
          ]),
          entry(BANK_LEFT_SOURCE, [
            BANK_LEFT.account,
            BANK_LEFT.where,
            BANK_LEFT.day,
            BANK_LEFT.amount,
          ]),
          entry(OWED_BESIDE_SOURCE, compared(OWED_BESIDE)),
          entry(STOCK_BESIDE_SOURCE, compared(STOCK_BESIDE)),
        ],
      },
    },
  ) as unknown as Json;
}

test(
  'what stands open before a month is closed, from sources a company places itself',
  { timeout: 600_000 },
  async (t) => {
    const chain: Json[] = [supplierTypes()];
    // Each of the four as a list too, as Customize offers it.
    for (const source of [
      BANK_LEFT_SOURCE,
      UNPOSTED_SOURCE,
      OWED_BESIDE_SOURCE,
      STOCK_BESIDE_SOURCE,
    ])
      chain.push(readyList(source)(booksAuthored(chain)) as Json);
    await withMonthlyBooks(
      'books-gaps-month',
      [...chain, monthEnd(chain)],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const [day, last] = [firstOf(-1), firstOf(0)];
        const supplier = await w.supplier('Rope maker');
        await w.bill(supplier, 'Rope', '150', day);
        // Owed in the books, and no paper says it.
        await w.asOwner(
          "SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL)",
          [
            w.releaseId,
            COMPANY,
            JSON.stringify({ civil: day }),
            JSON.stringify([
              {
                accountId: w.accounts.get(`${COMPANY} 6000`),
                roleId: 'northstar.ledger:role.expense',
                side: 'D',
                amount: 2500,
              },
              {
                accountId: w.accounts.get(`${COMPANY} 2000`),
                roleId: 'northstar.ledger:role.payable',
                side: 'C',
                amount: 2500,
              },
            ]),
            {
              reasonCode: 'openItem.issue',
              sourceTypeId: BILL_TYPE,
              recordId: randomUUID(),
              sourceHeaderRevision: 1,
              sourceLineSetVersion: 1,
              ruleId: 'test.rule',
              ruleVersion: 1,
            },
          ],
        );
        const stock = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            COMPANY,
            stock,
            '1400',
            'northstar.ledger:role.inventory_asset',
            'Stock',
          ],
        );
        w.accounts.set(`${COMPANY} 1400`, stock);
        const arrived = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            COMPANY,
            arrived,
            '2100',
            'northstar.ledger:role.accrued_liability',
            'Arrived, not billed',
          ],
        );
        await f.write(COMPANY, day, [
          ['1400', 'D', 30_000],
          ['3000', 'C', 30_000],
        ]);
        // From now on that account is stock's own, as setting stock up makes it.
        await w.pool.query(
          'INSERT INTO platform.ledger_origin_accounts(tenant_id,environment_id,company_id,account_id) VALUES ($1,$2,$3,$4),($1,$2,$3,$5)',
          [w.tenantId, w.environmentId, COMPANY, stock, arrived],
        );
        await w.pool.query(
          'INSERT INTO platform.stock_accounting_companies(tenant_id,environment_id,company_id,asset_account,clearing_account,release_id) VALUES ($1,$2,$3,$4,$5,$6)',
          [w.tenantId, w.environmentId, COMPANY, stock, arrived, w.releaseId],
        );
        await f.write(COMPANY, day, [
          ['1010', 'D', 100_000],
          ['3000', 'C', 100_000],
        ]);
        const draft = await w.journal(day, 'Harbour dues', [
          ['6000', 'D', '20'],
          ['1000', 'C', '20'],
        ]);
        const paper = randomUUID();
        const own = (local: string) =>
          `${NS}:field.custom_office_bill_${local}`;
        await g.done('custom_office_bill_create', {
          recordId: paper,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Paint',
            [own('currency')]: 'CAD',
            [own('document_date')]: day,
          },
          relations: {
            [`${NS}:relation.custom_office_bill_supplier`]: supplier,
          },
        });
        await g.done('bookkeeping_bank_statement', {
          recordId: COMPANY,
          expectedRevision: 1,
          arguments: {
            bankAccountId: '1010',
            currency: 'CAD',
            periodStart: day,
            periodEnd: new Date(Date.parse(last) - 86_400_000)
              .toISOString()
              .slice(0, 10),
            openingBalance: '0',
            closingBalance: '-7.50',
            statementCsv: `Date,Amount,Description\n${day},-7.50,Monthly fee\n`,
          },
        });
        const page = async (company: string = COMPANY, actor = 'manager') => {
          const { status, html, text } = await w.visit(
            `${w.app.baseUrl}/?${new URLSearchParams({ surface: PAGE, record: company }).toString()}`,
            undefined,
            actor,
          );
          assert.equal(status, 200, text.slice(0, 300));
          const at = html.indexOf('Before the harbour closes its month');
          const part = at < 0 ? '' : html.slice(at);
          return {
            rows: cellsOf(part).map((cells) => cells.join(' | ')),
            html,
            part,
          };
        };

        const listed = (actor: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                `${NS}:surface.custom_not_matched_with_the_bank_list`,
                'All',
                COMPANY,
              ),
          );

        await t.test(
          'each with its difference, each leading to where it is cured',
          async () => {
            const { rows, part } = await page();
            const has = (...words: readonly string[]) =>
              assert.ok(
                rows.some((row) => words.every((word) => row.includes(word))),
                `${words.join(', ')} is not in: ${rows.slice(0, 20).join('\n')}`,
              );
            has('Harbour dues');
            has('Paint', 'Office bill');
            assert.ok(
              !rows.some((row) => row.includes('Rope |')),
              'an issued bill is a draft',
            );
            assert.match(part, new RegExp(`record=${draft}`, 'u'));
            assert.match(part, new RegExp(`record=${paper}`, 'u'));
            has('1010 Bank', 'On the statement', 'CAD -7.50');
            has('1010 Bank', 'In the books', 'CAD 1,000.00');
            has(
              'What suppliers are owed',
              'CAD 150.00',
              'CAD 175.00',
              'CAD -25.00',
              'Open accounts of suppliers',
            );
            has('Stock', 'CAD 0.00', 'CAD 300.00', 'CAD -300.00');
          },
        );

        await t.test('it goes once it is cured', async () => {
          await g.done('bookkeeping_draft_ready', {
            recordId: draft,
            expectedRevision: 1,
          });
          assert.ok(
            (await page()).rows.some((row) => row.includes('Harbour dues')),
            'a ready journal is not in the books yet',
          );
          await g.done('bookkeeping_draft_post', {
            recordId: draft,
            expectedRevision: 2,
          });
          assert.ok(
            !(await page()).rows.some((row) => row.includes('Harbour dues')),
          );
          // The fee of the bank is booked, and matched on the page of the company.
          await g.posted(day, 'Bank fee', [
            ['6000', 'D', '7.5'],
            ['1010', 'C', '7.5'],
          ]);
          const fee = (await g.entries()).at(-1)!;
          assert.match(fee, /1010C750/u);
          const about = async () =>
            (await page()).rows.filter(
              (row) => row.startsWith('1010 Bank') && row.includes('7.50'),
            );
          assert.equal(
            (await about()).length,
            2,
            'both sides wait for a match',
          );
          await g.done('bookkeeping_bank_match', {
            recordId: COMPANY,
            expectedRevision: 1,
            arguments: {
              bankAccountId: '1010',
              pairs: `1=${fee.split(' ')[0]!}:2`,
              unmatch: '',
            },
          });
          assert.deepEqual(await about(), [], 'a matched line still waits');
        });

        await t.test(
          'the same source is an ordinary list of its own',
          async () => {
            const read = await listed('manager');
            assert.deepEqual(
              read.rows
                .map(({ text }) => [
                  text[BANK_LEFT.account],
                  text[BANK_LEFT.amount],
                ])
                .sort(),
              [
                ['1000 Till', '-20.00 CAD'],
                ['1010 Bank', '1,000.00 CAD'],
              ].sort(),
            );
          },
        );

        await t.test(
          'without one list, each in turn: never another figure',
          async () => {
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.runtime.queryGateway,
              run: (work) =>
                w.app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => work(view as never),
                ),
              company: COMPANY,
            });
            assert.deepEqual([...asked].sort(), [
              'northstar.bank:source.not_matched',
              'northstar.owed:source.beside_the_books',
              'northstar.stockworth:source.beside_the_books',
              'northstar.unposted:source.papers',
            ]);
          },
        );

        await t.test(
          'another company, and who holds a part of the rights',
          async () => {
            const other = await f.company('SHED', 'Tool Shed');
            const theirs = await page(other);
            assert.ok(
              !/Harbour dues|Paint|150\.00|Monthly fee|1,000\.00/u.test(
                theirs.part,
              ),
              'another company’s figures are on this page',
            );
            await g.holds('buyer', null);
            const { rows } = await page(COMPANY, 'buyer');
            assert.ok(
              rows.some((row) => row.includes('CAD -25.00')),
              rows.join('\n'),
            );
            await g.holds('buyer', null, [
              `${NS}:permission.bookkeeping_report_read`,
              `${NS}:permission.bookkeeping_bank_reconcile`,
            ]);
            const { part } = await page(COMPANY, 'buyer');
            assert.doesNotMatch(part, /-25\.00|-7\.50|300\.00/u);
            assert.match(
              part,
              /Not shown to you/u,
              'a missing right is told as nothing',
            );
            assert.match(part, /Paint/u);
            // The list of the bank follows the bank's own right to the end, and
            // the tick of who prepares the month: rows, or words, never an error.
            const RECONCILE = 'northstar.ledger:permission.bank_reconcile';
            await g.holds('buyer', COMPANY, [RECONCILE]);
            await assert.rejects(
              listed('buyer'),
              { name: 'SemanticQueryPolicyDeniedError' },
              'a missing right of the bank is an error of the server',
            );
            await g.holds('buyer', null, [RECONCILE]);
            const without = await page(COMPANY, 'buyer');
            assert.match(without.part, /Not shown to you/u);
            assert.doesNotMatch(without.part, /1,000\.00/u);
            await g.holds('buyer', COMPANY, [RECONCILE], ['prepares_month']);
            assert.deepEqual(
              (await listed('buyer')).rows.map(({ text }) => text),
              (await listed('manager')).rows.map(({ text }) => text),
            );
            // Every right, but in the other company alone.
            await g.holds('buyer', other);
            await assert.rejects(listed('buyer'), (error: unknown) => {
              assert.match(
                `${String((error as Error).name)} ${String((error as Error).message)} ${String((error as { code?: string }).code)}`,
                /denied|not allow|refused|unavailable/iu,
              );
              return true;
            });
          },
        );
      },
    );
  },
);

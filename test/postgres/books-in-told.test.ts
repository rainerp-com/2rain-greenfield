// postgres-suite: postgres-637 (estimate 150 s)
/**
 * BOOKS-IN-1: what a list of entries is told before the yes and at the press: a
 * corrected day, an account of a sales tax, one that is switched off or written by
 * stock only, decimals with a comma, a currency without decimals. A job that was
 * stopped is taken up again, two lists that are the same post once, and whoever
 * lost the right to post takes nothing back. The journals of this company carry
 * the trip an entry is for, so each is posted through its review.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { DRAFT, firstOf, NS } from '../helpers/monthly-books-world.js';
import { correctRate, useOtherCurrencies } from '../helpers/other-currency.js';
import { supplierTaxes, TAX_A } from '../helpers/supplier-tax-world.js';
import { workbook } from '../helpers/workbook.js';

const TRIP = `${NS}:entity.custom_trip`;
const marks = [
  {
    kind: 'addRecordType',
    label: 'Trip',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'declareJournalCostObject',
    entityId: TRIP,
    scope: 'line',
    relationId: `${NS}:relation.custom_bookkeeping_draft_line_trip`,
    operationId: `${NS}:operation.bookkeeping_draft_post`,
  },
];
type Leg = readonly [account: string, debit: string, credit: string];

test('what a list of entries is told, and what the press asks again', async (t) => {
  await withBooksIn(
    'books-in-told',
    [...marks, entriesPage(marks)],
    async (w) => {
      const g = booksGaps(w);
      const [early, day] = [firstOf(-2), firstOf(-1)];
      const listOf = (
        entries: readonly {
          readonly n: string;
          readonly on?: string;
          readonly legs: readonly Leg[];
        }[],
      ) =>
        workbook([
          {
            name: 'Journal',
            rows: [
              ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
              ...entries.flatMap(({ n, on = day, legs }) =>
                legs.map((leg) => [n, on, `Entry of ${n}`, ...leg]),
              ),
            ],
          },
        ]);
      const rent = (amount: string): readonly Leg[] => [
        ['6000', amount, ''],
        ['1010', '', amount],
      ];
      const checked = async (
        file: Buffer,
        currency = 'CAD',
        how: { actor?: 'buyer' | 'manager' } = {},
        more: Record<string, string> = {},
      ) => {
        const read = await w.upload(JOURNAL, file, 'list.xlsx', how);
        const page = await w.settle(
          JOURNAL,
          await w.postForm(
            JOURNAL,
            {
              ...w.columnsOf(read.html),
              ...Object.fromEntries(
                [...read.html.matchAll(/name="(currency-\d+)"/gu)].map(
                  ([, name]) => [name!, currency],
                ),
              ),
              ...more,
            },
            how,
          ),
          how,
        );
        return { ...page, text: words(page.html) };
      };
      const posted = async (
        page: Awaited<ReturnType<typeof checked>>,
        how: { actor?: 'buyer' | 'manager' } = {},
      ) => {
        const done = await w.settle(
          JOURNAL,
          await w.pressJob(JOURNAL, page, 'begin', how),
          how,
        );
        return { ...done, text: words(done.html) };
      };

      await t.test('looking at a list stores no yes', async () => {
        const { operationMediation } = w.app.runtime;
        // The one way to a grant that may be kept as a row.
        const render = operationMediation.renderConfirmationGrant;
        let stored = 0;
        operationMediation.renderConfirmationGrant = (...args) => {
          stored++;
          return render.apply(operationMediation, args);
        };
        try {
          const page = await checked(listOf([{ n: '0', legs: rent('3.00') }]));
          assert.match(page.text, /New 1 record/u);
          assert.equal(stored, 0, 'a yes was stored before anybody said one');
          const was = await w.entryCount();
          const done = await posted(page);
          assert.match(done.text, /Saved: 1\./u);
          assert.equal(stored, 0);
          assert.equal(await w.entryCount(), was + 1);
          const undo = await w.postForm(JOURNAL, {
            importAction: 'takeBack',
            importId: done.jobId,
          });
          await w.settle(JOURNAL, await w.pressJob(JOURNAL, undo, 'begin'));
        } finally {
          operationMediation.renderConfirmationGrant = render;
        }
      });

      await t.test('a corrected day is said before the yes', async () => {
        const list = (on: string) =>
          listOf([
            { n: '17', on, legs: rent('350.00') },
            { n: '1', legs: rent('4.00') },
          ]);
        const first = await checked(list(early));
        assert.doesNotMatch(first.text, /are in already with another/u);
        const { jobId } = await posted(first);
        const again = await checked(list(day));
        assert.match(
          again.text,
          new RegExp(
            `Some of the new ones are in already with another Date: row 2, Entry number 17: ${day} here, ${early} there\\. Both will be there`,
            'u',
          ),
          'a corrected day makes a second entry without a word',
        );
        assert.match(again.text, /In already, not added again 1 record/u);
        // Once the first list was taken back, nothing of it is there any more.
        const undo = await w.postForm(JOURNAL, {
          importAction: 'takeBack',
          importId: jobId,
        });
        await w.settle(JOURNAL, await w.pressJob(JOURNAL, undo, 'begin'));
        assert.doesNotMatch(
          (await checked(list(day))).text,
          /are in already with another/u,
        );
        assert.equal((await w.balances())['6000'], '0');
      });

      await t.test(
        'an account that cannot be used is named by its row',
        async () => {
          const taxes = await supplierTaxes(w.pool, [
            w.tenantId,
            w.environmentId,
            COMPANY,
          ]);
          await taxes.account('2300', [TAX_A], 'tax_payable');
          const put = async (code: string, active: boolean) => {
            const id = w.accounts.get(`${COMPANY} ${code}`) ?? randomUUID();
            await w.asOwner(
              "SELECT north_star_internal.ledger_put_account($1,$2,$3,'northstar.ledger:role.expense',$3,$4)",
              [COMPANY, id, code, active],
            );
            return id;
          };
          await put('6200', false);
          const stock = await put('6300', true);
          await w.asOwner(
            'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4)',
            [w.tenantId, w.environmentId, COMPANY, stock],
          );
          const { text } = await checked(
            listOf([
              {
                n: 'T',
                legs: [
                  ['6000', '2.00', ''],
                  ['2300', '', '2.00'],
                ],
              },
              {
                n: 'O',
                legs: [
                  ['6200', '2.00', ''],
                  ['1010', '', '2.00'],
                ],
              },
              {
                n: 'S',
                legs: [
                  ['6300', '2.00', ''],
                  ['1010', '', '2.00'],
                ],
              },
            ]),
          );
          assert.match(text, /New 0 records/u);
          assert.match(
            text,
            /Row 3: account 2300 is the account of a sales tax, and these lines have no place to say which tax/u,
          );
          assert.match(text, /Row 4: account 6200 is switched off/u);
          assert.match(text, /Row 6: account 6300 is written by stock only/u);
        },
      );

      await t.test('one that is switched off after the check', async () => {
        const page = await checked(listOf([{ n: '30', legs: rent('5.00') }]));
        assert.match(page.text, /New 1 record/u);
        const was = await w.entryCount();
        const put = (active: boolean) =>
          w.asOwner(
            "SELECT north_star_internal.ledger_put_account($1,$2,'6000','northstar.ledger:role.expense','Rent',$3)",
            [COMPANY, w.accounts.get(`${COMPANY} 6000`), active],
          );
        await put(false);
        const done = await posted(page);
        assert.match(done.text, /Row 2: account 6000 is switched off/u);
        assert.equal(await w.entryCount(), was);
        await put(true);
      });

      await t.test('decimals with a comma, to the cent', async () => {
        const page = await checked(
          listOf([{ n: '40', legs: rent('1.234,56') }]),
        );
        assert.match(page.text, /Debit 1,234\.56 CAD Credit 1,234\.56 CAD/u);
        await posted(page);
        assert.equal((await w.balances())['6000'], '123456');
      });

      await t.test(
        'a currency without decimals, and one the books do not know',
        async () => {
          const inTill = listOf([{ n: '50', legs: rent('1500') }]);
          assert.match(
            (await checked(inTill, 'JPY')).text,
            /The books do not know the currency “JPY”/u,
          );
          await w.pool.query(
            "INSERT INTO platform.ledger_currencies (currency_code, minor_unit) VALUES ('JPY', 0)",
          );
          // CURRENCY-1: the books are kept in CAD, so yen need a rate of the day.
          assert.match(
            (await checked(inTill, 'JPY')).text,
            /Set up JPY as another currency first, or write this in CAD/u,
          );
          await useOtherCurrencies(
            w.pool,
            COMPANY,
            { JPY: [[day, '0.0093']] },
            { accounts: { '1015': [randomUUID(), 'JPY'] } },
          );
          const yens = (amount: string): Leg[] => [
            ['6000', amount, ''],
            ['1015', '', amount],
          ];
          const list = listOf([
            { n: '50', legs: yens('1500') },
            { n: '51', legs: yens('10.5') },
          ]);
          const read = await checked(list, 'JPY');
          assert.match(
            read.text,
            new RegExp(
              `What is in JPY is booked in CAD at 0\\.0093, the rate of ${day}\\.`,
              'u',
            ),
            read.text,
          );
          // Another rate since then: nothing is posted at what nobody read.
          await correctRate(w.pool, COMPANY, 'JPY', day, '0.0095');
          const was = await w.entryCount();
          await posted(read);
          assert.equal(await w.entryCount(), was, 'posted at an unread rate');
          const page = await checked(list, 'JPY');
          assert.match(page.text, /in CAD at 0\.0095/u, page.text);
          assert.match(
            page.text,
            /10\.50* has more decimals than its currency/u,
          );
          assert.match(
            page.text,
            /Debit 1,500(?:\.00)? JPY Credit 1,500(?:\.00)? JPY/u,
          );
          await posted(page);
          const yen = await w.asOwner<{ amount: string }>(
            "SELECT amount::text FROM platform.ledger_lines WHERE currency_code = 'JPY' AND side = 'D'",
          );
          assert.deepEqual(yen, [{ amount: '1500' }]);
        },
      );

      await t.test(
        'the same list twice, both read before the yes',
        async () => {
          const list = listOf([{ n: '60', legs: rent('6.00') }]);
          const [one, two] = [await checked(list), await checked(list)];
          assert.match(two.text, /New 1 record/u);
          const was = await w.entryCount();
          await posted(one);
          await posted(two);
          assert.equal(await w.entryCount(), was + 1, 'it was posted twice');
        },
      );

      await t.test(
        'the yes to turning an entry back is given for what was read alone',
        async () => {
          const { entry, operationMediation } = w.app.runtime;
          const asked = (operation: string, more: object = {}) =>
            entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                Promise.resolve(
                  operationMediation.issueTurnBackGrant(
                    view,
                    `${NS}:operation.${operation}`,
                    {
                      recordId: randomUUID(),
                      expectedRevision: 3,
                      arguments: {
                        reversalDigest: 'a'.repeat(64),
                        reverseOn: day,
                        ...more,
                      },
                    },
                  ),
                ),
            );
          assert.ok(await asked('bookkeeping_draft_post'));
          const post = (operation: string, given: object) =>
            entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                Promise.resolve(
                  operationMediation.issueJournalGrant(
                    view,
                    `${NS}:operation.${operation}`,
                    {
                      recordId: randomUUID(),
                      expectedRevision: 2,
                      arguments: given,
                    } as never,
                  ),
                ),
            );
          const postingDigest = 'b'.repeat(64);
          assert.ok(await post('bookkeeping_draft_post', { postingDigest }));
          for (const no of [
            () => asked('bookkeeping_draft_post', { reversalDigest: '' }),
            () => asked('bookkeeping_draft_post', { reverseOn: 'soon' }),
            () => asked('bookkeeping_draft_post', { application: {} }),
            () => asked('bookkeeping_draft_archive'),
            () => post('bookkeeping_draft_archive', { postingDigest }),
            () => post('bookkeeping_draft_post', {}),
            () => post('bookkeeping_draft_post', { postingDigest, more: 1 }),
          ])
            await assert.rejects(no, /requires a server-issued confirmation/u);
        },
      );

      await t.test('a posting that was stopped is taken up again', async () => {
        const list = listOf(
          Array.from({ length: 40 }, (_, at) => ({
            n: `R${String(at)}`,
            legs: rent('1.00'),
          })),
        );
        const page = await checked(list);
        const { jobId } = page;
        const was = await w.entryCount();
        const bulkJobs = w.app.runtime.bulkJobs!;
        const now = <T>(
          run: (view: Parameters<typeof bulkJobs.look>[0]) => Promise<T>,
        ) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            run,
          );
        await now((view) => bulkJobs.begin(view, COMPANY, jobId, randomUUID()));
        await now((view) => bulkJobs.advance(view, COMPANY, jobId, 1));
        await now((view) => bulkJobs.turn(view, COMPANY, jobId, 'stop'));
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        const stopped = await now((view) =>
          bulkJobs.look(view, COMPANY, jobId),
        );
        assert.ok(stopped.done > 0 && stopped.rest > 0, String(stopped.done));
        assert.equal(await w.entryCount(), was + stopped.done);
        const rest = await w.settle(
          JOURNAL,
          await w.pressJob(JOURNAL, await w.look(JOURNAL, jobId), 'rest'),
        );
        assert.match(
          words(rest.html),
          new RegExp(`New ${String(stopped.rest)} records?`, 'u'),
        );
        await w.settle(JOURNAL, await w.pressJob(JOURNAL, rest, 'begin'));
        assert.equal(await w.entryCount(), was + 40);
      });

      await t.test(
        'an entry that ended on a day it named itself is still in',
        async () => {
          const list = listOf([{ n: '70', legs: rent('7.00') }]);
          const { jobId } = await posted(await checked(list));
          const [entry] = await w.asOwner<{ id: string }>(
            `SELECT x.record_id AS id FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
              WHERE x.entry_kind = 'manual' AND l.side = 'D' AND l.amount = 700`,
          );
          const undo = await w.postForm(JOURNAL, {
            importAction: 'takeBack',
            importId: jobId,
          });
          await w.settle(JOURNAL, await w.pressJob(JOURNAL, undo, 'begin'));
          // By hand it counts as gone.
          assert.match((await checked(list)).text, /New 1 record/u);
          // With a day of its own on the journal it does not.
          const { name, column } = w.table(DRAFT);
          await w.pool.query(
            `UPDATE ${name} SET ${column(`${NS}:field.bookkeeping_draft_reverse_on`)} = $2 WHERE record_id = $1`,
            [entry!.id, day],
          );
          assert.match(
            (await checked(list)).text,
            /In already, not added again 1 record/u,
            'an entry that reversed itself was brought in a second time',
          );
        },
      );

      await t.test(
        'without the right to post nothing is taken back',
        async () => {
          const how = { actor: 'buyer' as const };
          await g.holds('buyer', COMPANY);
          const { jobId } = await posted(
            await checked(
              listOf([{ n: '80', legs: rent('8.00') }]),
              'CAD',
              how,
            ),
            how,
          );
          const was = await w.entryCount();
          const back = () =>
            w.postForm(
              JOURNAL,
              { importAction: 'takeBack', importId: jobId },
              how,
            );
          // The right of the ledger is gone: each says so, and stays open.
          await g.holds('buyer', COMPANY, [
            'northstar.ledger:permission.journal_post',
          ]);
          const done = await w.settle(
            JOURNAL,
            await w.pressJob(JOURNAL, await back(), 'begin', how),
            how,
          );
          assert.match(words(done.html), /Taken back: 0\. Stay: 1\./u);
          assert.match(
            words(done.html),
            /You do not have the right to undo this now/u,
            `the reason that is told is not the reason: ${words(done.html)}`,
          );
          assert.doesNotMatch(done.html, /data-import-another-day/u);
          assert.equal(await w.entryCount(), was);
          // The right of Post itself: then nobody is asked for a yes.
          await g.holds('buyer', COMPANY, [
            `${NS}:permission.bookkeeping_draft_post`,
          ]);
          assert.equal((await back()).status, 404);
          await assert.rejects(
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              (view) => w.app.runtime.bulkJobs!.undo(view, COMPANY, jobId),
            ),
            /You may not take this back/u,
            'who may not post is asked for a yes to taking it back',
          );
          assert.equal(await w.entryCount(), was);
          // With both again it goes back.
          await g.holds('buyer', COMPANY);
          await w.settle(
            JOURNAL,
            await w.pressJob(JOURNAL, await back(), 'begin', how),
            how,
          );
          assert.equal(await w.entryCount(), was + 1);
        },
      );
    },
  );
});

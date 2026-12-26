// postgres-suite: postgres-587 (estimate 105 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { RUN } from '../helpers/job-months-world.js';
import { UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import {
  BILL_SHOP,
  CREDIT_SHOP,
  JOURNAL_LINE_SHOP,
  JOURNAL_SHOP,
  withResultMarks,
} from '../helpers/result-marks-world.js';

// SHOP-RESULT-1A: a journal by hand is where a person CHOOSES a shop, so it is
// asked for as before; and the months of an invoice with their credit note.
test(
  'a journal takes the shop of its line, else its own, and asks for it',
  { timeout: 1_200_000 },
  async (t) => {
    await withResultMarks('result-marks-journal', 'months', async (w) => {
      const accounts = async (owner: string) => {
        for (const [code, kind] of [
          ['1000', 'cash'],
          ['6000', 'expense'],
        ])
          await w.pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
            [...w.scope, owner, code, `northstar.ledger:role.${kind!}`],
          );
      };

      await t.test(
        'line before journal, a job beside it, and the balance line free',
        async () => {
          const owner = await w.company();
          await accounts(owner);
          const North = await w.shop(owner, 'North');
          const South = await w.shop(owner, 'South');
          const J = await w.job(owner, 'Repair 17');
          const rent = await w.journal(
            owner,
            [
              ['6000', 'debit', '200', { [UNIT_LINK]: J }],
              ['6000', 'debit', '100', { [JOURNAL_LINE_SHOP]: South }],
              ['1000', 'credit', '300'],
            ],
            { [JOURNAL_SHOP]: North },
          );
          const review = await rent.post();
          assert.deepEqual(review.columns.slice(3), ['Cost object', 'Shop']);
          assert.deepEqual(
            review.rows.map((row) => row.slice(3)),
            [
              ['Repair 17', 'North'],
              ['Unassigned', 'South'],
              ['', ''],
            ],
            'the review does not show the shop of each line',
          );
          assert.deepEqual(
            await w.byShop(owner, { North, South }),
            { North: 20_000, South: 10_000 },
            'a line of the journal is on the wrong shop',
          );
        },
      );

      await t.test(
        'a shop on a balance line, an archived one, one not to be read and one of another company are refused in words',
        async () => {
          const owner = await w.company();
          const other = await w.company();
          await accounts(owner);
          const North = await w.shop(owner, 'North');
          const draft = (own: Record<string, string>, cash = {}) =>
            w.journal(owner, [
              ['6000', 'debit', '30', own],
              ['1000', 'credit', '30', cash],
            ]);
          const named = { [JOURNAL_LINE_SHOP]: North };
          assert.match(
            await w.said((await draft({}, named)).post()),
            /its account is neither income nor cost/u,
            'a mark on the cash line was not refused in words',
          );
          const waits = await draft(named);
          const words =
            /archived, that you may not read, or that is not in this company/u;
          await w.setShopArchived(North, true);
          assert.match(
            await w.said(waits.post()),
            words,
            'a chosen shop that is archived was taken',
          );
          await w.setShopArchived(North, false);
          await w.withoutShopRead(async () => {
            assert.match(
              await w.said(waits.post()),
              words,
              'a chosen shop this person may not read was taken',
            );
          });
          const foreign = await w.shop(other, 'Elsewhere');
          // The link itself carries the company, so nobody can even save it.
          await assert.rejects(draft({ [JOURNAL_LINE_SHOP]: foreign }));
          assert.deepEqual(await w.byShop(owner, { North }), {});
          await waits.post();
          assert.deepEqual(await w.byShop(owner, { North }), { North: 3_000 });
        },
      );

      await t.test(
        'a chosen shop goes together with a plain edit of it, and is tried again beside a full one',
        async () => {
          const owner = await w.company();
          await accounts(owner);
          const North = await w.shop(owner, 'North');
          const draft = () =>
            w.journal(owner, [
              ['6000', 'debit', '10', { [JOURNAL_LINE_SHOP]: North }],
              ['1000', 'credit', '10'],
            ]);
          const [first, second] = [await draft(), await draft()];
          const editor = await w.pool.connect();
          const beside = async (lock: string, work: () => Promise<void>) => {
            await editor.query('BEGIN');
            await editor.query(
              `SELECT FROM ${w.table} WHERE record_id=$1 FOR ${lock}`,
              [North],
            );
            await work().finally(() => editor.query('ROLLBACK'));
          };
          try {
            await beside('NO KEY UPDATE', async () => {
              assert.equal(
                await w.said(first.post()),
                'admitted',
                'a plain edit of the shop stopped a journal',
              );
            });
            await beside('UPDATE', async () => {
              await assert.rejects(second.post());
            });
          } finally {
            editor.release();
          }
          await second.post();
          assert.deepEqual(await w.byShop(owner, { North }), { North: 2_000 });
        },
      );

      await t.test(
        'months of income for North, and a credit note for the same shop only',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const South = await w.shop(owner, 'South');
          const J = await w.job(owner, 'Hire 12');
          const sold = await w.document(
            'fee_note',
            owner,
            '2025-01-01',
            [{ amount: '900', from: '2025-01-01', months: 3 }],
            undefined,
            undefined,
            { [BILL_SHOP]: North },
          );
          await sold.issue('900');
          const credit = (shop?: string) =>
            w.document(
              'credit_note',
              owner,
              '2025-01-01',
              [{ amount: '300' }],
              sold.recordId,
              undefined,
              shop ? { [CREDIT_SHOP]: shop } : {},
            );
          for (const wrong of [South, undefined])
            assert.match(
              await w.said((await credit(wrong)).issue('300')),
              /do not all name that same one/u,
              'a credit for another shop was taken off the months of North',
            );
          await (await credit(North)).issue('300');
          await w.runAll(owner, 3);
          assert.deepEqual(
            await w.byShop(owner, { North, South }),
            { North: -60_000 },
            'North does not hold 900.00 less the credit of 300.00',
          );
          // One line with a job and a shop, one with the shop alone: two legs.
          const both = await w.document(
            'fee_note',
            owner,
            '2025-04-01',
            [
              { amount: '30', from: '2025-04-01', months: 1, job: J },
              { amount: '60', from: '2025-04-01', months: 1 },
            ],
            undefined,
            undefined,
            { [BILL_SHOP]: North },
          );
          await both.issue('90');
          const month = await w.press(RUN, owner);
          assert.deepEqual(
            month.rows.map((row) => [
              row[0]!.replace(/ northstar\S*?(?=,|$)/u, ''),
              row[2],
            ]),
            [
              ['2400', ''],
              ['4000, for North', '6000'],
              ['4000, for Hire 12, for North', '3000'],
            ],
            'a month does not keep a job and a shop together',
          );
          assert.deepEqual(await w.byShop(owner, { North }), {
            North: -69_000,
          });
        },
      );
    });
  },
);

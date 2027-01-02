// postgres-suite: postgres-437 (estimate 230 s)
/**
 * SUPPLIER-CREDIT-1 on PostgreSQL, around the credit itself: goods used at an
 * average with the way out the refusal names, "Returned, credit expected" on
 * each page that shows it, a confirmation repeated later and a closed
 * day.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CREDIT_EXPECTED_SOURCE } from '../../packages/canonical-model/src/stock-facts-source.js';
import { COMPANY } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { placedWords } from '../helpers/record-part-pages.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';

test('SUPPLIER-CREDIT-1: used goods, waiting goods, repeats and closed days', async (t) => {
  await withSupplierCredit('supplier-credit-edges', async (w) => {
    const { operation: op } = w;
    const supplier = await w.supplier('ACME');
    await w.account('5100', 'purchase_price_variance');
    await w.account('5900', 'expense');
    const billed = async (item: string, quantity: string, cost: string) => {
      const lot = await w.buy(supplier, item, [{ quantity, cost }]);
      const amount = String(Number(quantity) * Number(cost));
      const bill = await w.draftBill(lot, [{ quantity, price: cost, amount }]);
      await w.confirm(bill, op.issueBill);
      return { lot, bill };
    };

    await t.test(
      'goods used at an average: refused, and the way out ends right',
      async () => {
        const item = await w.item('MIXED');
        await billed(item, '10', '5');
        const dear = await billed(item, '10', '10');
        await w.setup!.enableIssue(op.takeOut);
        await w.takeOut(item, '15');
        // Left: 5 at an average of 7.50. The dear 5 would take 50.00 of 37.50.
        const sent = await w.draftReturn(dear.lot, [{ quantity: '5' }]);
        await assert.rejects(
          w.review(sent.id, op.sendBack),
          /take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note/u,
        );
        // Three of them fit: 2 stay, worth 7.50.
        const fewer = await w.draftReturn(dear.lot, [{ quantity: '3' }]);
        assert.match(
          (await w.review(fewer.id, op.sendBack)).review.summary,
          /In stock after this: .*: 2, worth CAD 7\.50, on average CAD 3\.75 each\./u,
        );
        // The way out, whole: used goods at 37.50, an ordinary credit of 50.00.
        const before = await w.balances();
        await w.takeOut(item, '5');
        await w.confirm(await w.plainCredit(supplier, '50'), op.issuePlain);
        const after = await w.balances();
        assert.deepEqual(
          Object.fromEntries(
            Object.keys(before).map((k) => [
              k,
              Number(after[k] ?? 0) - Number(before[k]),
            ]),
          ),
          {
            cost_of_sales: 3750,
            inventory_asset: -3750,
            payable: 5000,
          },
        );
        assert.equal(after.inventory_asset, undefined);
        assert.equal(after.expense, '-5000');
        assert.equal(await w.agree('the way out'), '0');
      },
    );

    await t.test(
      'the return, the arrival, the order and the supplier say what waits',
      async () => {
        const { lot } = await billed(await w.item('SHOWN'), '10', '5');
        const pages = (sent: { id: string }): [string, string][] => [
          [T.sent, sent.id],
          [T.receipt, lot.receipt],
          [T.order, lot.order],
          ['party', supplier],
        ];
        const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
        for (const [entity, id] of pages(sent))
          assert.equal(await w.waiting(entity, id), null, entity);
        await w.confirm(sent.id, op.sendBack);
        const line = (quantity: string, amount: string) => ({
          rows: [
            { name: 'Return', quantity, sentBack: '4', unit: 'EA', amount },
          ],
          totals: [amount],
        });
        for (const [entity, id] of pages(sent))
          assert.deepEqual(
            await w.waiting(entity, id),
            line('4', 'CAD 20.00'),
            entity,
          );
        // Goods billed before they went back stay on the bill; others do not.
        assert.equal(await w.offTheBill(lot.lines[0]!), '0');
        const open = await w.buy(supplier, await w.item('NOT-BILLED'), [
          { quantity: '3', cost: '5' },
        ]);
        await w.confirm(
          (await w.draftReturn(open, [{ quantity: '1' }])).id,
          op.sendBack,
        );
        assert.equal(await w.offTheBill(open.lines[0]!), '1');
        const part = await w.draftCredit(supplier, sent, [
          { line: sent.lines[0]!, quantity: '3', amount: '14' },
        ]);
        await w.confirm(part, op.issueCredit);
        for (const [entity, id] of pages(sent))
          assert.deepEqual(
            await w.waiting(entity, id),
            line('1', 'CAD 5.00'),
            entity,
          );
        assert.equal(
          await w.waiting('party', await w.supplier('NOBODY')),
          null,
        );
        assert.equal(await w.agree('one waits'), '500');
        // BATCH-258: no switch to a design that would show this nowhere.
        const before = (
          await w.pool.query<{ id: string }>(
            `SELECT r.release_id AS id FROM platform.tenant_releases r JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
              WHERE r.release_id<>p.release_id LIMIT 1`,
          )
        ).rows[0]!.id;
        const stranded = async (next: string) =>
          (
            await w.pool.query<{ n: string }>(
              'SELECT north_star_internal.supplier_credits_stranded($1,$2,$3)::text AS n',
              [w.scope.t, w.scope.e, next],
            )
          ).rows[0]!.n;
        const live = (
          await w.pool.query<{ id: string }>(
            'SELECT release_id AS id FROM platform.active_release_pointers',
          )
        ).rows[0]!.id;
        assert.deepEqual(
          [await stranded(before), await stranded(live)],
          ['1', '0'],
        );
        const swap = async () => {
          const db = await w.pool.connect();
          try {
            await db.query('BEGIN');
            return await db
              .query(
                'UPDATE platform.active_release_pointers SET release_id=$1, fence=fence+1 WHERE (tenant_id,environment_id)=($2,$3)',
                [before, w.scope.t, w.scope.e],
              )
              .then(
                () => 'switched',
                (e: Error & { detail?: string }) =>
                  `${e.message} ${String(e.detail)}`,
              );
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        };
        assert.equal(
          await swap(),
          'stock.creditsWaiting 1',
          'a design that shows no waiting credit went live',
        );
        // BATCH-258: without the right to read costs (or one other read of the
        // return) the question tells no amount and no quantity. RECORD-PARTS-1:
        // it says that a right is missing, the same where nothing waits.
        // What goods cost is read from the supplier invoices among others.
        const costRight = 'northstar.app:permission.vendor_bill_read';
        const nobody = await w.supplier('NOTHING BACK');
        const placed = (entity: string, recordId: string) =>
          w.runtime.entry.run(w.manager, async (view) => {
            const told = await placedWords(
              {
                view,
                engines: w.runtime,
                company: COMPANY,
                record: {
                  entityId: `northstar.app:entity.${entity}`,
                  recordId,
                },
              },
              CREDIT_EXPECTED_SOURCE,
            );
            return told[CREDIT_EXPECTED_SOURCE];
          });
        assert.match(
          (await placed('party', supplier))!,
          /Credit expected in all: CAD 5\.00/u,
        );
        assert.equal(await placed('party', nobody), null);
        const lost = await w.pool.query<{ role_id: string }>(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE (tenant_id,environment_id)=($1,$2) AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id`,
          [w.scope.t, w.scope.e, costRight],
        );
        assert.ok(lost.rowCount);
        const told: string[] = [];
        try {
          for (const [entity, id] of [...pages(sent), ['party', nobody]] as [
            string,
            string,
          ][])
            if (
              (await w.waiting(entity, id)) !== 'withheld' ||
              (await placed(entity, id)) !== 'Not shown to you.'
            )
              told.push(entity);
          assert.equal(await w.offTheBill(lot.lines[0]!), null);
        } finally {
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
              WHERE (tenant_id,environment_id)=($1,$2) AND permission_id=$3 AND role_id=ANY($4::uuid[])`,
            [w.scope.t, w.scope.e, costRight, lost.rows.map((r) => r.role_id)],
          );
        }
        await w.confirm(await w.draftAgain(sent, lot, '1'), op.takeBack);
        for (const [entity, id] of pages(sent))
          assert.equal(await w.waiting(entity, id), null, entity);
        assert.equal(await stranded(before), '0', 'nothing waits any more');
        assert.deepEqual(
          told,
          [],
          'a person without the cost right was told what waits',
        );
      },
    );

    await t.test(
      'an ordinary bill at another price than the goods came in at stays refused',
      async () => {
        const lot = await w.buy(supplier, await w.item('DEARER'), [
          { quantity: '10', cost: '5' },
        ]);
        const before = await w.balances();
        for (const [price, amount] of [
          ['4.5', '45'],
          ['5.1', '51'],
        ] as const) {
          const bill = await w.draftBill(lot, [
            { quantity: '10', price, amount },
          ]);
          await assert.rejects(
            w.confirm(bill, op.issueBill),
            /stockLineExpense/u,
            'an ordinary bill booked a difference',
          );
        }
        assert.deepEqual(await w.balances(), before);
      },
    );

    await t.test(
      'one confirmation sent twice, also after a later return, moves once',
      async () => {
        const { lot } = await billed(await w.item('TWICE'), '10', '5');
        const first = await w.draftReturn(lot, [{ quantity: '4' }]);
        const looked = await w.review(first.id, op.sendBack);
        const key = randomUUID();
        const answer = await w.post(looked, op.sendBack, key);
        const later = await w.draftReturn(lot, [{ quantity: '2' }]);
        await w.confirm(later.id, op.sendBack);
        const before = await w.balances();
        const again = await w.post(looked, op.sendBack, key);
        assert.deepEqual(
          [again.outcome, again.readBack?.recordId],
          [answer.outcome, answer.readBack?.recordId],
        );
        assert.deepEqual(await w.balances(), before);
        assert.equal(await w.agree('sent twice'), '3000');
        await assert.rejects(w.review(first.id, op.sendBack));
      },
    );

    await t.test(
      'closed books refuse the return, the credit and its void',
      async () => {
        const { lot } = await billed(await w.item('CLOSED'), '10', '5');
        const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
        await w.confirm(sent.id, op.sendBack);
        const line = { line: sent.lines[0]!, quantity: '2', amount: '10' };
        const issued = await w.draftCredit(supplier, sent, [line]);
        await w.confirm(issued, op.issueCredit);
        const credit = await w.draftCredit(supplier, sent, [line]);
        const more = await w.draftReturn(lot, [{ quantity: '1' }]);
        const before = await w.balances();
        const refused = (what: string, run: () => Promise<unknown>) =>
          assert.rejects(run(), /closed/iu, what);
        await w.setup!.close();
        try {
          await refused('return', () => w.confirm(more.id, op.sendBack));
          await refused('credit', () => w.confirm(credit, op.issueCredit));
          await refused('void', () => w.voidIt(T.credit, issued));
        } finally {
          await setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
            [COMPANY],
          );
        }
        assert.deepEqual(await w.balances(), before);
        await w.confirm(more.id, op.sendBack);
        await w.confirm(credit, op.issueCredit);
        await w.agree('open again');
      },
    );
  });
});

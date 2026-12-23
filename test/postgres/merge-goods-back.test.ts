// postgres-suite: postgres-230 (estimate 170 s)
/**
 * MERGE-RECORDS-1, round 4, on PostgreSQL: a supplier and a part are never
 * merged away while goods received are not billed, or while the supplier still
 * has to credit goods that went back; nor a part that is kept by number.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { mergeEffects, mergeReason } from '../../apps/web/src/record-merge.js';
import {
  dayOf,
  T,
  withSupplierCredit,
  type CreditWorld,
} from '../helpers/supplier-credit-world.js';

const NS = 'northstar.app:entity.';
const SUPPLIER = `${NS}party`;
const PART = `${NS}item`;

const mergesOf = (w: CreditWorld) => {
  const preview = async (
    entityId: string,
    duplicateId: string,
    keepId: string,
  ) => {
    const seen = await w.runtime.entry.run(w.manager, (view) =>
      w.runtime.recordMerges.preview(view, { entityId, duplicateId, keepId }),
    );
    assert.ok(seen.kind === 'preview', JSON.stringify(seen));
    return seen;
  };
  return {
    preview,
    /** What stands in the way, by type and record, with its reason. */
    blocks: async (entityId: string, duplicateId: string, keepId: string) => {
      const seen = await preview(entityId, duplicateId, keepId);
      return seen.blockers
        .flatMap((group) =>
          group.shown.map(
            (one) =>
              `${group.entityId.replace(NS, '')} ${one.recordId}: ${mergeReason(one.why ?? [])}`,
          ),
        )
        .concat(seen.guards)
        .sort();
    },
    merge: async (entityId: string, duplicateId: string, keepId: string) => {
      const seen = await preview(entityId, duplicateId, keepId);
      assert.ok(seen.confirmation, JSON.stringify(seen));
      const answer = await w.runtime.entry.run(w.manager, (view) =>
        w.runtime.recordMerges.confirm(view, {
          entityId,
          duplicateId,
          keepId,
          ...seen.confirmation!,
          requestKey: randomUUID(),
        }),
      );
      assert.equal(answer.kind, 'merged', JSON.stringify(answer));
      return seen;
    },
  };
};

/** The order closed, one bill for `billed` of it, issued and paid in full: by
 * their stages all three are finished, so only what is owed can be open. */
async function finish(
  w: CreditWorld,
  bought: Awaited<ReturnType<CreditWorld['buy']>>,
  billed = '10',
) {
  const amount = String(Number(billed) * 5);
  const bill = await w.draftBill(bought, [
    { quantity: billed, price: '5', amount },
  ]);
  await w.confirm(bill, w.operation.issueBill);
  const payment = await w.create(
    T.payment,
    { name: 'Paid', currency: 'CAD', document_date: dayOf(), amount },
    { supplier: bought.supplierId },
  );
  await w.confirm(payment, `northstar.app:operation.${T.payment}_action_issue`);
  const used = await w.world.invoke('custom_supplier_payment_uses_create', {
    recordId: payment,
    expectedRevision: await w.revision(T.payment, payment),
    arguments: {
      lines: [{ applicationId: randomUUID(), target: bill, amount }],
    },
  });
  assert.equal(used.outcome, 'succeeded', JSON.stringify(used));
  await w.move(T.order, bought.order, 'close');
  return bill;
}

const CREDIT = 'the supplier still has to credit goods that went back';

test('goods that went back keep their supplier and their part until they are credited', async (t) => {
  await withSupplierCredit('merge-goods-back', async (w) => {
    const { operation: op } = w;
    await w.account('5100', 'purchase_price_variance');
    await w.account('1000', 'cash');
    // What stock cost is read through an action that takes it at its cost.
    await w.setup!.enableIssue(op.takeOut);
    await w.setup!.enable(op.putBack);
    const { blocks, preview, merge } = mergesOf(w);
    const pair = async (name: string) => ({
      old: await w.supplier(name + '-OLD'),
      kept: await w.supplier(name + '-NEW'),
      part: await w.item(name + '-P-OLD'),
      other: await w.item(name + '-P-NEW'),
    });
    const bothOf = async (p: Awaited<ReturnType<typeof pair>>) =>
      [
        await blocks(SUPPLIER, p.old, p.kept),
        await blocks(PART, p.part, p.other),
      ] as const;

    await t.test(
      'billed goods went back: the credit is still expected',
      async () => {
        const p = await pair('S');
        const bought = await w.buy(p.old, p.part, [
          { quantity: '10', cost: '5' },
        ]);
        const bill = await finish(w, bought);
        for (const none of await bothOf(p))
          assert.deepEqual(none, [], 'finished, and still something blocks');
        const sent = await w.draftReturn(bought, [{ quantity: '2' }]);
        await w.confirm(sent.id, op.sendBack);
        const [ofSupplier, ofPart] = await bothOf(p);
        assert.ok(
          ofSupplier.includes(`${T.bill} ${bill}: ${CREDIT}`),
          'the supplier merges away: ' + JSON.stringify(ofSupplier),
        );
        assert.ok(
          ofPart.some((line) => line.endsWith(CREDIT)),
          'the part merges away: ' + JSON.stringify(ofPart),
        );
        assert.equal(
          (await preview(SUPPLIER, p.old, p.kept)).confirmation,
          null,
        );
        const credit = async () => {
          const id = await w.draftCredit(p.old, sent, [
            { line: sent.lines[0]!, quantity: '1', amount: '5' },
          ]);
          await w.confirm(id, op.issueCredit);
        };
        await credit();
        for (const half of await bothOf(p))
          assert.ok(
            half.some((line) => line.endsWith(CREDIT)),
            'half of a credit counts as all of it',
          );
        await credit();
        for (const all of await bothOf(p))
          assert.ok(
            !all.some((line) => line.endsWith(CREDIT)),
            'a credit that was given still blocks: ' + JSON.stringify(all),
          );
      },
    );

    await t.test(
      '12 in, 10 billed, 2 back, 2 in again: two were never billed',
      async () => {
        const p = await pair('T');
        const bought = await w.buy(p.old, p.part, [
          { quantity: '10', cost: '5' },
          { quantity: '2', cost: '5' },
        ]);
        await finish(w, bought);
        const receipt = `${T.receipt} ${bought.receipt}: `;
        assert.ok(
          (await blocks(PART, p.part, p.other)).includes(receipt),
          'two of twelve are billed nowhere',
        );
        // Two of the billed ten go back, and come in again.
        const sent = await w.draftReturn(bought, [{ quantity: '2' }]);
        await w.confirm(sent.id, op.sendBack);
        const waiting = await blocks(PART, p.part, p.other);
        assert.ok(
          waiting.some((line) => line.endsWith(CREDIT)),
          JSON.stringify(waiting),
        );
        await w.confirm(await w.draftAgain(sent, bought, '2'), op.takeBack);
        for (const still of await bothOf(p))
          assert.ok(
            still.some((line) => line.endsWith(`${bought.receipt}: `)) ||
              still.some((line) => line.endsWith(`${bought.order}: `)),
            'goods never billed were taken for billed: ' +
              JSON.stringify(still),
          );
        // The two nobody billed go back: what stayed is billed.
        const rest = await w.draftReturn(bought, [{ line: 1, quantity: '2' }]);
        await w.confirm(rest.id, op.sendBack);
        for (const none of await bothOf(p)) assert.deepEqual(none, []);
      },
    );

    await t.test('a line is never billed in part', async () => {
      const p = await pair('V');
      const bought = await w.buy(p.old, p.part, [
        { quantity: '12', cost: '5' },
      ]);
      const bill = await w.draftBill(bought, [
        { quantity: '10', price: '5', amount: '50' },
      ]);
      const said = await w.confirm(bill, op.issueBill).then(
        () => 'issued',
        (error: unknown) => String(error),
      );
      // In the books a bill takes a whole arrival line, so the case of one
      // line billed in part cannot be stored; two lines above are it.
      assert.notEqual(said, 'issued');
    });

    await t.test(
      'goods taken in again are owed a bill once theirs is void',
      async () => {
        const p = await pair('W');
        const bought = await w.buy(p.old, p.part, [
          { quantity: '2', cost: '5' },
        ]);
        const bill = await w.draftBill(bought, [
          { quantity: '2', price: '5', amount: '10' },
        ]);
        await w.confirm(bill, op.issueBill);
        const sent = await w.draftReturn(bought, [{ quantity: '2' }]);
        await w.confirm(sent.id, op.sendBack);
        await w.confirm(await w.draftAgain(sent, bought, '2'), op.takeBack);
        await w.voidIt(T.bill, bill);
        await w.move(T.order, bought.order, 'close');
        assert.ok(
          (await blocks(PART, p.part, p.other)).includes(
            `${T.receipt} ${bought.receipt}: `,
          ),
          'goods that are here again count as gone, and nobody billed them',
        );
      },
    );

    await t.test('billed goods taken in again are billed', async () => {
      const p = await pair('R');
      const bought = await w.buy(p.old, p.part, [
        { quantity: '10', cost: '5' },
      ]);
      await finish(w, bought);
      const sent = await w.draftReturn(bought, [{ quantity: '2' }]);
      await w.confirm(sent.id, op.sendBack);
      await w.confirm(await w.draftAgain(sent, bought, '2'), op.takeBack);
      for (const none of await bothOf(p)) assert.deepEqual(none, []);
      const words = mergeEffects(
        (await preview(PART, p.part, p.other)) as Parameters<
          typeof mergeEffects
        >[0],
      ).join(' ');
      assert.match(
        words,
        /received as R-P-OLD can no longer be sent back to the supplier on their receipt\. Send back first/u,
      );
      await merge(PART, p.part, p.other);
      await w.agree('after the merge');
      const late = await w.draftReturn(bought, [{ quantity: '1' }]);
      const before = await w.balances();
      await assert.rejects(
        w.review(late.id, op.sendBack),
        /was merged into another item.+these goods cannot be sent back here\./su,
        'the person confirms a return that cannot be made',
      );
      assert.deepEqual(await w.balances(), before);
    });

    await t.test(
      'goods do not come back into a part that is kept by number since',
      async () => {
        const p = await pair('X');
        const bought = await w.buy(p.old, p.part, [
          { quantity: '2', cost: '5' },
        ]);
        await finish(w, bought, '2');
        const sale = await w.takeOut(p.part, '2');
        await w.move(T.sale, sale, 'close');
        await merge(PART, p.part, p.other);
        await w.followNumbers();
        const kept = await w.world.read('item', p.other);
        const tracked = await w.world.invoke('item_update', {
          recordId: p.other,
          expectedRevision: kept.revision,
          patch: {
            'northstar.app:field.item_tracking':
              'northstar.app:option.item_tracking_unit',
          },
        });
        assert.equal(tracked.outcome, 'succeeded');
        const before = await w.balances();
        await assert.rejects(
          w.putBack(w.slipOf(sale)),
          /could not be taken in there: one of the two is kept by lot or serial number/u,
        );
        assert.deepEqual(await w.balances(), before);
      },
    );

    await t.test(
      'a part kept by number is not merged, with nothing on hand either',
      async () => {
        const [lot, plain, serial] = [
          await w.item('L-OLD', 'batch'),
          await w.item('L-NEW'),
          await w.item('N-1', 'unit'),
        ];
        assert.deepEqual(await blocks(PART, lot, plain), ['stockNumbered']);
        assert.deepEqual(await blocks(PART, plain, lot), ['stockNumbered']);
        assert.deepEqual(await blocks(PART, serial, lot), ['stockNumbered']);
      },
    );
  });
});

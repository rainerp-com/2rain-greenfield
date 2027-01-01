// postgres-suite: postgres-677 (estimate 180 s)
/**
 * BILL-PRICE-1, two people at once. A person holds the item, as every stock
 * posting does, until the other act is seen waiting; then both run on through
 * the same gateways the pages use. Whoever is second is shown the goods anew or
 * takes them at the corrected cost, no cent is counted twice, and no two of
 * these acts wait for each other.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { T } from '../helpers/supplier-credit-world.js';

const ITEMS = physicalNameFor('table', 'northstar.app:entity.item');
const ORDERS = physicalNameFor('table', `northstar.app:entity.${T.order}`);

test('BILL-PRICE-1: a take, a return and another bill beside the Issue', async (t) => {
  await withBillPrice('bill-price-races', async (w) => {
    const { operation: op, told } = w;
    /** Every backend that waits for a lock, by what it runs. */
    const waiting = async () =>
      Number(
        (
          await w.pool.query<{ n: string }>(
            'SELECT count(*)::text AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0',
          )
        ).rows[0]!.n,
      );
    /** Both acts are at the item's lock, the first first, when it opens. */
    const lined = async <A, B>(
      item: string,
      first: () => Promise<A>,
      second: () => Promise<B>,
      /** Whom both also need: held by neither while they wait for the item. */
      order?: string,
    ) => {
      const db = await w.pool.connect();
      const acts: Promise<A | B>[] = [];
      let runs: Promise<[PromiseSettledResult<A>, PromiseSettledResult<B>]>;
      try {
        await db.query('BEGIN');
        await db.query(
          `SELECT FROM north_star_module.${ITEMS} WHERE record_id=$1 FOR UPDATE`,
          [item],
        );
        const until = async (n: number) => {
          for (let tries = 0; (await waiting()) < n; tries += 1) {
            assert.ok(tries < 400, `${String(n)} did not wait for the item`);
            await new Promise((done) => setTimeout(done, 25));
          }
        };
        const one = first();
        acts.push(one);
        one.catch(() => undefined);
        await until(1);
        const two = second();
        acts.push(two);
        two.catch(() => undefined);
        await until(2);
        if (order)
          await w.pool
            .query(
              `SELECT FROM north_star_module.${ORDERS} WHERE record_id=$1 FOR UPDATE NOWAIT`,
              [order],
            )
            .catch(() =>
              assert.fail('an act holds the order and waits for the item'),
            );
        runs = Promise.allSettled([one, two]);
      } finally {
        await db.query('ROLLBACK');
        db.release();
        // Over before the next case, also where this one is red: an act still on
        // its way would make that one red as well, or not, as the machine goes.
        await Promise.allSettled(acts);
      }
      const done = await runs;
      for (const one of done)
        if (one.status === 'rejected')
          assert.doesNotMatch(
            String(one.reason),
            /deadlock|40P01/u,
            'two acts waited for each other',
          );
      return done;
    };
    const failed = (result: PromiseSettledResult<unknown>, words: RegExp) => {
      assert.equal(result.status, 'rejected', 'both acts went through');
      assert.match(String((result as PromiseRejectedResult).reason), words);
    };
    const start = async (name: string) => {
      const item = await w.item(name);
      const lot = await w.lot(item, '10', '12');
      const bill = await w.drafted(lot, '10', '13');
      return { item, lot, bill, seen: await w.review(bill, op.issueBill) };
    };

    await t.test('the take first: the bill is shown anew', async () => {
      const { item, bill, seen } = await start('TAKEFIRST');
      const { job, slip } = await w.slipAt(item, '4', new Date());
      const take = await w.review(slip, op.takeOut);
      const [taken, issued] = await lined(
        item,
        () => w.post(take, op.takeOut),
        () => w.post(seen, op.issueBill),
      );
      assert.equal(taken.status, 'fulfilled', JSON.stringify(taken));
      failed(issued, /previewChanged/u);
      assert.equal(await w.onRecord(job), 4800);
      await w.confirm(bill, op.issueBill);
      // 4 of the 10.00 are gone, on the job; 78.00 stay on 6.
      assert.equal(await w.onRecord(job), 5200);
      assert.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
      assert.equal(await w.agree('take first'), '0');
    });

    await t.test(
      'the bill first: the take leaves at the corrected cost',
      async () => {
        const { item, seen } = await start('BILLFIRST');
        const { job, slip } = await w.slipAt(item, '4', new Date());
        const take = await w.review(slip, op.takeOut);
        const [issued, taken] = await lined(
          item,
          () => w.post(seen, op.issueBill),
          () => w.post(take, op.takeOut),
        );
        assert.equal(issued.status, 'fulfilled', JSON.stringify(issued));
        failed(taken, /review|changed/iu);
        await w.confirm(slip, op.takeOut);
        assert.equal(await w.onRecord(job), 5200);
        assert.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
        assert.equal(await w.agree('bill first'), '0');
      },
    );

    await t.test('goods sent back beside the bill', async () => {
      const { item, lot, seen } = await start('SENTBESIDE');
      const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
      const back = await w.review(sent.id, op.sendBack);
      const [issued, gone] = await lined(
        item,
        () => w.post(seen, op.issueBill),
        () => w.post(back, op.sendBack),
      );
      assert.equal(issued.status, 'fulfilled', JSON.stringify(issued));
      failed(gone, /review|changed|billed/iu);
      await w.confirm(sent.id, op.sendBack);
      assert.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
      assert.equal(await w.agree('sent back beside'), '5200');
    });

    await t.test('a void beside a take of its goods', async () => {
      const { item, bill, seen } = await start('VOIDBESIDE');
      await w.post(seen, op.issueBill);
      const { slip } = await w.slipAt(item, '4', new Date());
      const take = await w.review(slip, op.takeOut);
      const [taken, voided] = await lined(
        item,
        () => w.post(take, op.takeOut),
        () => w.voidIt(T.bill, bill),
      );
      assert.equal(taken.status, 'fulfilled', JSON.stringify(taken));
      failed(voided, /left stock after it was issued/u);
      assert.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
      await w.agree('void beside a take');
    });

    await t.test(
      'the rest of the order arrives beside its first bill',
      async () => {
        const item = await w.item('RESTARRIVES');
        const lot = await w.buyPart(item, '10', '6', '12');
        const bill = await w.drafted(lot, '6', '13');
        const seen = await w.review(bill, op.issueBill);
        for (const billFirst of [true, false]) {
          // Both on this one order: whoever holds it waits for nobody's goods.
          const issue = billFirst
            ? seen
            : await w.review(
                await w.drafted(await w.arrived(lot, '1', '12'), '1', '13'),
                op.issueBill,
              );
          // Received last: stock takes no arrival dated before another one.
          const rest = await w.arrive(lot, billFirst ? '2' : '1', '12');
          const receipt = await w.review(rest, op.receive);
          const acts = [
            () => w.post(issue, op.issueBill),
            () => w.post(receipt, op.receive),
          ] as const;
          const done = await lined(
            item,
            acts[billFirst ? 0 : 1],
            acts[billFirst ? 1 : 0],
            lot.order,
          );
          assert.equal(done[0].status, 'fulfilled', JSON.stringify(done[0]));
          // Whoever is second may be shown the goods anew, and says yes again.
          if (done[1].status === 'rejected') {
            failed(done[1], /previewChanged|review/iu);
            await (billFirst
              ? w.confirm(rest, op.receive)
              : w.confirm(issue.review.input.recordId as string, op.issueBill));
          }
        }
        assert.deepEqual(await told(item), ['10', 'CAD 127.00', 'CAD 12.7']);
        await w.agree('the rest beside the bill');
      },
    );

    await t.test('two bills for the same goods: one of them', async () => {
      const { item, lot, seen } = await start('TWOBILLS');
      const other = await w.review(
        await w.drafted(lot, '10', '14'),
        op.issueBill,
      );
      const [first, second] = await lined(
        item,
        () => w.post(seen, op.issueBill),
        () => w.post(other, op.issueBill),
      );
      assert.equal(first.status, 'fulfilled', JSON.stringify(first));
      // Nothing of the arrival is left to bill: as any second bill is refused.
      failed(second, /for 10 EA has it already/u);
      assert.deepEqual(await told(item), ['10', 'CAD 130.00', 'CAD 13']);
      await w.agree('two bills');
    });
  });
});

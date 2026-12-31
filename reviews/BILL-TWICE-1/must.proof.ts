/** READ-BILL-TWICE-1: one test for each must. Red on 2d0b11df67 for the reason it names. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BILLED_BEYOND_SOURCE } from '../../packages/canonical-model/src/stock-facts-source.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import { actualReceiptBooks } from '../../test/helpers/actual-receipt-books.js';
import { placedWords } from '../../test/helpers/record-part-pages.js';
import { T, withSupplierCredit } from '../../test/helpers/supplier-credit-world.js';

const of = (quantity: string, price = '5', amount?: string) => ({
  quantity, price, amount: amount ?? String(Number(quantity) * Number(price)),
});
const log = (k: string, v: unknown) => console.log(`PRESS ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
test('musts', { timeout: 900_000 }, async (t) => {
  await withSupplierCredit('read-bill-must', async (w) => {
    const { operation: op } = w;
    const supplier = await w.supplier('ACME');
    let n = 0;
    const came = async () => w.buy(supplier, await w.item(`M-${String((n += 1))}`), [{ quantity: '10', cost: '5' }]);
    const say = (p: Promise<unknown>) => p.then((x) => 'WENT ' + String((x as { summary?: string })?.summary ?? ''), (e: unknown) => 'REFUSED ' + String((e as Error).message));
    const issue = (b: string) => say(w.confirm(b, op.issueBill));

    for (const quantity of ['0', '-10'])
      await t.test(`M1: 50.00 billed for a quantity of ${quantity} of billed goods`, async () => {
        const lot = await came();
        await w.confirm(await w.draftBill(lot, [of('10')]), op.issueBill);
        const said = await issue(await w.draftBill(lot, [of(quantity, '5', '50')]));
        const again = await issue(await w.draftBill(lot, [of('10')]));
        const page = await w.runtime.entry.run(w.manager, async (view) => (await placedWords({ view, engines: w.runtime, company: COMPANY, record: { entityId: `northstar.app:entity.${T.receipt}`, recordId: lot.receipt } }, BILLED_BEYOND_SOURCE))[BILLED_BEYOND_SOURCE]);
        log(`M1 ${quantity}`, { said, again, page });
        assert.match(said, /^REFUSED/u);
      });
    await t.test('M2: ten at 5.00 written with an amount of 150.00', async () => {
      const said = await issue(await w.draftBill(await came(), [of('10', '5', '150')]));
      log('M2 150', said);
      assert.match(said, /CAD 100\.00 more/u);
    });
    await t.test('M2: 6 at 6.00 written with an amount of 30.00 costs what it came at', async () => {
      const said = await issue(await w.draftBill(await came(), [of('6', '6', '30')]));
      log('M2 30', said);
      assert.doesNotMatch(said, /6\.00 more/u);
    });
    await t.test('M3: a bill from before the books on the wrong delivery', async () => {
      const [lot, half] = [await came(), await came()];
      const wrong = await w.draftBill(lot, [of('10')]);
      await w.confirm(wrong, op.issueBill);
      const old = await w.draftBill(half, [of('5')]);
      const { pool } = w;
      void pool;
      await w.confirm(old, op.issueBill);
      await actualReceiptBooks(w.pool, w.scope, undefined, true);
      await w.account('2000', 'payable');
      await w.account('5900', 'expense');
      const right = await w.draftBill(lot, [of('10')]);
      const first = await issue(right);
      const voided = await say(w.voidIt(T.bill, wrong));
      const credit = await w.plainCredit(supplier, '50');
      await w.confirm(credit, op.issuePlain);
      const used = await say(w.revision(T.plain, credit).then((r) => w.world.invoke('custom_use_agreed_credit_create', {
        recordId: credit, expectedRevision: r, arguments: { lines: [{ applicationId: randomUUID(), target: wrong, amount: '50.00' }] } } as never)));
      const last = await issue(right);
      log('M3', { first, voided, used, last });
      assert.match(last, /^WENT/u, 'no way on');
    });
  }, false);
});

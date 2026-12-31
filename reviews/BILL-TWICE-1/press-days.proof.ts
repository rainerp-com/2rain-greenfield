/** READ-BILL-TWICE-1: real days, pressed at the gateway, stock outside the books. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { dayOf, instantOf, T, withSupplierCredit } from '../../test/helpers/supplier-credit-world.js';
import { actualReceiptBooks } from '../../test/helpers/actual-receipt-books.js';

const of = (quantity: string, price = '5', amount?: string) => ({
  quantity,
  price,
  amount: amount ?? String(Math.round(Number(quantity) * Number(price) * 100) / 100),
});
const log = (k: string, v: unknown) => console.log(`PRESS ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

test('days', { timeout: 1_500_000 }, async (t) => {
  await withSupplierCredit('read-bill-days', async (w) => {
    const { operation: op } = w;
    const supplier = await w.supplier('ACME');
    let n = 0;
    const came = async (quantity = '10', cost = '5') =>
      w.buy(supplier, await w.item(`W-${String((n += 1))}`), [{ quantity, cost }]);
    const say = (p: Promise<unknown>) =>
      p.then((x) => 'WENT' + ((x as { summary?: string })?.summary ? ' | ' + (x as { summary: string }).summary : ''),
        (e: unknown) => 'REFUSED ' + String((e as Error).message));
    const issue = (b: string) => say(w.confirm(b, op.issueBill));
    const voidB = (b: string, type: string = T.bill) => say(w.voidIt(type, b));
    const sendBack = async (lot: Awaited<ReturnType<typeof came>>, quantity: string, line = 0) => {
      const sent = await w.draftReturn(lot, [{ line, quantity }]);
      await w.confirm(sent.id, op.sendBack);
      return sent;
    };
    const pay = async (amount: string) => {
      const p = await w.create(T.payment, { name: 'Paid', currency: 'CAD', document_date: dayOf(), amount }, { supplier });
      await w.confirm(p, `northstar.app:operation.${T.payment}_action_issue`);
      return p;
    };
    const use = async (p: string, bill: string, amount: string, id = randomUUID()) =>
      w.world.invoke('custom_supplier_payment_uses_create', {
        recordId: p, expectedRevision: await w.revision(T.payment, p),
        arguments: { lines: [{ applicationId: id, target: bill, amount }] },
      } as never);
    const lineOf = (extra: Record<string, unknown>, lot: Awaited<ReturnType<typeof came>>, bill: string, i = 0, no = '1') =>
      w.create(`${T.bill}_lines`, { line_number: no, billed: '10', unit: 'EA', price: '5', amount: '50', ...extra } as never,
        { parent: bill, request: lot.orderLines[i]!, delivery: lot.lines[i]!, product: lot.itemId });
    const head = () => w.create(T.bill, { name: 'Bill', currency: 'CAD', document_date: dayOf() }, { supplier });
    const step = (name: string, run: () => Promise<void>) =>
      t.test(name, async () => { try { await run(); } catch (e) { log(name + ' THREW', String((e as Error).stack).slice(0, 700)); } });

    await step('S1', async () => {
      const lot = await came();
      log('S1 4', await issue(await w.draftBill(lot, [of('4')])));
      log('S1 6', await issue(await w.draftBill(lot, [of('6')])));
      log('S1 1', await issue(await w.draftBill(lot, [of('1')])));
    });
    await step('S3', async () => {
      const lot = await came();
      const sent = await sendBack(lot, '4');
      const ten = await w.draftBill(lot, [of('10')]);
      log('S3 bill 10', await issue(ten));
      const c = await say(w.draftCredit(supplier, sent, [{ line: sent.lines[0]!, quantity: '4', amount: '20' }]).then((id) => w.confirm(id, op.issueCredit)));
      log('S3 credit first', c);
      log('S3 bill 10 again', await issue(ten));
      log('S3 6 for 50.00', await issue(await w.draftBill(lot, [of('6', '8.333333333', '50')])));
      log('S3 credit after', await say(w.draftCredit(supplier, sent, [{ line: sent.lines[0]!, quantity: '4', amount: '20' }]).then((id) => w.confirm(id, op.issueCredit))));
      log('S3 plain credit', await say(w.plainCredit(supplier, '20').then((id) => w.confirm(id, op.issuePlain))));
    });
    await step('S4', async () => {
      const lot = await came();
      log('S4 bill', await issue(await w.draftBill(lot, [of('10')])));
      const sent = await sendBack(lot, '4');
      const credit = await w.draftCredit(supplier, sent, [{ line: sent.lines[0]!, quantity: '4', amount: '20' }]);
      log('S4 credit', await say(w.confirm(credit, op.issueCredit)));
      const more = await w.draftBill(lot, [of('4')]);
      log('S4 more 4', await issue(more));
      log('S4 void credit', await voidB(credit, T.credit));
      log('S4 more after void', await issue(more));
    });
    await step('S5', async () => {
      const paid = await pay('50');
      const lot = await came();
      const bill = await w.draftBill(lot, [of('10')]);
      log('S5 bill', await issue(bill));
      log('S5 use', (await use(paid, bill, '50')).outcome);
    });
    await step('S6', async () => {
      const lot = await came();
      const wrong = await w.draftBill(lot, [of('10', '50')]);
      await w.confirm(wrong, op.issueBill);
      const p = await pay('500');
      const id = randomUUID();
      log('S6 paid', (await use(p, wrong, '500', id)).outcome);
      const right = await w.draftBill(lot, [of('10')]);
      log('S6 right', await issue(right));
      log('S6 void while paid', await voidB(wrong));
      log('S6 take payment off', await say(w.revision(T.payment, p).then((r) => w.world.invoke('custom_supplier_payment_uses_archive', { recordId: p, expectedRevision: r, arguments: { applicationIds: [id] } } as never))));
      log('S6 void', await voidB(wrong));
      log('S6 right again', await issue(right));
    });
    await step('S7', async () => {
      const item = await w.item('TWICE');
      const a = await w.buy(supplier, item, [{ quantity: '10', cost: '5' }]);
      const b = await w.buy(supplier, item, [{ quantity: '10', cost: '5' }]);
      const bill = await w.draftBill(b, [of('10')]);
      await sendBack(b, '10');
      log('S7 on the taken back one', await issue(bill));
      const right = await w.draftBill(a, [of('10')]);
      log('S7 on the right one', await issue(right));
      // the bill line's own link is moved
      const c = await w.buy(supplier, item, [{ quantity: '10', cost: '5' }]);
      const line = (await w.pool.query(`SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', `northstar.app:entity.${T.bill}_lines`)} WHERE ${physicalNameFor('column', `northstar.app:relation.${T.bill}_lines_parent/target-record-id`)}=$1`, [bill])).rows[0]!.id as string;
      log('S7 relink', await say(w.revision(`${T.bill}_lines`, line).then((r) => w.world.invoke(`${T.bill}_lines_update`, { recordId: line, expectedRevision: r, patch: {}, relations: { [`northstar.app:relation.${T.bill}_lines_delivery`]: c.lines[0]!, [`northstar.app:relation.${T.bill}_lines_request`]: c.orderLines[0]! } } as never))));
      log('S7 after relink', await issue(bill));
    });
    await step('B1B2', async () => {
      const item = await w.item('TWO');
      const a = await w.buy(supplier, item, [{ quantity: '6', cost: '5' }, { quantity: '4', cost: '5' }]);
      const one = await w.draftBill(a, [of('10')]);
      log('B2 one line of 10', await issue(one));
      log('B1 two lines', await issue(await w.draftBill(a, [of('6'), of('4')])));
    });
    await step('B3', async () => {
      const lot = await came('1', '100');
      for (const q of ['0.333333333', '0.333333333', '0.333333333', '0.000000002', '0.000000001', '0.000000001'])
        log('B3 ' + q, await issue(await w.draftBill(lot, [of(q, '100', q.startsWith('0.0') ? '0.01' : '33.33')])));
    });
    await step('B4', async () => {
      const lot = await came('24', '1');
      const box = async (unit = 'BOX', billed = '1') => { const b = await head(); await lineOf({ unit, billed, price: '12', amount: '12' }, lot, b); return b; };
      const [x, y] = [await box(), await box()];
      log('B4 first box', await issue(x));
      log('B4 second box', await issue(y));
      log('B4 void', await voidB(x));
      log('B4 12 EA', await issue(await w.draftBill(lot, [of('12', '1')])));
      log('B4 12 EA', await issue(await w.draftBill(lot, [of('12', '1')])));
      const each = await came('10', '5');
      const pcs = async () => { const b = await head(); await lineOf({ unit: 'pcs', billed: '5', amount: '25' }, each, b); return b; };
      log('B4 pcs half', await issue(await pcs()));
      log('B4 pcs other half', await issue(await pcs()));
      const big = await came('10', '5');
      const b = await head(); await lineOf({ unit: 'pcs', billed: '500', price: '5', amount: '2500' }, big, b);
      log('B4 500 pcs of 10 EA', await issue(b));
    });
    await step('B6', async () => {
      const lot = await came();
      await w.confirm(await w.draftBill(lot, [of('10')]), op.issueBill);
      for (const q of ['0', '-10']) {
        const b = await head();
        log(`B6 line of ${q}`, await say(lineOf({ billed: q, price: '5', amount: '50' }, lot, b)));
        log(`B6 issue ${q}`, await issue(b));
      }
      log('B6 ten more after -10', await issue(await w.draftBill(lot, [of('10')])));
    });
    await step('PRICE', async () => {
      const lot = await came('3', '3.333333333');
      log('PRICE 3.33', await issue(await w.draftBill(lot, [of('3', '3.33', '10')])));
      const l2 = await came();
      log('PRICE amount 150 at 5', await issue(await w.draftBill(l2, [of('10', '5', '150')])));
    });
    await step('M', async () => {
      const post = (r: Awaited<ReturnType<typeof w.review>>) => say(w.post(r, op.issueBill).then(() => undefined));
      for (let k = 0; k < 6; k += 1) {
        const lot = await came();
        const first = await w.draftBill(lot, [of('10')]);
        await w.confirm(first, op.issueBill);
        const second = await w.draftBill(lot, [of('10')]);
        // reviewed while nothing stands is not possible: void, review, issue again
        const rev = await w.revision(T.bill, first);
        const t0 = Date.now();
        const [v, i] = await Promise.all([
          say(w.world.invoke(T.bill + '_action_void', { recordId: first, expectedRevision: rev, arguments: {} } as never).then(() => undefined)),
          new Promise((r) => setTimeout(r, k * 25)).then(() => issue(second)),
        ]);
        log(`M2 lag ${k * 25}`, [v, i.slice(0, 60), Date.now() - t0]);
      }
      for (let k = 0; k < 6; k += 1) {
        const lot = await came();
        const bill = await w.draftBill(lot, [of('10')]);
        const seen = await w.review(bill, op.issueBill);
        const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
        const back = await w.review(sent.id, op.sendBack);
        const t0 = Date.now();
        const got = await Promise.all([
          new Promise((r) => setTimeout(r, k * 15)).then(() => post(seen)),
          say(w.post(back, op.sendBack).then(() => undefined)),
        ]);
        log(`M3 lag ${k * 15}`, [...got.map((x) => x.slice(0, 160)), Date.now() - t0]);
      }
    });
    await step('BOOKS', async () => {
      // A wrong bill from before the books: they begin after it.
      const lot = await came();
      const wrong = await w.draftBill(lot, [of('10', '50')]);
      await w.confirm(wrong, op.issueBill);
      const half = await came();
      const pcs = await head(); await lineOf({ unit: 'pcs', billed: '5', amount: '25' }, half, pcs);
      await w.confirm(pcs, op.issueBill);
      await actualReceiptBooks(w.pool, w.scope, undefined, true);
      await w.account('2000', 'payable');
      await w.account('5900', 'expense');
      const right = await w.draftBill(lot, [of('10')]);
      log('BOOKS right bill', await issue(right));
      log('BOOKS void the wrong one', await voidB(wrong));
      log('BOOKS other half in EA', await issue(await w.draftBill(half, [of('5')])));
      log('BOOKS void the half in pcs', await voidB(pcs));
      log('BOOKS credit of the difference', await say(w.plainCredit(supplier, '450').then((id) => w.confirm(id, op.issuePlain))));
      const now = await came();
      log('BOOKS a new one', await issue(await w.draftBill(now, [of('10', '6')])));
      log('BOOKS balances', await w.balances());
    });
    void instantOf; assert.ok(true);
  }, false);
});

/** READ-BILL-TWICE-1: the same company with its stock in the books. */
import test from 'node:test';
import { billPriceApplication } from '../../test/helpers/bill-price-design.js';
import { T, withSupplierCredit } from '../../test/helpers/supplier-credit-world.js';

const of = (quantity: string, price = '5', amount?: string) => ({
  quantity, price, amount: amount ?? String(Number(quantity) * Number(price)),
});
const log = (k: string, v: unknown) => console.log(`PRESS ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
test('in the books', { timeout: 900_000 }, async (t) => {
  await withSupplierCredit('read-bill-in', async (w) => {
    const { operation: op } = w;
    await w.account('5100', 'purchase_price_variance');
    await w.account('5900', 'expense');
    const supplier = await w.supplier('ACME');
    let n = 0;
    const came = async (quantity = '10', cost = '5') =>
      w.buy(supplier, await w.item(`I-${String((n += 1))}`), [{ quantity, cost }]);
    const say = (p: Promise<unknown>) =>
      p.then((x) => 'WENT' + ((x as { summary?: string })?.summary ? ' | ' + (x as { summary: string }).summary : ''),
        (e: unknown) => 'REFUSED ' + String((e as Error).message));
    const issue = async (b: string) => {
      const before = await w.balances();
      const said = await say(w.confirm(b, op.issueBill));
      const after = await w.balances();
      return `${said} || ${JSON.stringify(Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])].map((k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)]).filter(([, v]) => v)))}`;
    };
    const step = (name: string, run: () => Promise<void>) =>
      t.test(name, async () => { try { await run(); } catch (e) { log(name + ' THREW', String((e as Error).stack).slice(0, 700)); } });
    await step('PRICE', async () => {
      log('IN 10 at 5 = 150', await issue(await w.draftBill(await came(), [of('10', '5', '150')])));
      log('IN 3 at 3.33 = 10.00', await issue(await w.draftBill(await came('3', '3.333333333'), [of('3', '3.33', '10')])));
    });
    await step('ODD', async () => {
      const lot = await came();
      log('IN 10', await issue(await w.draftBill(lot, [of('10')])));
      for (const q of ['0', '-10'])
        log(`IN line of ${q}`, await say(w.draftBill(lot, [of(q, '5', '50')]).then((b) => issue(b))));
      log('IN ten more', await issue(await w.draftBill(lot, [of('10')])));
    });
    await step('BACK', async () => {
      const lot = await came();
      const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
      await w.confirm(sent.id, op.sendBack);
      log('IN bill 10 after 4 back', await issue(await w.draftBill(lot, [of('10')])));
      log('IN bill 6 for 50', await issue(await w.draftBill(lot, [of('6', '8.333333333', '50')])));
      const l2 = await came();
      await issue(await w.draftBill(l2, [of('10')]));
      const s2 = await w.draftReturn(l2, [{ quantity: '4' }]);
      await w.confirm(s2.id, op.sendBack);
      const c = await w.draftCredit(supplier, s2, [{ line: s2.lines[0]!, quantity: '4', amount: '20' }]);
      log('IN credit 4', await say(w.confirm(c, op.issueCredit)));
      const more = await w.draftBill(l2, [of('4')]);
      log('IN 4 more', await issue(more));
      await w.voidIt(T.credit, c);
      log('IN 4 more, credit void', await issue(more));
      log('IN agree', await w.agree('end'));
    });
  }, true, billPriceApplication());
});

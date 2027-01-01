// postgres-suite: postgres-839 (estimate 60 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-2: the list, its button, the answers and the yes as a browser sends them. */
import test from 'node:test';
import { ledgerOf, withHarbour } from '../helpers/older-papers-harbour.js';
import { INVOICE, PAYMENT } from '../helpers/older-papers-world.js';

test('through the pages', { timeout: 600_000 }, async (t) => {
  await withHarbour('read-adopt-page', async (w) => {
    const l = ledgerOf(t);
    const ash = await w.supplier('Ash');
    const shop = await w.company('PAGE');
    const q1 = [INVOICE, await w.paper(shop, INVOICE, ash, '70.5')] as const;
    const q2 = [PAYMENT, await w.paper(shop, PAYMENT, ash, '20')] as const;
    await w.use(q2, [q1[1], '20']);
    await w.copies([q1, q2], 99);
    await w.begin(shop);
    const { presses, said } = await w.throughPages(shop);
    l.told('presses', presses);
    for (const one of said) l.told('read', one);
    l.same(
      await w.all(shop, 'receivable'),
      { papers: 505_000, account: 505_000 },
      'through the pages: a hundred times 70.50 less 20.00',
    );
    l.done();
  });
});

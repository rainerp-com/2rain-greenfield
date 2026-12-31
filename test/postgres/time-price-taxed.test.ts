// postgres-suite: postgres-913 (estimate 220 s)
/**
 * TIME-PRICE-1 on PostgreSQL: a line that is worked out from the others is
 * taxed by a code of its own, on the bill and on the credit that takes it back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withAllParts } from '../helpers/books-design.js';
import { BILL } from '../helpers/proof-jobs.js';
import { workshop } from '../helpers/proof2-repair-shop.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { TAX_STEPS } from '../helpers/stage-bills-limits.js';
import { billing, COSTS } from '../helpers/stage-bills-shop.js';
import { workedBills, workedOut } from '../helpers/time-price-lines.js';

test('30.00 has its own tax, billed and credited', { timeout: 600_000 }, () =>
  withRepairWorld(
    'time-price-taxed',
    [...TAX_STEPS, ...workedOut('GST')],
    async (world) => {
      const w = await workshop(world);
      await w.registerTax();
      const b = billing(w);
      const { lineOf, credit, refused } = workedBills(w);
      const { id } = await w.job('Taxed', []);
      await b.cost(id, 'Hedge', '300', 'ordinary');
      await b.cost(id, 'Lawn', '200', 'ordinary');
      const bill = (await w.button(id, COSTS)).documentId!;
      const codes = async (of: string) =>
        (await w.linesOf(`${BILL}_lines`, of))
          .map(({ values }) => [
            Number(
              Object.entries(values).find(([name]) =>
                name.endsWith('_lines_amount'),
              )![1],
            ).toFixed(2),
            Object.entries(values).find(([name]) =>
              /tax_code/u.test(name),
            )?.[1],
          ])
          .sort(([a], [z]) => Number(z) - Number(a));
      assert.deepEqual(await codes(bill), [
        ['300.00', 'ZERO'],
        ['200.00', 'ZERO'],
        ['30.00', 'GST'],
      ]);
      await w.issue(BILL, bill);
      assert.equal((await w.ledger())['2100'], '-1.50');
      assert.equal(await w.owed(), '531.50');
      const note = await credit(bill, [
        [await lineOf(bill, '200.00'), '200.00'],
      ]);
      assert.match(await refused(note.issue()), /CAD 12\.00/u);
      await note.add(await lineOf(bill, '30.00'), '12.00');
      await note.issue();
      // 5 % of 12.00 less, and nothing of the 200.00.
      assert.equal((await w.ledger())['2100'], '-0.90');
      assert.equal(await w.owed(), '318.90');
    },
    (authored) => Object.assign(authored, withAllParts(authored)),
  ),
);

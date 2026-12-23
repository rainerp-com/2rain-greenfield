// postgres-suite: postgres-281 (estimate 60 s)
/**
 * QUANTITY-1, slice (c): cases the generated walk cannot make, by hand
 * figures, with the figures of today beside the one account. A FINDING is a
 * place where the two differ, with an example a person can follow.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { besideOf, differences } from '../helpers/line-account-beside.js';
import {
  BILL,
  NS,
  ORDER,
  recorded,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';
import { withTakenBilling } from '../helpers/taken-billing-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('QUANTITY-1: the account beside the page, case by case', async (t) => {
  const { authored } = recorded([], takenOrderChange());
  await withTakenBilling(
    'line-account-cases',
    authored as Record<string, unknown>,
    async (company) => {
      const {
        runtime,
        reader,
        positions,
        pool,
        scope,
        table,
        link,
        master,
        order,
        ship,
        putBack,
        press,
        billLines,
        issue,
        ten,
      } = company;
      const beside = (recordId: string) =>
        runtime.entry.run(MANAGER, (view) =>
          besideOf(view, reader, positions, COMPANY, {
            entityId: `${NS}entity.${ORDER}`,
            recordId,
          }),
        );

      await t.test('a whole slip of two lines comes back', async () => {
        const four = { ...ten, quantity: '4', total: '20' };
        const sold = await order('Whole back', [ten, four]);
        const slip = await ship(sold.id);
        assert.deepEqual(differences(await beside(sold.id)), []);
        await putBack(slip);
        const both = await beside(sold.id);
        assert.deepEqual(differences(both), []);
        assert.deepEqual(
          both.accounts.map((a) => [
            a.taken.quantity,
            a.putBack.quantity,
            a.toTake.quantity,
            a.toBill.quantity,
          ]),
          [
            ['7', '7', '10', '0'],
            ['4', '4', '4', '0'],
          ],
        );
      });

      await t.test('a removed draft leaves its goods to bill', async () => {
        const sold = await order('Removed draft', [ten]);
        await ship(sold.id);
        const { documentId } = await press(sold.id);
        const drafted = await beside(sold.id);
        assert.equal(drafted.accounts[0]!.toBill.quantity, '0');
        await pool.query(
          `UPDATE ${table(BILL)} SET archived_at=now(), revision=revision+1 WHERE tenant_id=$1 AND record_id=$2`,
          [scope[0], documentId],
        );
        const both = await beside(sold.id);
        assert.equal(both.accounts[0]!.toBill.quantity, '7');
        assert.deepEqual(differences(both), []);
      });

      await t.test(
        'FINDING: 7 pumps are out and billed; then the line names a filter',
        async (found) => {
          const filter = await master('item', {
            sku: 'FILTER-1',
            name: 'Filter',
            base_unit: 'EA',
          });
          const sold = await order('Other item', [ten]);
          await ship(sold.id);
          const { documentId } = await press(sold.id);
          await issue(documentId!, '35');
          assert.equal((await billLines(documentId!)).length, 1);
          // As a lifecycle that leaves its lines open lets a person do.
          await pool.query(
            `UPDATE ${table(`${ORDER}_lines`)} SET revision=revision+1, ${link(`${ORDER}_lines_product`)}=$3 WHERE tenant_id=$1 AND record_id=$2`,
            [scope[0], sold.lines[0], filter],
          );
          const both = await beside(sold.id);
          found.diagnostic(JSON.stringify(both.page));
          found.diagnostic(JSON.stringify(await company.pageNotes(sold.id)));
          assert.deepEqual(differences(both), ['billed: page 7, account 0']);
          const [a] = both.accounts;
          assert.deepEqual(a!.apart, { out: '7', billed: '7' });
          assert.equal(a!.overBilled.quantity, '0');
        },
      );
    },
  );
});

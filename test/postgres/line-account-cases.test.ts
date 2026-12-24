// postgres-suite: postgres-200 (estimate 105 s)
/**
 * QUANTITY-1, slice (c): cases the generated walk cannot make, by hand
 * figures, with the figures of today beside the one account. A FINDING is a
 * place where the two differ, with an example a person can follow.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { linePositionWords } from '../../apps/web/src/line-position.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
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
  // The lines also name their own unit, as an owner may choose for Take.
  const { authored: made } = recorded([takenOrderChange()], {
    kind: 'addField',
    entity: `${NS}entity.${ORDER}_lines`,
    field: { label: 'Unit', type: 'text' },
  });
  const authored = structuredClone(made) as {
    operations: { lineStock?: { host: Record<string, unknown> } }[];
  };
  for (const { lineStock } of authored.operations)
    if (lineStock?.host.entity === `${NS}entity.${ORDER}`)
      lineStock.host.unit = `${NS}field.${ORDER}_lines_unit`;
  await withTakenBilling(
    'line-account-cases',
    authored as unknown as Record<string, unknown>,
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

      await t.test(
        'no figure of a bill for who may not read bills',
        async () => {
          const sold = await order('Hidden bills', [ten]);
          await ship(sold.id);
          await press(sold.id);
          const figure = async (mayReadBills: boolean) => {
            const read = lineStockPositionRead(
              {
                invoke: (view, request) =>
                  runtime.queryGateway.invoke(view, request),
                previewEligibility: async (view, queryId, companyId) =>
                  !mayReadBills && queryId.includes(BILL)
                    ? 'ineligible'
                    : runtime.queryGateway.previewEligibility(
                        view,
                        queryId,
                        companyId,
                      ),
              },
              reader,
            );
            const [page] = await runtime.entry.run(MANAGER, (view) =>
              read(view, COMPANY, {
                entityId: `${NS}entity.${ORDER}`,
                recordId: sold.id,
              }),
            );
            assert.ok(page?.status === 'ready');
            return linePositionWords(page);
          };
          const told = await figure(true);
          assert.deepEqual(told!.columns.slice(-2), [
            'Billed by button',
            'Still to bill by button',
          ]);
          assert.deepEqual(told!.rows[0]!.cells.slice(-2), ['7', '0']);
          const hidden = await figure(false);
          assert.ok(
            !hidden!.columns.some((c) => /bill/iu.test(c)),
            'a bill figure was shown to somebody who may not read bills',
          );
          assert.equal(hidden!.rows[0]!.cells.length, 5);
        },
      );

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
        '6 EA are out and the line is changed to BOX: words, and no figure',
        async () => {
          const sold = await order('In boxes', [{ ...ten, perSlip: '6' }]);
          await ship(sold.id);
          const page = async () => {
            const [found] = await runtime.entry.run(MANAGER, (view) =>
              positions(view, COMPANY, {
                entityId: `${NS}entity.${ORDER}`,
                recordId: sold.id,
              }),
            );
            return linePositionWords(found!)!;
          };
          assert.equal((await page()).rows[0]!.cells.at(-1), '6');
          await company.editLine(sold.lines[0]!, { unit: 'BOX' });
          const changed = await page();
          assert.equal(
            changed.rows[0]!.cells.at(-1),
            '—',
            'a figure that the button refuses is shown as still to bill',
          );
          assert.match(
            changed.notes.join('\n'),
            /Line 1 · Sample: 6 EA were taken and are not billed, but the line is in BOX now/u,
          );
          await assert.rejects(press(sold.id), /is in BOX, but EA were taken/u);
          // The way out it names: back to EA, and the button bills them.
          await company.editLine(sold.lines[0]!, { unit: 'EA' });
          assert.equal((await page()).rows[0]!.cells.at(-1), '6');
          const { documentId } = await press(sold.id);
          assert.equal((await company.shown(documentId!))[0]![1], '30.00');
        },
      );

      await t.test(
        'FINDING: 7 pumps are out and billed; then the line names a filter',
        async () => {
          const filter = await master('item', {
            sku: 'FILTER-1',
            name: 'Filter',
            base_unit: 'EA',
          });
          const sold = await order('Other item', [ten]);
          const slip = await ship(sold.id);
          const { documentId } = await press(sold.id);
          await issue(documentId!, '35');
          assert.equal((await billLines(documentId!)).length, 1);
          // As a lifecycle that leaves its lines open lets a person do.
          await pool.query(
            `UPDATE ${table(`${ORDER}_lines`)} SET revision=revision+1, ${link(`${ORDER}_lines_product`)}=$3 WHERE tenant_id=$1 AND record_id=$2`,
            [scope[0], sold.lines[0], filter],
          );
          const both = await beside(sold.id);
          // Before the switch: "billed: page 7, account 0", and the page asked
          // to void a bill of goods that are all still with the customer.
          assert.deepEqual(differences(both), []);
          const told = (await company.pageNotes(sold.id)).join(' ');
          assert.doesNotMatch(told, /came back|voided/u);
          assert.match(told, /removed or changed its item/u);
          const [a] = both.accounts;
          assert.deepEqual(a!.apart, {
            out: '7',
            billed: '7',
            overBilled: '0',
          });
          assert.equal(a!.overBilled.quantity, '0');
          // Now they do come back: that is said, of the item before.
          await putBack(slip);
          const after = (await company.pageNotes(sold.id)).join(' ');
          assert.match(
            after,
            /Line 1 · the item it named before: 7 billed by button, but only 0 still out, because goods came back/u,
          );
        },
      );
    },
  );
});

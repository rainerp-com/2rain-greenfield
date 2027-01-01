// postgres-suite: postgres-139 (estimate 230 s)
/**
 * BILL-TWICE-1 on PostgreSQL: one delivery is billed once in a company that
 * keeps no stock in its books. Every bill goes the way its page goes: drafted,
 * read, confirmed. A price that differs is no fault and is told before the yes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { BILLED_BEYOND_SOURCE } from '../../packages/canonical-model/src/stock-facts-source.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { readByAPerson } from '../../packages/runtime/src/review-warnings.js';
import { COMPANY } from '../agent/agent-world.js';
import { placedWords } from '../helpers/record-part-pages.js';
import {
  dayOf,
  instantOf,
  T,
  withSupplierCredit,
} from '../helpers/supplier-credit-world.js';

const TEN = { quantity: '10', price: '5', amount: '50' };
const of = (quantity: string, price = '5') => ({
  quantity,
  price,
  amount: String(Number(quantity) * Number(price)),
});

test('BILL-TWICE-1: a company that keeps no stock in its books', async (t) => {
  await withSupplierCredit(
    'bill-twice-out',
    async (w) => {
      const { operation: op } = w;
      const supplier = await w.supplier('ACME');
      let made = 0;
      const came = async (quantity = '10', cost = '5') =>
        w.buy(supplier, await w.item(`WARE-${String((made += 1))}`), [
          { quantity, cost },
        ]);
      const head = physicalNameFor('table', `northstar.app:entity.${T.bill}`);
      const row = async (bill: string) =>
        (
          await w.pool.query<Record<string, unknown>>(
            `SELECT * FROM north_star_module.${head} WHERE record_id=$1`,
            [bill],
          )
        ).rows[0]!;
      const stateOf = async (bill: string) =>
        /_(draft|open|void|settled)$/u.exec(
          Object.values(await row(bill))
            .filter((one) => typeof one === 'string')
            .find((one) => /_state_|state\./u.test(String(one)))! as string,
        )?.[1];
      const numberOf = async (bill: string) =>
        String(
          Object.values(await row(bill)).find((one) =>
            /^[A-Z]+-\d+$/u.test(String(one)),
          ),
        );
      const issue = (bill: string) => w.confirm(bill, op.issueBill);
      /** What the delivery's own page says of its bills; null: nothing. */
      const pageOf = (receipt: string) =>
        w.runtime.entry.run(
          w.manager,
          async (view) =>
            (
              await placedWords(
                {
                  view,
                  engines: w.runtime,
                  company: COMPANY,
                  record: {
                    entityId: `northstar.app:entity.${T.receipt}`,
                    recordId: receipt,
                  },
                },
                BILLED_BEYOND_SOURCE,
              )
            )[BILLED_BEYOND_SOURCE],
        );
      /** An issued bill of other goods is turned to this delivery line by the
       * owner of the test database: no door writes such a pair any more. */
      const planted = async (bill: string, line: string, billed?: string) => {
        const lines = physicalNameFor(
          'table',
          `northstar.app:entity.${T.bill}_lines`,
        );
        const relation = (name: string) =>
          physicalNameFor(
            'column',
            `northstar.app:relation.${T.bill}_lines_${name}/target-record-id`,
          );
        const quantity = physicalNameFor(
          'column',
          `northstar.app:field.${T.bill}_lines_billed`,
        );
        const db = await w.pool.connect();
        try {
          await db.query('SET session_replication_role = replica');
          const { rowCount } = await db.query(
            `UPDATE north_star_module.${lines} SET ${relation('delivery')}=$2, ${quantity}=coalesce($3::numeric,${quantity}) WHERE ${relation('parent')}=$1`,
            [bill, line, billed ?? null],
          );
          assert.equal(rowCount, 1);
          await db.query('RESET session_replication_role');
        } finally {
          db.release();
        }
      };
      const refusedWith = async (bill: string, ...words: RegExp[]) => {
        const said = await issue(bill).then(
          () => 'it was issued',
          (error: unknown) => String((error as Error).message),
        );
        for (const one of words) assert.match(said, one);
        assert.equal(await stateOf(bill), 'draft', said);
        return said;
      };

      await t.test(
        'the same delivery again: refused by name, also at another price and from a draft made before',
        async () => {
          const lot = await came();
          const [first, before] = [
            await w.draftBill(lot, [TEN]),
            await w.draftBill(lot, [TEN]),
          ];
          await issue(first);
          const number = await numberOf(first);
          const said = await refusedWith(
            before,
            /^Line 1 of this bill bills 10 EA of line 1 of Delivery, but nothing of it is left to bill: 10 EA came in; /u,
            new RegExp(`${number} \\(Bill\\) for 10 EA has it already\\.`, 'u'),
            /make it void first.*take the line off this bill/u,
            /Nothing was issued\.$/u,
          );
          assert.ok(said.length <= 600, said);
          await refusedWith(
            await w.draftBill(lot, [of('10', '15')]),
            /nothing of it is left to bill/u,
          );
          await refusedWith(
            await w.draftBill(lot, [of('1')]),
            /bills 1 EA .* nothing of it is left/u,
          );
        },
      );

      await t.test('one bill with the line twice', async () => {
        const lot = await came();
        const bill = await w.draftBill(lot, [TEN, { ...TEN, of: 0 }]);
        await refusedWith(
          bill,
          /^Lines 1 and 2 of this bill bill 20 EA .* only 10 EA of it is left to bill: 10 EA came in\. Bill at most 10 EA here\./u,
        );
        // Two lines that are together what came are no fault.
        await issue(await w.draftBill(lot, [of('4'), { ...of('6'), of: 0 }]));
      });

      await t.test(
        'two halves, the second at another price, which is said before the yes',
        async () => {
          const lot = await came();
          const first = await issue(await w.draftBill(lot, [of('4')]));
          assert.doesNotMatch(first.summary, /received at/u);
          assert.equal(readByAPerson(first), null);
          const second = await issue(await w.draftBill(lot, [of('6', '6')]));
          assert.match(
            readByAPerson(second)?.join(' ') ?? '',
            /received at CAD 5\.00 each, billed at CAD 6\.00/u,
            'BILL-TWICE-1: the program did not stop for a price difference',
          );
          assert.match(
            second.summary,
            /WARE-\d+: 6 EA, received at CAD 5\.00 each, billed at CAD 6\.00, CAD 36\.00 for the line\. The difference is CAD 6\.00 more\./u,
          );
          await refusedWith(
            await w.draftBill(lot, [of('1')]),
            /for 4 EA and .* for 6 EA have it already/u,
          );
        },
      );

      await t.test(
        'a delivery never takes the quantity of another type with the same line ID',
        async () => {
          const first = await came('6');
          const second = await came('4');
          // Two receipts in separate transactions can use the same ID for
          // lines of different types. Plant that pair in the test database.
          const {
            rows: [saved],
          } = await w.pool.query<{
            movement_id: string;
            source_line_entity_id: string;
            source_line_id: string;
          }>(
            `SELECT movement_id, source_line_entity_id, source_line_id
               FROM platform.inventory_movement_facts
              WHERE source_line_id=$1 AND company_id=$2`,
            [second.lines[0], COMPANY],
          );
          assert.ok(saved);
          const relink = async (type: string, line: string) => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
              const changed = await client.query(
                `UPDATE platform.inventory_movement_facts
                   SET source_line_entity_id=$1, source_line_id=$2
                 WHERE movement_id=$3 AND company_id=$4`,
                [type, line, saved.movement_id, COMPANY],
              );
              assert.equal(changed.rowCount, 1);
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };
          await relink('made.here:entity.second_lines', first.lines[0]!);
          try {
            const wrong = await w.draftBill(first, [TEN]);
            await assert.rejects(
              w.review(wrong, op.issueBill),
              /only 6 EA of it is left to bill/u,
              'BILL-TWICE-1: six units borrowed the other four',
            );
            assert.equal(await stateOf(wrong), 'draft');
            await issue(await w.draftBill(first, [of('6')]));
          } finally {
            // Future receipts check the entire history against its source.
            await relink(saved.source_line_entity_id, saved.source_line_id);
          }
        },
      );

      await t.test('more than came', async () => {
        const lot = await came();
        await refusedWith(
          await w.draftBill(lot, [of('12')]),
          /only 10 EA of it is left to bill/u,
          /Goods still to come are billed with their own delivery/u,
        );
      });

      await t.test(
        'two people at one moment: one bill stands, the other is told which',
        async () => {
          const lot = await came();
          const bills = [
            await w.draftBill(lot, [TEN]),
            await w.draftBill(lot, [TEN]),
          ];
          const read = [
            await w.review(bills[0]!, op.issueBill),
            await w.review(bills[1]!, op.issueBill),
          ];
          const said = await Promise.all(
            read.map((one) =>
              w.post(one, op.issueBill).then(
                ({ outcome }) => outcome as string,
                (error: unknown) => String((error as Error).message),
              ),
            ),
          );
          assert.deepEqual(
            [await stateOf(bills[0]!), await stateOf(bills[1]!)].sort(),
            ['draft', 'open'],
            `BILL-TWICE-1 at one moment: ${said.join(' | ')}`,
          );
          const won = (await stateOf(bills[0]!)) === 'open' ? 0 : 1;
          assert.equal(said[won], 'succeeded');
          assert.match(
            said[1 - won]!,
            new RegExp(
              `${await numberOf(bills[won]!)}[^.]* has it already`,
              'u',
            ),
          );
        },
      );

      await t.test('made void and written again', async () => {
        const lot = await came();
        const wrong = await w.draftBill(lot, [of('10', '50')]);
        await issue(wrong);
        const right = await w.draftBill(lot, [TEN]);
        await refusedWith(right, /has it already/u);
        await w.voidIt(T.bill, wrong);
        await issue(right);
        assert.equal(await stateOf(right), 'open');
      });

      await t.test(
        'goods sent back before and after the bill, and the ordinary credit note',
        async () => {
          const lot = await came();
          const back = async (quantity: string) => {
            const sent = await w.draftReturn(lot, [{ quantity }]);
            await w.confirm(sent.id, op.sendBack);
          };
          await back('4');
          await refusedWith(
            await w.draftBill(lot, [TEN]),
            /only 6 EA of it is left to bill: 10 EA came in and 4 EA went back\./u,
          );
          const bill = await w.draftBill(lot, [of('6')]);
          await issue(bill);
          await back('1');
          await w.confirm(await w.plainCredit(supplier, '5'), op.issuePlain);
          await refusedWith(
            await w.draftBill(lot, [of('1')]),
            /10 EA came in and 5 EA went back; .* for 6 EA has it already/u,
          );
          // It is still made void as before, and the rest is billed anew.
          await w.voidIt(T.bill, bill);
          await issue(await w.draftBill(lot, [of('5')]));
        },
      );

      await t.test(
        'a bill that an ordinary credit took off whole: the credit names no goods, and the way on is walked',
        async () => {
          const lot = await came();
          const wrong = await w.draftBill(lot, [TEN]);
          await issue(wrong);
          const credit = await w.plainCredit(supplier, '50');
          await w.confirm(credit, op.issuePlain);
          const use = randomUUID();
          const press = async (does: string, more: ImmutableJsonValue) => {
            const { outcome } = await w.world.invoke(
              `custom_use_agreed_credit_${does}`,
              {
                recordId: credit,
                expectedRevision: await w.revision(T.plain, credit),
                arguments: more,
              } as never,
            );
            assert.equal(outcome, 'succeeded', does);
          };
          await press('create', {
            lines: [{ applicationId: use, target: wrong, amount: '50.00' }],
          });
          assert.equal(await stateOf(wrong), 'settled');
          const right = await w.draftBill(lot, [TEN]);
          await refusedWith(
            right,
            /for 10 EA has it already\. If that bill is wrong, take the payment or credit off it first, then make it void\./u,
          );
          await assert.rejects(w.voidIt(T.bill, wrong), /openItem\.notOpen/u);
          await press('archive', { applicationIds: [use] });
          await w.voidIt(T.plain, credit);
          await w.voidIt(T.bill, wrong);
          await issue(right);
        },
      );

      for (const quantity of ['0', '-10'])
        await t.test(
          `money for a quantity of ${quantity} of goods that are billed`,
          async () => {
            const lot = await came();
            await issue(await w.draftBill(lot, [TEN]));
            await refusedWith(
              await w.draftBill(lot, [{ ...TEN, quantity }]),
              /^Line 1 of this bill names line 1 of Delivery and says no quantity above 0\. Write how much of it is billed/u,
            );
            // An older one takes nothing off the bills of others.
            const other = await came();
            const planned = await w.draftBill(other, [TEN]);
            await issue(planned);
            await planted(planned, lot.lines[0]!, quantity);
            await refusedWith(
              await w.draftBill(lot, [TEN]),
              /nothing of it is left to bill/u,
            );
          },
        );

      await t.test(
        'the price is told from what the line comes to',
        async () => {
          const at = async (quantity: string, price: string, amount: string) =>
            (
              await issue(
                await w.draftBill(await came(), [{ quantity, price, amount }]),
              )
            ).summary;
          assert.match(
            await at('10', '5', '150'),
            /billed at CAD 5\.00, CAD 150\.00 for the line\. The difference is CAD 100\.00 more\./u,
          );
          assert.match(
            await at('6', '6', '30'),
            /billed at CAD 6\.00, CAD 30\.00 for the line\.(?! The difference)/u,
          );
        },
      );

      await t.test('another currency', async () => {
        const lot = await came();
        const usd = { currency: 'USD' };
        const said = await issue(await w.draftBill(lot, [of('10', '4')], usd));
        assert.match(
          said.summary,
          /received at CAD 5\.00 each, billed at USD 4\.00, USD 40\.00 for the line\.(?! The difference)/u,
        );
        await refusedWith(
          await w.draftBill(lot, [TEN]),
          /for 10 EA has it already/u,
        );
      });

      await t.test(
        'nothing came in yet: the bill waits for its goods',
        async () => {
          const item = await w.item('LATER');
          const order = await w.create(
            T.order,
            { name: 'Order', currency: 'CAD' },
            { location: w.location, supplier },
          );
          const asked = await w.create(
            `${T.order}_lines`,
            {
              line_number: '1',
              description: 'Goods',
              ordered: '10',
              unit: 'EA',
              unit_price: '5',
              amount: '50',
            },
            { parent: order, product: item },
          );
          await w.move(T.order, order, 'open');
          const receipt = await w.create(
            T.receipt,
            {
              name: 'Late one',
              currency: 'CAD',
              received_at: instantOf(new Date(Date.now() - 3_600_000)),
            },
            { location: w.location, purchase_order: order },
          );
          const line = await w.create(
            `${T.receipt}_lines`,
            {
              line_number: '1',
              description: 'Goods',
              received: '10',
              unit: 'EA',
              unit_cost: '5',
            },
            {
              parent: receipt,
              product: item,
              stock_location: w.location,
              origin: asked,
            },
          );
          const lot = {
            order,
            orderLines: [asked],
            receipt,
            lines: [line],
            supplierId: supplier,
            itemId: item,
          };
          const bill = await w.draftBill(lot, [TEN]);
          await refusedWith(
            bill,
            /Late one, and none of its goods are here: they were not received yet, or all went back\. Receive the goods first/u,
          );
          await w.move(T.receipt, receipt, 'mark_ready');
          await w.confirm(receipt, op.receive);
          await issue(bill);
        },
      );

      await t.test(
        'another unit: one bill may say it its own way, a second one is not guessed',
        async () => {
          const lot = await came();
          const inBoxes = async () => {
            const bill = await w.create(
              T.bill,
              { name: 'Boxes', currency: 'CAD', document_date: dayOf() },
              { supplier },
            );
            await w.create(
              `${T.bill}_lines`,
              {
                line_number: '1',
                billed: '1',
                unit: 'BOX',
                price: '50',
                amount: '50',
              },
              {
                parent: bill,
                request: lot.orderLines[0]!,
                delivery: lot.lines[0]!,
                product: lot.itemId,
              },
            );
            return bill;
          };
          const said = await issue(await inBoxes());
          assert.match(
            said.summary,
            /1 BOX, received at CAD 5\.00 for one EA, billed at CAD 50\.00 for one BOX, CAD 50\.00 for the line\./u,
          );
          for (const next of [
            await inBoxes(),
            await w.draftBill(lot, [of('1')]),
          ])
            await refusedWith(
              next,
              /another unit than EA.* for 1 BOX has it already\. Write every line of it in EA/u,
            );
        },
      );

      await t.test(
        'billed twice before this rule: it stands, the delivery says so, and one of the two is made void',
        async () => {
          const [lot, other] = [await came(), await came()];
          const [good, again] = [
            await w.draftBill(lot, [TEN]),
            await w.draftBill(other, [TEN]),
          ];
          await issue(good);
          await issue(again);
          assert.equal(await pageOf(lot.receipt), null);
          await planted(again, lot.lines[0]!);
          const page = (await pageOf(lot.receipt))!;
          assert.match(page, /10 EA came in 20 EA /u);
          assert.match(
            page,
            new RegExp(`${await numberOf(good)} \\(Bill\\) for 10 EA`, 'u'),
          );
          assert.match(
            page,
            new RegExp(`${await numberOf(again)} \\(Bill\\) for 10 EA`, 'u'),
          );
          assert.match(page, /More is billed than came in\./u);
          await refusedWith(
            await w.draftBill(lot, [of('1')]),
            / have it already/u,
          );
          assert.deepEqual(
            [await stateOf(good), await stateOf(again)],
            ['open', 'open'],
          );
          await w.voidIt(T.bill, again);
          assert.equal(await pageOf(lot.receipt), null);
        },
      );
    },
    false,
  );
});

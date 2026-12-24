// postgres-suite: postgres-112 (estimate 125 s)
/**
 * QUANTITY-1, review round 1: a line that changed its item after it was billed.
 * What the page says of credits stands once, under the item whose bill they are
 * on, and each way it names is followed to its end: what the customer is
 * charged in the end is what they have, and nothing is left to be said.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { linePositionWords } from '../../apps/web/src/line-position.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { creditTypesOf } from '../../packages/postgres-provider/src/docgen-open-drafts.js';
import { COMPANY } from '../agent/agent-world.js';
import { BILL, NS, ORDER } from '../helpers/taken-billing-fixture.js';
import {
  CREDIT,
  issueCredit,
  withCreditedBills,
} from '../helpers/taken-credit-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BEFORE = 'Line 1 · the item it named before';
const NOW = 'Line 1 · Filter';
const times = (text: string, part: string) => text.split(part).length - 1;

test('QUANTITY-1: every way the page names ends at what is due', async (t) => {
  await withCreditedBills('line-account-advice', async (company) => {
    const {
      runtime,
      positions,
      pool,
      scope,
      table,
      link,
      master,
      stockUp,
      order,
      partBack,
      billedSeven,
      credit,
      confirm,
      voided,
      take,
      press,
      issue,
      billLines,
      shown,
      net,
      ten,
    } = company;
    const filter = await master('item', {
      sku: 'FILTER-1',
      name: 'Filter',
      base_unit: 'EA',
    });
    /** As a lifecycle that leaves its lines open lets a person do. */
    const names = (lineId: string, item: string) =>
      pool.query(
        `UPDATE ${table(`${ORDER}_lines`)} SET revision=revision+1, ${link(`${ORDER}_lines_product`)}=$3 WHERE tenant_id=$1 AND record_id=$2`,
        [scope[0], lineId, item],
      );
    const words = async (id: string) => {
      const [page] = await runtime.entry.run(MANAGER, (view) =>
        positions(view, COMPANY, {
          entityId: `${NS}entity.${ORDER}`,
          recordId: id,
        }),
      );
      return linePositionWords(page!)!;
    };
    /** What the page says of money, without the note about where stock is. */
    const notes = async (id: string) =>
      (await words(id)).notes.filter((n) => !n.startsWith('Stock is out'));
    const give = async (
      bill: string,
      line: string,
      amount: string,
      quantity?: string,
    ) => {
      const id = await credit(bill, line, amount, quantity);
      await confirm(issueCredit, id);
      return id;
    };
    const { item } = await runtime.entry.run(MANAGER, async (view) =>
      creditTypesOf(view.projections.operation.payload).find(
        (type) => type.item.entityId === `${NS}entity.${CREDIT}`,
      )!,
    );
    const numberOf = async (id: string) =>
      (
        await pool.query<{ number: string }>(
          `SELECT ${physicalNameFor('column', item.numberFieldId)} AS number FROM ${table(CREDIT)} WHERE tenant_id=$1 AND record_id=$2`,
          [scope[0], id],
        )
      ).rows[0]!.number;
    const billNumber = async (id: string) =>
      (
        await pool.query<{ number: string }>(
          `SELECT ${company.col(`${BILL}_number`)} AS number FROM ${table(BILL)} WHERE tenant_id=$1 AND record_id=$2`,
          [scope[0], id],
        )
      ).rows[0]!.number;
    /** A bill typed by hand, issued: 5.00 for each piece. */
    const byHand = async (quantity: number) => {
      const amount = String(quantity * 5);
      const { recordId } = await company.world.create(
        BILL,
        { currency: 'CAD' },
        { customer: company.customer },
      );
      await company.world.create(
        `${BILL}_lines`,
        { line_number: '1', item: 'Pumps', amount },
        { parent: recordId },
      );
      await issue(recordId, amount);
    };
    /** Runs one case and tells what it added to the revenue. */
    const charged = async (run: () => Promise<void>) => {
      const before = await net();
      await run();
      return Math.round((await net()) * 100 - before * 100) / 100;
    };
    /** 7 pumps billed, 10.00 given back with no quantity, then a filter is
     * named, and 2 pumps come back. */
    const seven = async (name: string) => {
      const sold = await billedSeven(name);
      const money = await give(sold.bill, sold.billLine, '10');
      await names(sold.lines[0]!, filter);
      await partBack(sold.id, sold.slip, '2');
      return { ...sold, money, number: await numberOf(money) };
    };

    for (const goods of [true, false])
      await t.test(
        `no filter was ever billed; the 10.00 was ${goods ? 'for the pumps' : 'a price reduction'}`,
        async () => {
          assert.equal(
            await charged(async () => {
              const sold = await seven(`Seven ${String(goods)}`);
              const said = await notes(sold.id);
              assert.equal(
                times(said.join('\n'), sold.number),
                1,
                `one credit is advised twice: ${said.join('\n')}`,
              );
              assert.doesNotMatch(
                said.join('\n'),
                /by hand/u,
                'the way out is a credit, and the page says to bill by hand',
              );
              assert.deepEqual(said, [
                `${BEFORE}: 7 billed by button, but only 5 still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one is corrected like this: ${sold.number} took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity.`,
              ]);
              if (goods) {
                await voided(CREDIT, sold.money);
                // Only the void of the bill itself leaves anything to bill.
                assert.deepEqual(await notes(sold.id), [
                  `${BEFORE}: 7 billed by button, but only 5 still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one is corrected by crediting the quantity that came back, or voided. If you void ${await billNumber(sold.bill)} itself, bill the 5 of it still out by hand. The button bills only the item the line names now.`,
                ]);
              }
              await give(sold.bill, sold.billLine, '10', '2');
              assert.deepEqual(
                await notes(sold.id),
                goods
                  ? []
                  : [
                      `${BEFORE}: ${sold.number} took back 10.00 without saying how many, so everything billed there still counts as billed.`,
                    ],
              );
            }),
            goods ? 25 : 15,
          );
        },
      );

    await t.test(
      'the bill itself is voided: the 5 still out are billed by hand, once',
      async () => {
        assert.equal(
          await charged(async () => {
            const sold = await billedSeven('Bill voided');
            await names(sold.lines[0]!, filter);
            await partBack(sold.id, sold.slip, '2');
            const number = await billNumber(sold.bill);
            const way = /If you void (\S+) itself, bill the (\d+) of it/u.exec(
              (await notes(sold.id)).join('\n'),
            );
            assert.deepEqual(way?.slice(1), [number, '5']);
            await voided(BILL, sold.bill);
            await byHand(Number(way![2]));
            assert.deepEqual(await notes(sold.id), []);
          }),
          25,
        );
      },
    );

    await t.test(
      '5 filters were billed too: each bill has its own way',
      async () => {
        assert.equal(
          await charged(async () => {
            const sold = await billedSeven('Both items');
            const money = await give(sold.bill, sold.billLine, '10');
            const number = await numberOf(money);
            await names(sold.lines[0]!, filter);
            await stockUp(filter, '5');
            const slip = await take(sold, '5');
            const { documentId } = await press(sold.id);
            const [line] = await billLines(documentId!);
            await issue(documentId!, '25');
            await partBack(sold.id, sold.slip, '2');
            await partBack(sold.id, slip, '3');
            const said = await notes(sold.id);
            assert.equal(said.length, 2, said.join('\n'));
            assert.ok(said[0]!.startsWith(`${BEFORE}: 7 billed`), said[0]);
            assert.match(said[0]!, new RegExp(`${number} .*credit the 2 by`));
            assert.ok(
              said[1]!.startsWith(
                `${NOW}: 5 EA billed by button, but only 2 EA still out`,
              ),
              said[1],
            );
            assert.ok(
              !said[1]!.includes(number) && !said[1]!.includes('the 2'),
              `a credit of another bill is named beside the filters: ${said[1]!}`,
            );
            await voided(CREDIT, money);
            await give(sold.bill, sold.billLine, '10', '2');
            assert.equal((await notes(sold.id)).length, 1);
            await give(documentId!, line!.id, '15', '3');
            assert.deepEqual(await notes(sold.id), []);
          }),
          // 5 pumps and 2 filters.
          35,
        );
      },
    );

    await t.test(
      '3 more pumps are out on no bill: they do not hide the 2 that came back',
      async () => {
        assert.equal(
          await charged(async () => {
            const sold = await billedSeven('Three more');
            await take(sold, '3');
            await names(sold.lines[0]!, filter);
            await partBack(sold.id, sold.slip, '2');
            const [said, ...rest] = await notes(sold.id);
            assert.deepEqual(rest, []);
            assert.ok(
              said!.startsWith(
                `${BEFORE}: 7 billed by button, but only 5 of them still out, because goods came back.`,
              ),
              `goods on no bill are counted as billed ones: ${said!}`,
            );
            await give(sold.bill, sold.billLine, '10', '2');
            assert.deepEqual(await notes(sold.id), []);
          }),
          25,
        );
      },
    );

    await t.test(
      'credited and kept, and an amount that only stands, are said of the item before',
      async () => {
        const sold = await billedSeven('Kept');
        await give(sold.bill, sold.billLine, '10', '2');
        const money = await give(sold.bill, sold.billLine, '4');
        await names(sold.lines[0]!, filter);
        assert.deepEqual(await notes(sold.id), [
          `${BEFORE}: ${await numberOf(money)} took back 4.00 without saying how many, so everything billed there still counts as billed.`,
          `${BEFORE}: 2 was credited but has not come back: it is still out and billed nowhere, and no button bills it again.`,
        ]);
      },
    );

    await t.test(
      'a draft is pressed again: the pumps still out are to bill by hand',
      async () => {
        const sold = await order('Draft', [ten]);
        const slip = await company.ship(sold.id);
        const { documentId } = await press(sold.id);
        await names(sold.lines[0]!, filter);
        await partBack(sold.id, slip, '2');
        assert.match(
          (await notes(sold.id)).join(),
          /takes all of it off the draft: bill the 5 still out by hand then\./u,
        );
        const pressed = await press(sold.id);
        assert.deepEqual(await shown(documentId!), []);
        assert.match(pressed.notes.join(), /5 EA .*was not billed/u);
      },
    );

    await t.test(
      'the same item: 2 of 7 billed came back and 3 more went out',
      async () => {
        assert.equal(
          await charged(async () => {
            const sold = await billedSeven('Same item');
            await take(sold, '3');
            await partBack(sold.id, sold.slip, '2');
            const said = await notes(sold.id);
            assert.equal(said.length, 1, said.join('\n'));
            assert.match(
              said[0]!,
              /^Line 1 · Sample: 7 EA billed by button, but only 5 EA of them still out, .*No more of this line is billed by button until then\.$/u,
            );
            assert.equal((await words(sold.id)).rows[0]!.cells.at(-1), '3');
            await assert.rejects(press(sold.id), /came back/u);
            await give(sold.bill, sold.billLine, '10', '2');
            assert.deepEqual(await notes(sold.id), []);
            const { documentId } = await press(sold.id);
            await issue(documentId!, '15');
          }),
          // 8 of them.
          40,
        );
      },
    );
  });
});

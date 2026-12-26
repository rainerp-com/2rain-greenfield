// postgres-suite: postgres-679 (estimate 200 s)
/**
 * LINES-MOVE-1 on PostgreSQL, with a credit limit and bills: the record that
 * the lines go into is asked as if they were added there. The customer may owe
 * 1,000.00 and has agreed to 950.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { creditRule, letThroughParts } from '../helpers/credit-limit-design.js';
import { withCreditLimit } from '../helpers/credit-limit-world.js';
import { moveChange } from '../helpers/lines-move-change.js';
import { linesMover } from '../helpers/lines-mover.js';
import { BILL, NS, ORDER } from '../helpers/taken-billing-fixture.js';

test('both records are asked, the limit and the bills too', (t) =>
  withCreditLimit(
    'lines-move-credit',
    async (w) => {
      const { move } = linesMover(
        w.runtime,
        `${NS}operation.${ORDER}_move_${ORDER.replace('custom_', '')}_lines_generate`,
        (id) => w.revision(ORDER, id),
      );
      const agreed = async (customer: string) =>
        (await w.customerPage(customer)).agreed;
      const lines = async (id: string) =>
        (
          await w.world.list(`${NS}query.${ORDER}_lines_list`, {
            parentScope: {
              recordId: id,
              relationId: `${NS}relation.${ORDER}_lines_parent`,
            },
          })
        ).length;

      await t.test(
        '101.25 out of a draft into an agreed order: 1,051.25 is refused',
        async () => {
          const customer = await w.buyer('1000');
          const big = await w.draft('L-1', customer, ['950']);
          assert.equal(await w.move(big.id), 'accepted');
          const small = await w.draft('L-2', customer, ['101.25', '10']);
          assert.match(
            await move(small.id, { lines: [small.lines[0]!], into: big.id }),
            /CAD 51\.25 is over/u,
            'a line went past the credit limit into an agreed order',
          );
          assert.equal(await agreed(customer), '950.00');
          assert.equal(await lines(small.id), 2);
          // 10.00 fits.
          assert.equal(
            await move(small.id, { lines: [small.lines[1]!], into: big.id }),
            'Moved: 1 line to L-1.',
          );
          assert.equal(await agreed(customer), '960.00');
        },
      );
      await t.test(
        'between two agreed orders nothing rises: still 950.00',
        async () => {
          const customer = await w.buyer('950');
          const one = await w.draft('M-1', customer, ['500', '350']);
          const two = await w.draft('M-2', customer, ['100']);
          for (const { id } of [one, two])
            assert.equal(await w.move(id), 'accepted');
          assert.equal(
            await move(one.id, { lines: [one.lines[1]!], into: two.id }),
            'Moved: 1 line to M-2.',
          );
          assert.equal(await agreed(customer), '950.00');
          assert.equal(
            await move(two.id, { lines: [], into: 'back' }),
            'Moved: 1 line to M-1.',
          );
          assert.equal(await agreed(customer), '950.00');
        },
      );
      await t.test('another customer: no', async () => {
        const [a, b] = [await w.buyer('5000'), await w.buyer('5000')];
        const from = await w.draft('N-1', a, ['10', '20']);
        const other = await w.draft('N-3', b, ['10']);
        assert.match(
          await move(from.id, { lines: [from.lines[0]!], into: other.id }),
          /not open for these lines/u,
          'a line went to an order of another customer',
        );
      });
      await t.test('another currency: no', async () => {
        const customer = await w.buyer(null);
        const cad = await w.draft('U-1', customer, ['10', '20']);
        const usd = await w.draft('U-2', customer, ['10'], 'USD');
        assert.match(
          await move(cad.id, { lines: [cad.lines[0]!], into: usd.id }),
          /not open for these lines/u,
          'a line went to an order in another currency',
        );
      });
      await t.test(
        '800.00 of work, 300.00 of it to a second draft bill: no',
        async () => {
          const customer = await w.buyer(null);
          const sold = await w.draft('I-1', customer, ['500', '300']);
          assert.equal(await w.move(sold.id), 'accepted');
          await w.ship(sold.id);
          const { documentId } = await w.press(sold.id);
          const second = await w.world.create(
            BILL,
            { name: 'I-2', currency: 'CAD', document_date: w.today },
            { customer },
          );
          const bills = linesMover(
            w.runtime,
            `${NS}operation.${BILL}_move_${BILL.replace('custom_', '')}_lines_generate`,
            (id) => w.revision(BILL, id),
          );
          const [, smaller] = await w.billLines(documentId!);
          assert.match(
            await bills.move(documentId!, {
              lines: [smaller!.id],
              into: second.recordId,
            }),
            /it is on a bill or a draft of one\. Nothing was moved\./u,
            'a drafted line went to a second bill, to be billed twice',
          );
          await w.issue(documentId!, '800');
        },
      );
      await t.test(
        'on a draft of a bill, billed, or into a billed order: no',
        async () => {
          const customer = await w.buyer(null);
          const sold = await w.draft('B-1', customer, ['60', '40']);
          assert.equal(await w.move(sold.id), 'accepted');
          const free = await w.draft('B-2', customer, ['5']);
          assert.equal(await w.move(free.id), 'accepted');
          await w.ship(sold.id);
          const { documentId } = await w.press(sold.id);
          const choice = { lines: [sold.lines[0]!], into: free.id };
          assert.match(
            await move(sold.id, choice),
            /it is on a bill or a draft of one\. Nothing was moved\./u,
            'a line on a draft of a bill was moved',
          );
          await w.issue(documentId!, '100');
          assert.match(
            await move(sold.id, choice),
            /it is on a bill or a draft of one\. Nothing was moved\./u,
          );
          assert.equal(await lines(free.id), 1);
        },
      );
    },
    [
      ...letThroughParts,
      creditRule(),
      {
        kind: 'extendLifecycle',
        entity: `${NS}entity.${ORDER}`,
        states: [],
        transitions: [],
        editableIn: ['Open'],
      },
      (authored: unknown) =>
        moveChange(
          authored,
          `${NS}entity.${ORDER}`,
          `${NS}relation.${ORDER}_lines_parent`,
        ),
      (authored: unknown) =>
        moveChange(
          authored,
          `${NS}entity.${BILL}`,
          `${NS}relation.${BILL}_lines_parent`,
        ),
    ],
  ));

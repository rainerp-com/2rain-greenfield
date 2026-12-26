// postgres-suite: postgres-598 (estimate 420 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: days credited whole and billed again under a
 * newer version of the price rule, or by a rule moved to the lines of the
 * order, are the same days: the credit is not voided while they stand billed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  CREDIT,
  INVOICE,
  ORDER,
  ORDER_STEPS,
  RULE,
  UNIT,
  rule,
} from '../helpers/credit-frees-rules.js';
import { answering } from '../helpers/credit-frees-world.js';
import {
  field,
  relation,
  when,
  withProofWorld,
} from '../helpers/proof-world.js';

const TWICE = /is billed on issued .+, so it would be billed twice/u;

test('days billed again by a changed rule', { timeout: 900_000 }, (t) =>
  withProofWorld('credit-frees-rules', ORDER_STEPS, async (w) => {
    await w.books();
    const customer = await w.party('Alder');
    const { issued } = answering(w.app.runtime, CREDIT);
    /** 1 to 3 June, on the order and on its one line. */
    const order = async () => {
      const [from, until] = ['2027-06-01T09:00', '2027-06-04T09:00'];
      const id = await w.create(
        ORDER,
        {
          name: 'Three days',
          currency: 'CAD',
          from: when(from),
          until: when(until),
        },
        { customer },
      );
      const line = randomUUID();
      await w.press(`${UNIT}_create`, {
        recordId: line,
        legalEntityId: COMPANY,
        values: {
          [field(`${UNIT}_line_number`)]: '1',
          [field(`${UNIT}_what`)]: 'One',
          [field(`${UNIT}_starts_at`)]: when(from),
          [field(`${UNIT}_ends_at`)]: when(until),
        },
        relations: { [relation(`${UNIT}_parent`)]: id },
      });
      return { id, line };
    };
    type Order = Awaited<ReturnType<typeof order>>;
    const live = async ({ id, line }: Order) => [
      ...(await w.charges(id, INVOICE)),
      ...(await w.charges(line, INVOICE)),
    ];
    const amounts = async (one: Order) =>
      (await live(one)).map((c) => (Number(c.cents) / 100).toFixed(2)).sort();
    const generate = async (one: Order, expected: readonly string[]) => {
      assert.equal(await w.generate(ORDER, one.id), 'succeeded');
      assert.deepEqual(await amounts(one), expected);
    };
    const issue = async (one: Order) => {
      const { invoice } = (await live(one)).at(-1)!;
      assert.equal(await w.issue(INVOICE, invoice, '2027-06-05'), 'succeeded');
      return invoice;
    };
    /** Every line of an invoice, or one, credited whole, "Bill it again". */
    const credit = async (invoice: string, only?: string) => {
      const id = await w.create(
        CREDIT,
        { name: 'Wrong price', currency: 'CAD', document_date: '2027-06-05' },
        { customer, invoice },
      );
      const lines = (await w.linesOf(INVOICE, invoice)).filter(
        ({ recordId }) => !only || recordId === only,
      );
      for (const [k, line] of lines.entries())
        await w.create(
          `${CREDIT}_lines`,
          {
            line_number: String(k + 1),
            amount: String(
              Number(line.values[field(`${INVOICE}_lines_amount`)]),
            ),
          },
          { parent: id, invoice_line: line.recordId },
        );
      await issued(id, 'bill');
      return id;
    };
    const voidCredit = async (id: string) =>
      w.press(`${CREDIT}_action_void`, await w.onRecord(CREDIT, id, {})).then(
        () => 'done',
        (error: Error & { sentence?: string }) =>
          error.sentence ?? error.message,
      );
    const price = async (type: string, values: Record<string, string>) => {
      const holder = await order();
      const id = type === UNIT ? holder.line : holder.id;
      await w.publish(type, id, RULE, values);
    };

    await w.ship([rule(ORDER, '1', 'days')]);
    await w.clock('2027-06-05T20:00');
    await price(ORDER, { price: '90' });
    /** Billed 270.00 under version 1, and issued. */
    const billed = async () => {
      const one = await order();
      await generate(one, ['270.00']);
      return { one, invoice: await issue(one) };
    };
    const [renamed, kept, moved] = [
      await billed(),
      await billed(),
      await billed(),
    ];

    await w.ship([rule(ORDER, '2', 'hire_days')], 'instead');
    await price(ORDER, { price: '80' });
    await t.test(
      'a newer version names its part otherwise: 510.00 never stands for three days',
      async () => {
        const { one, invoice } = renamed;
        const first = await credit(invoice);
        await generate(one, ['240.00']);
        await issue(one);
        const said = await voidCredit(first);
        assert.deepEqual(
          await amounts(one),
          ['240.00'],
          'three days stand on two invoices',
        );
        assert.match(said, TWICE);
      },
    );

    await w.ship([rule(ORDER, '3', 'days', true)], 'instead');
    await price(ORDER, { price: '80', desk: '10' });
    await t.test(
      'a newer version that keeps its part: a fee of its own holds nothing',
      async () => {
        const { one, invoice } = kept;
        const first = await credit(invoice);
        await generate(one, ['10.00', '240.00']);
        const again = await issue(one);
        // The days alone are credited again: the fee stays billed.
        const days = (await live(one)).find((c) => c.component === 'days')!;
        await credit(again, days.line);
        assert.deepEqual(await amounts(one), ['10.00']);
        assert.equal(await voidCredit(first), 'done');
        assert.deepEqual(await amounts(one), ['10.00', '270.00']);
      },
    );

    await w.ship([rule(UNIT, '1', 'unit_days')], 'instead');
    await price(UNIT, { price: '80' });
    await t.test(
      'the rule moved from the order to its lines: the same days, both ways round',
      async () => {
        const { one, invoice } = moved;
        const first = await credit(invoice);
        await generate(one, ['240.00']);
        const again = await issue(one);
        assert.match(
          await voidCredit(first),
          TWICE,
          'days of the order and of its line stand on two invoices',
        );
        const second = await credit(again);
        assert.equal(await voidCredit(first), 'done');
        assert.match(await voidCredit(second), TWICE);
        assert.deepEqual(await amounts(one), ['270.00']);
      },
    );
  }),
);

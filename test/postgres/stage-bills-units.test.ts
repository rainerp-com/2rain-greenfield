// postgres-suite: postgres-681 (estimate 200 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, an order with two pumps: 540.00 of rent was
 * drafted, then 200.00 was agreed for the whole hire. Never 740.00: neither the
 * rent beside the total, nor the rent alone, is issued.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withProofWorld } from '../helpers/proof-world.js';
import { INVOICE, openOrders, ORDER } from '../helpers/several-units.js';
import {
  BILL_EXTRAS,
  EXTRA,
  TOTAL,
  UNITS_TOTAL_STEPS,
} from '../helpers/stage-bills-units.js';

/** The draft holds work that the total stands for (`supplied-line-words.ts`). */
const REFUSED = /openItem\.lineSourceChanged/u;

test('two units and one agreed total', { timeout: 900_000 }, (t) =>
  withProofWorld('stage-bills-units', UNITS_TOTAL_STEPS, async (w) => {
    const s = await openOrders(w);
    let made = 0;
    /** Two pumps for three days, back again: 540.00 on one draft. */
    const hired = async () => {
      // Stock is not recorded backwards: each order goes out after the last.
      const at = (day: number) =>
        `2027-06-${String(day + 7 * made).padStart(2, '0')}T09:00`;
      const [out, back] = [at(2), at(5)];
      await w.clock(at(1));
      made += 1;
      const one = await s.ordered([out, back], [out, back]);
      if (made === 1) await s.prices(one.units[0]!.line);
      await w.clock(out);
      for (const unit of one.units) await unit.out();
      await w.clock(back);
      for (const unit of one.units) await unit.back();
      assert.equal(await s.generate(one.id), 'succeeded');
      const [draft, ...more] = await s.invoicesOf(
        ...one.units.map(({ line }) => line),
      );
      assert.equal(more.length, 0);
      return { ...one, draft: draft!, day: back.slice(0, 10) };
    };
    const agree = (order: string) =>
      w.create(
        EXTRA,
        {
          line_number: '1',
          what: 'The whole hire',
          kind: TOTAL,
          charge: '200',
        },
        { parent: order },
      );
    const issue = (one: { readonly draft: string; readonly day: string }) =>
      w.issue(INVOICE, one.draft, one.day);
    const amounts = async (invoice: string) =>
      (await s.said(invoice)).map((one) => one.split(' = ').at(-1)).sort();

    await t.test('the rent alone is not issued any more', async () => {
      const one = await hired();
      await agree(one.id);
      assert.deepEqual(await amounts(one.draft), ['270.00', '270.00']);
      assert.match(await issue(one), REFUSED);
    });

    await t.test('nor beside the total on one draft', async () => {
      const one = await hired();
      await agree(one.id);
      await w.press(BILL_EXTRAS, await w.onRecord(ORDER, one.id));
      const lines = await amounts(one.draft);
      assert.deepEqual(lines, ['200.00', '270.00', '270.00']);
      assert.match(await issue(one), REFUSED);
      // The way out that the refusal names: remove the draft; the total is then
      // billed by itself, and Generate brings no rent back.
      for (const { recordId } of await w.linesOf(INVOICE, one.draft))
        await w.press(
          `${INVOICE}_lines_archive`,
          await w.onRecord(`${INVOICE}_lines`, recordId),
        );
      await w.press(`${INVOICE}_archive`, await w.onRecord(INVOICE, one.draft));
      assert.notEqual(await s.generate(one.id), 'succeeded');
      const done = await w.press(BILL_EXTRAS, await w.onRecord(ORDER, one.id));
      const { documentId } = done.capabilityResult as unknown as {
        documentId: string;
      };
      assert.notEqual(documentId, one.draft);
      assert.deepEqual(await amounts(documentId), ['200.00']);
      assert.equal(await issue({ ...one, draft: documentId }), 'succeeded');
    });

    await t.test('an order without one is billed as before', async () => {
      const one = await hired();
      assert.equal(await issue(one), 'succeeded');
      assert.deepEqual(await amounts(one.draft), ['270.00', '270.00']);
      assert.equal((await s.cents(one.units[0]!.line)).length, 1);
    });
  }),
);

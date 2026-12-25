// postgres-suite: postgres-480 (estimate 200 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL (design read, D1): a value that may not change
 * is not filled in either. Old lines whose field is empty stand on a drafted
 * and on an issued invoice; they are saved for another reason, and nothing
 * else moves. Where one of the owner's rules refuses what would be filled in,
 * the save does what it did before. After a void the line is filled again.
 *
 * Jobs, their lines and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withProofWorld } from '../helpers/proof-world.js';
import {
  CEILING,
  LINES,
  N,
  RATE,
  SETUP,
  START,
} from '../helpers/starting-billed-steps.js';

test('what stands on an invoice is not filled in', { timeout: 900_000 }, (t) =>
  withProofWorld('starting-billed', SETUP, async (w) => {
    await w.books();
    const client = randomUUID();
    await w.press('custom_client_create', {
      recordId: client,
      values: {
        [`${N}field.custom_client_name`]: 'Acme',
        [`${N}field.custom_client_agreed_rate`]: '85',
      },
      relations: {},
    });
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const job = await w.create(
      'custom_job',
      { name: 'Pump', currency: 'CAD' },
      { client },
    );
    let lines = 0;
    const line = (values: Record<string, unknown> = {}) => {
      lines += 1;
      return w.create(
        LINES,
        {
          line_number: String(lines),
          item: 'Labour',
          done_on: today,
          amount: '150',
          ...values,
        },
        { parent: job, client },
      );
    };
    const bill = async () => {
      const done = await w.press(
        'custom_job_invoice_generate',
        await w.onRecord('custom_job', job),
      );
      return (done.capabilityResult as { documentId: string }).documentId;
    };
    const amounts = async (invoice: string) =>
      (await w.linesOf('custom_invoice', invoice)).map(({ values }) =>
        Number(values[`${N}field.custom_invoice_lines_amount`]),
      );
    const read = async (id: string) => {
      const { values } = await w.world.read(LINES, id);
      const rate = values[RATE];
      return {
        rate: rate === null || rate === undefined ? null : Number(rate),
        amount: Number(values[`${N}field.${LINES}_amount`]),
        note: values[`${N}field.${LINES}_note`],
      };
    };

    const issued = await line();
    const invoice = await bill();
    assert.equal(await w.issue('custom_invoice', invoice, today), 'succeeded');
    const drafted = await line();
    const draft = await bill();
    const free = await line();
    const capped = await line({ highest_rate: '40' });

    await w.ship([START]);
    await w.ship([CEILING]);

    await t.test('saved for another reason, no amount moves', async () => {
      for (const [id, on] of [
        [issued, invoice],
        [drafted, draft],
      ] as const) {
        await w.edit(LINES, id, { note: 'Checked' });
        assert.deepEqual(await read(id), {
          rate: null,
          amount: 150,
          note: 'Checked',
        });
        assert.deepEqual(await amounts(on), [150]);
      }
    });

    await t.test('one on no invoice is filled in', async () => {
      await w.edit(LINES, free, { highest_rate: '90', note: 'Checked' });
      assert.equal((await read(free)).rate, 85);
    });

    await t.test(
      'a rule of the owner refuses the value, not the save',
      async () => {
        await w.edit(LINES, capped, { note: 'Checked' });
        assert.deepEqual(await read(capped), {
          rate: null,
          amount: 150,
          note: 'Checked',
        });
        // Typed by a person it is refused, as before.
        await assert.rejects(
          w.edit(LINES, capped, { agreed_rate: '85' }),
          /above the highest rate/u,
        );
      },
    );

    await t.test('after a void the line is free again', async () => {
      assert.equal(await w.voided('custom_invoice', invoice), 'succeeded');
      await w.edit(LINES, issued, { note: 'Voided', highest_rate: '90' });
      assert.equal((await read(issued)).rate, 85);
    });
  }),
);

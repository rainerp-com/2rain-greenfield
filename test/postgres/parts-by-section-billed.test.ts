// postgres-suite: postgres-609 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: a section without a work order of its own is
 * started, finished and billed, and its margin is its own. It starts because a
 * line for it stands on an open work order, wherever that is.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SECTION_BILL_STEPS,
  SECTION_PRICE,
  sectionWorld,
} from '../helpers/parts-by-section.js';
import { JOB, SECTION, TYPES } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { day, workshop } from '../helpers/proof2-make-world.js';

test('a section on a shared work order is started, finished and billed', (t) =>
  withMakeWorld(
    'parts-by-section-billed',
    SECTION_BILL_STEPS,
    async (company) => {
      const w = await workshop(company);
      await w.enableAll();
      const { project, line, parts } = sectionWorld(w);
      const bracket = await w.item('BRACKET');
      await (await w.buy([[bracket, '10', '7.25']])).receive();
      const p = await project('Stairs');
      const section = async (name: string, agreed: string) => {
        const id = await w.create(
          SECTION,
          { name, currency: 'CAD' },
          { project: p, customer: w.customer },
        );
        const price = await w.create(
          SECTION_PRICE,
          { line_number: '1', what: name, agreed },
          { parent: id },
        );
        return { id, price };
      };
      const frame = await section('Frame', '900');
      const gate = await section('Gate', '600');
      // The one work order names the frame; the gate has none of its own.
      const job = await w.job(
        'W-1',
        [],
        {},
        { project: p, main_section: frame.id },
        false,
      );
      const start = async (id: string) =>
        w.tried(`${SECTION}_action_start_work`, await w.onRecord(SECTION, id));

      await t.test(
        'before its work order is open the gate does not start, and says why',
        async () => {
          assert.match(
            await start(gate.id),
            /MODULE_TRANSITION_GUARD_REFUSED/u,
          );
          await line(job.id, 1, bracket, '3', frame.id);
          await line(job.id, 2, bracket, '1', gate.id);
          assert.match(await start(gate.id), /W-1 .*Draft|Draft/u);
        },
      );
      await t.test(
        'once it is open the gate starts, and a section no line names does not',
        async () => {
          await w.move(JOB, job.id, 'open');
          assert.equal(await start(gate.id), 'succeeded');
          const none = await section('Rail', '100');
          assert.match(
            await start(none.id),
            /MODULE_TRANSITION_GUARD_REFUSED/u,
          );
        },
      );
      await t.test(
        'the gate is finished and billed: 600.00 less its own 7.25 is 592.75',
        async () => {
          await w.take(job.id);
          await w.move(SECTION, gate.id, 'finish');
          const bill = (
            await w.press(`${SECTION}_customer_invoices_generate`, {
              ...(await w.onRecord(SECTION, gate.id)),
              shares: [{ lineId: gate.price, upTo: '100' }],
            })
          ).capabilityResult as { documentId: string };
          await w.edit(TYPES.invoice, bill.documentId, {
            document_date: day(),
          });
          await w.posted(`${TYPES.invoice}_action_issue`, bill.documentId);
          assert.match(
            await w.page(SECTION, gate.id),
            /Parts of its lines All cost Margin CAD 600\.00 0\.00 7\.25 7\.25 592\.75/u,
          );
          assert.deepEqual(await parts(SECTION, frame.id), ['21.75']);
          assert.deepEqual(await parts(JOB, job.id), ['29.00']);
        },
      );
    },
  ));

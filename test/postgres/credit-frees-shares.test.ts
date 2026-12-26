// postgres-suite: postgres-595 (estimate 150 s)
/**
 * CREDIT-FREES-1: 40 % of a phase of 10,000.00 with a deposit of 1,000.00 takes
 * 400.00 of the deposit. Credited whole and billed again, the button proposes
 * the 400.00 a second time and says where it was used before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT, RECEIPT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { PHASE, PROJECT, sharesInitial } from '../helpers/shares-setup.js';

const NS = 'northstar.app:';

test('a share with a deposit, credited whole and billed again', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, customer } = c;
      const project = await b.create(
        PROJECT,
        { name: 'Hall', currency: 'CAD' },
        { customer },
      );
      const phase = await b.create(
        PHASE,
        { line_number: '1', phase: 'Frame', agreed: '10000', deposit: '1000' },
        { parent: project },
      );
      const press = async () => {
        const { capabilityResult } = await b.invoke(
          await b.request(`${PROJECT}_customer_bill_generate`, {
            recordId: project,
            expectedRevision: 1,
            shares: [{ lineId: phase, upTo: '40' }],
          }),
        );
        const made = capabilityResult as {
          documentId: string;
          notes?: readonly string[];
        };
        await b.invoke(
          await b.request(`${BILL}_update`, {
            recordId: made.documentId,
            expectedRevision: (await b.header(BILL, made.documentId)).revision,
            patch: {
              [`${NS}field.${BILL}_document_date`]: b.terms.document_date,
            },
          }),
        );
        return made;
      };
      const lineOf = async (bill: string) =>
        (
          await f.pool.query<{ id: string; deposit: string }>(
            `SELECT line_id::text AS id, share_deposit_minor::text AS deposit
               FROM platform.open_item_supplied_lines WHERE item_id = $1`,
            [bill],
          )
        ).rows[0]!;

      const first = await press();
      assert.doesNotMatch(JSON.stringify(first.notes ?? []), /belonged to/u);
      await b.issue(BILL, first.documentId);
      const receipt = await b.receive(customer, '1000');
      await b.apply(receipt.id, first.documentId, '400');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '600');

      const line = await lineOf(first.documentId);
      const credit = await c.credit({ id: first.documentId }, [
        [line.id, '4000'],
      ]);
      const reviewed = await b.entry.run({}, (view) =>
        b.operationGateway.prepareIssueConfirmation(
          view,
          `${NS}operation.${CREDIT}_action_issue`,
          credit,
          f.company,
          undefined,
          undefined,
          true,
          undefined,
          'bill',
        ),
      );
      await c.confirm(reviewed);

      const again = await press();
      assert.notEqual(again.documentId, first.documentId);
      assert.equal((await lineOf(again.documentId)).deposit, '40000');
      // Both could take 400.00 of the 1,000.00: so the person is told.
      assert.match(
        JSON.stringify(again.notes),
        /400\.00 of the deposit belonged to .+, which was credited and is billed again here\. If it was taken off that bill, it is the customer’s credit now: use that credit on this bill, and do not take it from the deposit a second time\./u,
        'the deposit was proposed twice without a word',
      );
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '600');
    },
    { drafts: true, initial: sharesInitial() },
  );
});

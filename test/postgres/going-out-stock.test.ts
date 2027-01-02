// postgres-suite: postgres-682 (estimate 250 s)
/**
 * GOING-OUT-1 on PostgreSQL: parts leave the shelf for a job only when what was
 * billed is paid. Asked before the slip is confirmed and again when it is: a
 * payment that was taken back in between leaves every part on the shelf. A
 * credit lowers what has to be paid; the bill of another company pays nothing
 * here. Jobs and braces are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { entity, N, relation } from '../helpers/proof-names.js';
import {
  BUILD_STEPS,
  JOB,
  PART,
  PRICE,
  TYPES,
} from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { day, workshop } from '../helpers/proof2-make-world.js';
import { alsoLetsGo, paidRule } from '../helpers/going-out-design.js';
import { recordTables } from '../helpers/sections-tables.js';
import { STEPS } from '../helpers/three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = deriveLineStockIds(entity(PART));
const TAKE = STOCK.issueOperationId.split(':operation.')[1]!;
const DRAFT = STOCK.takeOperationId.split(':operation.')[1]!;
const named = (name: string) => STEPS.find((step) => step.name === name)!;

test('parts leave the shelf when the job is paid', { timeout: 900_000 }, (t) =>
  withMakeWorld(
    'going-out-stock',
    [
      ...BUILD_STEPS,
      named('Customer payments'),
      named('Credit notes'),
      paidRule(JOB, 'Close'),
      // It leads to the stage of the everyday "Open", in which stock leaves.
      {
        name: 'One may be opened unpaid',
        draft: () => ({
          kind: 'extendLifecycle',
          entity: entity(JOB),
          states: [],
          transitions: [{ label: 'Open unpaid', from: 'Draft', to: 'Open' }],
          stock: {
            lines: relation(`${PART}_parent`),
            moves: [
              { action: 'Open', does: 'holds' },
              { action: 'Open unpaid', does: 'holds' },
              { action: 'Close', does: 'releases' },
              { action: 'Cancel', does: 'releases' },
            ],
            takeIn: ['Open'],
          },
        }),
      },
    ],
    async (company) => {
      const w = await workshop(company);
      await w.enableAll();
      const table = await recordTables(w.pool);
      const brace = await w.item('BRACE');
      await (await w.buy([[brace, '20', '7.25']])).receive();

      /** A job of 4 braces, billed at 600.00, and its slip, drafted. */
      const job = async (name: string) => {
        const { id } = await w.job(name, [[brace, '4']]);
        const price = await w.create(
          PRICE,
          { line_number: '1', section: 'All', agreed: '600' },
          { parent: id },
        );
        const { documentId: bill } = (
          await w.press(`${JOB}_customer_invoices_generate`, {
            ...(await w.onRecord(JOB, id)),
            shares: [{ lineId: price, upTo: '100' }],
          })
        ).capabilityResult as { documentId: string };
        const slip = (
          await w.press(DRAFT, {
            recordId: id,
          })
        ).readBack!.recordId;
        return { id, bill, slip };
      };
      const onHand = async () => (await w.shelf(brace)).split(' / ')[0];
      /** The yes to what was read a moment ago. */
      const confirm = (operation: string, seen: Seen) =>
        w.app.runtime.entry
          .run(MANAGER, (view) =>
            w.app.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: N + 'operation.' + operation,
                input: seen.review.input,
                confirmationGrant: seen.grant,
                idempotencyKey: randomUUID(),
              },
              w.app.runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          )
          .then(
            () => 'done',
            (error: Error) => error.message,
          );
      type Seen = Awaited<ReturnType<typeof w.review>>;
      const issue = async (bill: string) => {
        await w.edit(TYPES.invoice, bill, { document_date: day() });
        await w.posted(`${TYPES.invoice}_action_issue`, bill);
      };
      const take = (slip: string) =>
        w.posted(TAKE, slip).then(
          () => 'done',
          (error: Error) => error.message,
        );
      const pay = async (bill: string, amount: string) => {
        const payment = await w.create(
          TYPES.payment,
          { name: 'Transfer', currency: 'CAD', amount, document_date: day() },
          { customer: w.customer },
        );
        await w.posted(`${TYPES.payment}_action_issue`, payment);
        const applicationId = randomUUID();
        await w.press(
          'custom_customer_payment_uses_create',
          await w.onRecord(TYPES.payment, payment, {
            lines: [{ applicationId, target: bill, amount }],
          }),
        );
        return {
          back: async () =>
            w.press(
              'custom_customer_payment_uses_archive',
              await w.onRecord(TYPES.payment, payment, {
                applicationIds: [applicationId],
              }),
            ),
        };
      };

      await t.test(
        'nothing leaves for a draft bill or an open one',
        async () => {
          const one = await job('Gate');
          assert.match(
            await take(one.slip),
            /Gate .*Nothing was taken from stock/u,
          );
          await issue(one.bill);
          assert.match(
            await take(one.slip),
            /Gate is not paid yet: CAD 600\.00 is missing.*Nothing was taken from stock/u,
          );
          assert.equal(await onHand(), '20');
          const paid = await pay(one.bill, '600');
          // Between what was read and the yes.
          const seen = await w.review(TAKE, one.slip);
          assert.ok(seen.grant);
          await paid.back();
          assert.match(
            await confirm(TAKE, seen),
            /CAD 600\.00 is missing.*Nothing was taken from stock/u,
          );
          assert.equal(await onHand(), '20', 'it left unpaid');
          await pay(one.bill, '600');
          assert.equal(await take(one.slip), 'done');
          assert.equal(await onHand(), '16');
        },
      );

      await t.test('a credit of 100.00 leaves 500.00 to pay', async () => {
        const one = await job('Fence');
        await issue(one.bill);
        const [line] = await w.linesOf(TYPES.invoice, one.bill);
        const credit = await w.create(
          TYPES.credit,
          { name: 'Less', currency: 'CAD', document_date: day() },
          { customer: w.customer, invoice: one.bill },
        );
        await w.create(
          `${TYPES.credit}_lines`,
          { line_number: '1', item: 'Less', amount: '100' },
          { parent: credit, invoice_line: line! },
        );
        await w.posted(`${TYPES.credit}_action_issue`, credit);
        assert.equal(
          await w.tried(
            'custom_credit_uses_create',
            await w.onRecord(TYPES.credit, credit, {
              lines: [
                {
                  applicationId: randomUUID(),
                  target: one.bill,
                  amount: '100',
                },
              ],
            }),
          ),
          'succeeded',
        );
        await pay(one.bill, '499.99');
        assert.match(await take(one.slip), /CAD 0\.01 is missing/u);
        await pay(one.bill, '0.01');
        assert.equal(await take(one.slip), 'done');
        assert.equal(await onHand(), '12');
      });

      await t.test(
        'the bill of another company pays nothing here',
        async () => {
          const one = await job('Porch');
          await issue(one.bill);
          await pay(one.bill, '600');
          const bills = table(TYPES.invoice);
          const other = randomUUID();
          const move = async (from: string, to: string) => {
            const client = await w.pool.connect();
            try {
              await client.query('SET session_replication_role = replica');
              const { rowCount } = await client.query(
                `UPDATE ${bills.name} SET legal_entity_id=$2 WHERE record_id=$3 AND legal_entity_id=$1`,
                [from, to, one.bill],
              );
              assert.equal(rowCount, 1);
            } finally {
              await client.query('SET session_replication_role = DEFAULT');
              client.release();
            }
          };
          await move(COMPANY, other);
          // Whose bill it is can no longer be told here, so nothing is said of its money.
          assert.match(
            await take(one.slip),
            /A bill for this record could not be identified\..*Nothing was changed\./u,
          );
          assert.equal(await onHand(), '12');
          await move(other, COMPANY);
          assert.equal(await take(one.slip), 'done');
        },
      );
    },
    alsoLetsGo(JOB, 'Open unpaid'),
  ),
);

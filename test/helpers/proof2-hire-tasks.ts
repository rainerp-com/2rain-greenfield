/**
 * PROOF-2, SCENARIOS-HIRE.md: what the office does with money beside the rent:
 * a fee is written and billed, an invoice issued, credited, paid, and security
 * held and used. Every step is the operation its page confirms.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { outcome, previewPosting } from './billing-drafts-world.js';
import {
  CREDIT,
  FEES,
  type HELD,
  INVOICE,
  KINDED,
  PAYMENT,
  type REFUND,
} from './proof2-hire-money-steps.js';
import {
  N,
  field,
  relation,
  type Json,
  type ProofWorld,
} from './proof-world.js';

/** The button that bills the fees of a hire. */
export const BILL_FEES_OP = `${KINDED.local}_hire_invoice_generate`;

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

export function moneyTasks(w: ProofWorld) {
  let lines = 0;
  /** The evening of that day: nothing is booked on a day to come. */
  const onDay = (day: string) => w.clock(`${day}T20:00`);
  /** A fee written on a hire. */
  const fee = async (
    hire: string,
    name: string,
    quantity: string,
    price: string,
  ) => {
    lines += 1;
    return w.create(
      FEES,
      {
        line_number: String(lines),
        fee: name,
        quantity,
        price,
        amount: String(
          Math.round(Number(quantity) * Number(price) * 100) / 100,
        ),
      },
      { parent: hire },
    );
  };
  /** The live lines the fee button put on invoices for this hire. */
  const billedFees = async (hire: string) => {
    const own = await w.world.list(`${N}query.${FEES}_list`, {
      parentScope: {
        recordId: hire,
        relationId: relation(`${FEES}_parent`),
      },
    });
    const { rows } = await w.pool.query<{ line: string; invoice: string }>(
      `SELECT line_id::text AS line, item_id::text AS invoice
         FROM platform.open_item_supplied_lines
        WHERE released_at IS NULL AND EXISTS (
          SELECT FROM unnest($1::text[]) AS fee WHERE strpos(supply_key, fee) > 0)
        ORDER BY supplied_at, line_id`,
      [own.map(({ recordId }) => recordId)],
    );
    return rows;
  };
  const amountOf = async (type: string, line: string) =>
    Number(
      (await w.world.read(type, line)).values[field(`${type}_amount`)],
    ).toFixed(2);
  /** "Bill fees"; what stands on invoices of it after the press. */
  const press = async (hire: string) => {
    await w.tried(BILL_FEES_OP, await w.onRecord(KINDED.local, hire));
    return Promise.all(
      (await billedFees(hire)).map(({ line }) =>
        amountOf(`${INVOICE}_lines`, line),
      ),
    );
  };
  const balance = async (type: string, id: string) =>
    Number(
      (await w.world.read(type, id)).values[field(`${type}_balance`)],
    ).toFixed(2);
  /** The invoice the fees were last billed on, dated and issued. */
  const issued = async (hire: string, day: string) => {
    await onDay(day);
    const invoice = (await billedFees(hire)).at(-1)!.invoice;
    assert.equal(await w.issue(INVOICE, invoice, day), 'succeeded');
    return invoice;
  };
  /** A document with an amount of its own, or with lines, issued. */
  const issueWith = async (
    type: string,
    id: string,
    total: string,
    line?: string,
    more: Json = {},
  ) => {
    const operation = `${type}_action_issue`;
    const { postingDigest } = await previewPosting(
      w.pool,
      w.world,
      operation,
      id,
    );
    return w.tried(
      operation,
      await w.onRecord(type, id, {
        total: String(Number(total)),
        postingDigest,
        ...(line && {
          lineSetDigest: openItemLineSetDigest([
            {
              recordId: line,
              revision: await w.revision(`${type}_lines`, line),
            },
          ]),
        }),
        ...more,
      }),
    );
  };
  /** Part of a credit or of a payment used on an invoice. */
  const use = async (
    uses: string,
    type: string,
    source: string,
    invoice: string,
    amount: string,
    applicationId: string = randomUUID(),
  ) =>
    w.tried(
      `${uses}_create`,
      await w.onRecord(type, source, {
        lines: [
          {
            applicationId,
            target: invoice,
            amount: String(Number(amount)),
          },
        ],
      }),
    );
  /** A credit note that takes back so much of an invoice's first line, issued
   * and used on that invoice. */
  const credit = async (
    customer: string,
    invoice: string,
    amount: string,
    day: string,
    apply = true,
    /** CREDIT-FREES-1: what a person answers; none leaves it billed. */
    again?: 'bill',
  ) => {
    await onDay(day);
    const [line] = await w.linesOf(INVOICE, invoice);
    const id = await w.create(
      CREDIT,
      { name: 'Too much', currency: 'CAD', document_date: day },
      { customer, invoice },
    );
    const own = await w.create(
      `${CREDIT}_lines`,
      { line_number: '1', amount: String(Number(amount)) },
      { parent: id, invoice_line: line!.recordId },
    );
    const said = await issueWith(
      CREDIT,
      id,
      amount,
      own,
      again && { again, dueLines: [line!.recordId] },
    );
    assert.equal(said, 'succeeded');
    if (apply)
      assert.equal(
        await use('custom_credit_uses', CREDIT, id, invoice, amount),
        'succeeded',
      );
    return id;
  };
  /** Money of a customer that arrived, issued. */
  const paid = async (customer: string, amount: string, day: string) => {
    await onDay(day);
    const id = await w.create(
      PAYMENT,
      {
        name: 'Payment',
        currency: 'CAD',
        amount: String(Number(amount)),
        document_date: day,
      },
      { customer },
    );
    assert.equal(await issueWith(PAYMENT, id, amount), 'succeeded');
    return id;
  };
  /** A payment held as security for a hire, or given back. */
  const out = async (
    type: typeof HELD | typeof REFUND,
    customer: string,
    payment: string,
    amount: string,
    day: string,
    hire?: string,
  ) => {
    await onDay(day);
    const id = await w.create(
      type,
      {
        name: 'Security',
        currency: 'CAD',
        amount: String(Number(amount)),
        document_date: day,
      },
      { customer, ...(hire && { held_for: hire }) },
    );
    const operationId = `${N}operation.${type}_action_issue`;
    const { entry, operationGateway, operationMediation } = w.world.runtime;
    const applicationId = randomUUID();
    // Its review names the payment it comes out of, and is confirmed as shown.
    const said = await outcome(
      entry.run(MANAGER, async (view) => {
        const { review, grant } =
          await operationGateway.prepareIssueConfirmation(
            view,
            operationId,
            id,
            COMPANY,
            { applicationId, source: payment },
          );
        return operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            idempotencyKey: randomUUID(),
            confirmationGrant: grant,
          },
          operationMediation.issueInvocation(view, 'UI'),
        );
      }),
    );
    return { id, said, applicationId };
  };
  /** Some of a payment taken back from what it was used on. */
  const release = async (uses: string, payment: string, use: string) =>
    w.tried(
      `${uses}_archive`,
      await w.onRecord(PAYMENT, payment, { applicationIds: [use] }),
    );
  return {
    release,
    fee,
    billedFees,
    press,
    balance,
    issued,
    issueWith,
    use,
    credit,
    paid,
    out,
  };
}

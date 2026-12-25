/**
 * CREDIT-FREES-1: the company of `money-asks-world.ts` with credit notes that
 * take back lines of a bill. Jobs are words of this test only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { MONEY_STEPS } from './money-asks-design.js';
import {
  BILL,
  JOB,
  MANAGER,
  said,
  withMoneyWorld,
  type MoneyWorld,
} from './money-asks-world.js';
import { N, ZONE, entity } from './proof-names.js';
import type { Step } from './three-in-one-setup.js';

export const CREDIT = 'custom_credits';
export type Answer = 'ask' | 'bill' | 'notBilled' | undefined;

/** Credit notes by line, in the way Customize's own form drafts them. */
export const CREDITS: Step = {
  name: 'Credits',
  draft: (authored) =>
    draftSettlement(authored, 'Credits', {
      target: entity(BILL),
      applicationLabel: 'Credit uses',
      prefix: 'CN',
      creditRole: CREDIT_INVOICE_LINES as never,
    }),
};
export const CREDIT_STEPS: readonly Step[] = [...MONEY_STEPS, CREDITS];

/** Issue of a credit of this type, with what a person answers. */
export function answering(
  runtime: MoneyWorld['runtime'],
  type: string,
  company = COMPANY,
) {
  const operationId = `${N}operation.${type}_action_issue`;
  const review = (credit: string, answer: Answer) =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        credit,
        company,
        undefined,
        undefined,
        true,
        undefined,
        answer,
      ),
    );
  const confirm = (reviewed: Awaited<ReturnType<typeof review>>) =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  /** The credit issued with this answer; its review's words. */
  const issued = async (credit: string, answer: Answer) => {
    const reviewed = await review(credit, answer);
    const done = await confirm(reviewed);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return reviewed.review.summary;
  };
  return { review, confirm, issued };
}

export function crediting(w: MoneyWorld) {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: ZONE });
  /** A draft credit: so much of these lines of a bill, in their order. */
  const draft = async (
    bill: string,
    takes: Readonly<Record<string, string>>,
    customer = w.customer,
  ) => {
    const credit = await w.create(
      CREDIT,
      { name: 'Taken back', currency: 'CAD', document_date: day },
      { customer, invoice: bill },
    );
    for (const [k, [line, amount]] of Object.entries(takes).entries())
      await w.create(
        `${CREDIT}_lines`,
        { line_number: String(k + 1), amount: String(Number(amount)) },
        { parent: credit, invoice_line: line },
      );
    return credit;
  };
  const { review, confirm, issued } = answering(w.runtime, CREDIT);
  /** The lines of a bill by amount, as "182.00". */
  const lines = async (bill: string) =>
    Object.fromEntries(
      (await w.linesOf(bill)).map(({ recordId, values }) => [
        Number(values[`${N}field.${BILL}_lines_amount`]).toFixed(2),
        recordId,
      ]),
    );
  /** What one press drafts now, by amount; null: nothing new to bill. */
  const pressed = async (id: string, type = JOB) => {
    const done = await w.bill(type, id).catch((error: Error) => {
      if (/Nothing new to bill/u.test(`${error.message}`)) return null;
      throw error;
    });
    return done === null
      ? null
      : { bill: done, amounts: await w.amounts(done) };
  };
  /** The void of a credit: "done", or why not as its page says it. */
  const voidCredit = async (credit: string) =>
    said(
      w.press(
        `${CREDIT}_action_void`,
        await w.onRecord(CREDIT, credit, { reason: 'A mistake' }),
      ),
    );
  return { draft, review, confirm, issued, lines, pressed, voidCredit };
}

export const withCredits = (
  slug: string,
  run: (w: MoneyWorld, c: ReturnType<typeof crediting>) => Promise<void>,
) => withMoneyWorld(slug, (w) => run(w, crediting(w)), CREDIT_STEPS);

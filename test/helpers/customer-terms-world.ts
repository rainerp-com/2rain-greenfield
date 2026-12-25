/**
 * CUSTOMER-TERMS-1: a company that bills its clients from jobs (a "Bill lines"
 * button) and from charges ("Collect billable" on one invoice for a period),
 * and issues as its page does: the review first, then its own yes. The words
 * of the trade are this test's only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { BILLABLE } from './billable-fixture.js';
import { CHARGE, chargeChanges } from './billed-charge-fixture.js';
import type { ProofWorld } from './proof-world.js';
import type { Step } from './three-in-one-setup.js';

export const N = 'northstar.app:';
export const CLIENT = 'custom_client';
export const JOB = 'custom_job';
export const ORDER = 'custom_charge';
export const INVOICE = 'custom_invoice';
export const DUE = 'due_date';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

export const step = (name: string, patch: unknown): Step =>
  ({ name, draft: () => patch }) as Step;
export const billing = () =>
  chargeChanges().map((patch, at) => step(`Billing ${String(at)}`, patch));

/** What a person types on an invoice besides. */
export const typedHeader = () =>
  step('A tax point and a site', {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addField',
        entity: BILLABLE.invoice,
        field: { label: 'Tax point', type: 'date' },
      },
      {
        kind: 'addLink',
        entity: BILLABLE.invoice,
        label: 'Site',
        target: BILLABLE.part,
      },
    ],
  });
/** What the form of "When it is due" sends. */
export const terms = (more: Record<string, unknown> = {}) =>
  step('When it is due', {
    kind: 'declareDueTerms',
    entity: BILLABLE.invoice,
    companyDays: '30',
    orders: [
      `${CHARGE.job} new`,
      `${CHARGE.charge} new`,
      `${CHARGE.chargeJob} new`,
    ],
    ...more,
  });

export interface Reviewed {
  readonly summary: string;
  readonly input: ImmutableJsonValue;
  readonly grant: string;
}
export function office(w: ProofWorld) {
  const operation = (type: string) => `${N}operation.${type}_action_issue`;
  const review = async (invoice: string, type = INVOICE): Promise<Reviewed> => {
    const { review: read, grant } = await w.app.runtime.entry.run(
      MANAGER,
      (view) =>
        w.app.runtime.operationGateway.prepareIssueConfirmation(
          view,
          operation(type),
          invoice,
          COMPANY,
        ),
    );
    return { summary: read.summary, input: read.input, grant };
  };
  const confirm = async (read: Reviewed, type = INVOICE) => {
    const done = await w.app.runtime.entry.run(MANAGER, (view) =>
      w.app.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: operation(type),
          input: read.input,
          idempotencyKey: randomUUID(),
          confirmationGrant: read.grant,
        },
        w.app.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const value = async (type: string, id: string, name: string) =>
    (await w.world.read(type, id)).values[`${N}field.${type}_${name}`] ?? null;
  const document = (done: { readonly capabilityResult?: unknown }) =>
    done.capabilityResult as {
      readonly documentId: string;
      readonly notes?: readonly string[];
    };
  return {
    review,
    confirm,
    value,
    due: (invoice: string) => value(INVOICE, invoice, DUE),
    client: async (name: string, values: Record<string, unknown> = {}) => {
      const recordId = randomUUID();
      await w.press(`${CLIENT}_create`, {
        recordId,
        relations: {},
        values: Object.fromEntries(
          Object.entries({ name, ...values }).map(([key, one]) => [
            `${N}field.${CLIENT}_${key}`,
            one,
          ]),
        ),
      });
      return recordId;
    },
    /** A job with one line, billed by its button. */
    job: async (
      client: string,
      name: string,
      values = {},
      done = '2026-05-20',
    ) => {
      const id = await w.create(
        JOB,
        { name, currency: 'CAD', ...values },
        { client },
      );
      await w.create(
        `${JOB}_lines`,
        { line_number: '1', item: name, done_on: done, amount: '100' },
        { parent: id },
      );
      return id;
    },
    bill: async (job: string) =>
      document(
        await w.press(`${JOB}_invoice_generate`, await w.onRecord(JOB, job)),
      ).documentId,
    /** An approved charge, one of those an invoice collects: what was
     * delivered, for the order (`job`) it belongs to. */
    order: async (
      client: string,
      name: string,
      on: string,
      values = {},
      job?: string,
    ) => {
      const id = await w.create(
        ORDER,
        {
          name,
          currency: 'CAD',
          qty: '1',
          rate: '50',
          charged_on: on,
          ...values,
        },
        { client, ...(job && { job }) },
      );
      await w.move(ORDER, id, 'approve');
      return id;
    },
    invoice: (client: string, name: string, typed = {}, links = {}) =>
      w.create(
        INVOICE,
        {
          name,
          currency: 'CAD',
          period_from: '2026-05-01',
          period_to: '2026-05-31',
          ...typed,
        },
        { client, ...links },
      ),
    collect: async (invoice: string) =>
      document(
        await w.press(
          `${INVOICE}_collect_generate`,
          await w.onRecord(INVOICE, invoice),
        ),
      ),
    /** Dated, read and confirmed; the due date that is stored then. */
    issue: async (invoice: string, day: string) => {
      await w.edit(INVOICE, invoice, { document_date: day });
      const read = await review(invoice);
      await confirm(read);
      return { read, due: await value(INVOICE, invoice, DUE) };
    },
  };
}
/** The sentence of a refusal, wherever it is told. */
export const refusal = async (press: Promise<unknown>): Promise<string> => {
  try {
    await press;
  } catch (error) {
    const said = error as {
      message?: string;
      sentence?: string;
      cause?: { message?: string; sentence?: string };
    };
    return [
      said.sentence,
      said.message,
      said.cause?.sentence,
      said.cause?.message,
    ]
      .filter(Boolean)
      .join(' | ');
  }
  return 'succeeded';
};

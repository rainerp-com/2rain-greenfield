/**
 * CREDIT-LIMIT-2: an owner's order that stops at its customer's credit limit
 * when it is opened, a second action that lets one through with a reason, and a
 * bill for what was taken. Orders and kits are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { CreditLimitRequirement } from '../../packages/customization/src/credit-limit-draft.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { FIGURES_SEEN } from '../../packages/canonical-model/src/credit-limit.js';
import { COMPANY } from '../agent/agent-world.js';
import { NS, ORDER, recorded } from './taken-billing-fixture.js';
import { CREDIT, withCreditedBills } from './taken-credit-world.js';

export const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const LIMIT = `${NS}field.party_credit_limit`;
export const CREDIT_CURRENCY = `${NS}field.party_default_currency`;
export const REASON = `${NS}field.${ORDER}_why_over_the_limit`;
export const OVER = 'Open over the limit';
export const THROUGH = 'open_over_the_limit';

/** The second action and the text its reason stands in. */
export const letThroughParts = [
  {
    kind: 'addField',
    entity: `${NS}entity.${ORDER}`,
    field: { label: 'Why over the limit', type: 'text' },
  },
  {
    kind: 'extendLifecycle',
    entity: `${NS}entity.${ORDER}`,
    states: [],
    transitions: [{ label: OVER, from: 'Draft', to: 'Open' }],
  },
] as const;

export const creditRule = (
  over: Partial<CreditLimitRequirement> = {},
  action = 'Open',
) => ({
  kind: 'guardMove' as const,
  entity: `${NS}entity.${ORDER}`,
  action,
  requires: {
    kind: 'creditLimit' as const,
    customer: `${NS}relation.${ORDER}_customer`,
    limit: LIMIT,
    amount: {
      field: `${NS}field.${ORDER}_lines_charge`,
      lines: `${NS}relation.${ORDER}_lines_parent`,
    },
    agreed: ['Open'],
    letThrough: { action: OVER, reason: REASON },
    ...over,
  },
});
/** The order with the rule, applied to `patches`. */
export const withCreditRule = (
  patches: readonly CustomizationPatch[],
  rule: unknown = creditRule(),
) => {
  let at = { patches: [...patches], authored: undefined as unknown };
  for (const change of [...letThroughParts, rule])
    at = recorded(at.patches, change);
  return at;
};

export async function withCreditLimit(
  name: string,
  run: (company: ReturnType<typeof limited>) => Promise<void>,
  rules: readonly unknown[] = [...letThroughParts, creditRule()],
): Promise<void> {
  await withCreditedBills(name, (company) => run(limited(company)), rules);
}

type Company = Parameters<Parameters<typeof withCreditedBills>[1]>[0];
function limited(company: Company) {
  const { runtime, world, invoke, refusal, revision } = company;
  /** A customer with this limit; null is a limit nobody filled in. */
  const buyer = async (limit: string | null, currency = 'cad') => {
    const recordId = randomUUID();
    await invoke('party_create', {
      recordId,
      values: {
        [`${NS}field.party_number`]: `C-${recordId.slice(0, 8)}`,
        [`${NS}field.party_name`]: 'Account A',
        [`${NS}field.party_contact_summary`]: 'Terms',
        [CREDIT_CURRENCY]: `${NS}option.party_default_currency_${currency}`,
        ...(limit === null ? {} : { [LIMIT]: limit }),
      },
    });
    return recordId;
  };
  const setLimit = async (recordId: string, limit: string | null) =>
    invoke('party_update', {
      recordId,
      expectedRevision: await revision('party', recordId),
      patch: { [LIMIT]: limit },
    });
  /** A draft order with one line for each amount, each one kit of its own. */
  const draft = async (
    title: string,
    customer: string | null,
    amounts: readonly (string | null)[],
    currency = 'CAD',
  ) => {
    const { recordId } = await world.create(
      ORDER,
      { name: title, currency },
      { ...(customer && { customer }), location: company.location },
    );
    const lines: string[] = [];
    for (const [k, amount] of amounts.entries())
      lines.push(
        (
          await world.create(
            `${ORDER}_lines`,
            {
              line_number: String(k + 1),
              description: `Kit ${String(k + 1)}`,
              requested: '1',
              quote: amount ?? '1',
              ...(amount !== null && { charge: amount }),
              batch_size: '1',
            },
            { parent: recordId, product: company.product },
          )
        ).recordId,
      );
    return { id: recordId, lines };
  };
  const move = async (recordId: string, action = 'open') =>
    refusal(
      world.invoke(`${ORDER}_action_${action}`, {
        recordId,
        expectedRevision: await revision(ORDER, recordId),
      }),
    );
  const asked = (recordId: string, action: string) =>
    [`${NS}operation.${ORDER}_action_${action}`, recordId, COMPANY] as const;
  /** What the page of the second action shows, and its one name. */
  const figures = async (recordId: string) =>
    (await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewCreditFigures(
        view,
        ...asked(recordId, THROUGH),
      ),
    ))!;
  /** The second action with the figures its page showed; none, as a press
   * that never saw them. */
  const through = async (recordId: string, seen?: string) =>
    refusal(
      world.invoke(`${ORDER}_action_${THROUGH}`, {
        recordId,
        expectedRevision: await revision(ORDER, recordId),
        ...(seen !== undefined && { [FIGURES_SEEN]: seen }),
      }),
    );
  const giveReason = async (recordId: string) =>
    invoke(`${ORDER}_update`, {
      recordId,
      expectedRevision: await revision(ORDER, recordId),
      patch: { [REASON]: 'The owner agreed on the phone' },
    });
  const stage = async (recordId: string) =>
    String(
      (await world.read(ORDER, recordId)).values[
        `${NS}derived_state_field.machine.${ORDER}`
      ],
    ).split(`${ORDER}_`)[1];
  /** What the review says before the press: a refusal, or the figures. */
  const stop = (recordId: string, action = 'open') =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewMoveStop(
        view,
        ...asked(recordId, action),
      ),
    );
  const shown = (recordId: string, action = 'open') =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewMoveWarnings(
        view,
        ...asked(recordId, action),
      ),
    );
  /** A draft credit note of one bill line, for that bill's own customer. */
  const creditOf = async (
    customer: string,
    bill: string,
    line: string,
    amount: string,
  ) => {
    const { recordId } = await world.create(
      CREDIT,
      {
        name: 'Price put right',
        currency: 'CAD',
        document_date: company.today,
      },
      { customer, invoice: bill },
    );
    await world.create(
      `${CREDIT}_lines`,
      { line_number: '1', amount },
      { parent: recordId, invoice_line: line },
    );
    return recordId;
  };
  /** An order that is open, taken and on an issued bill. */
  const billed = async (title: string, customer: string, amount: string) => {
    const order = await draft(title, customer, [amount]);
    assert.equal(await move(order.id), 'accepted');
    await company.ship(order.id);
    const { documentId } = await company.press(order.id);
    await company.issue(documentId!, String(Number(amount)));
    return { ...order, bill: documentId! };
  };
  return {
    ...company,
    buyer,
    setLimit,
    draft,
    move,
    stage,
    stop,
    shown,
    figures,
    through,
    giveReason,
    billed,
    creditOf,
  };
}

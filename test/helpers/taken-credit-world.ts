/**
 * BILL-TAKEN-1: an order billed by what was taken, with a credit note of its
 * bills that names a quantity, for the two credit test files.
 */
import assert from 'node:assert/strict';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  deriveLineStockIds,
  draftSettlement,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { withPartReturns } from './part-return-design.js';
import {
  BILL,
  NS,
  ORDER,
  recorded,
  takenOrderChange,
} from './taken-billing-fixture.js';
import { withTakenBilling } from './taken-billing-world.js';

export const CREDIT = 'custom_bill_credit';
export const SLIP = deriveLineStockIds(
  `${NS}entity.${ORDER}_lines`,
).slipEntityId.slice(`${NS}entity.`.length);
export const issueCredit = `${NS}operation.${CREDIT}_action_issue`;

type Company = Parameters<Parameters<typeof withTakenBilling>[2]>[0];

export async function withCreditedBills(
  name: string,
  run: (company: ReturnType<typeof credited>) => Promise<void>,
  /** Rules the owner adds afterwards, or how one is drafted. */
  rules: readonly unknown[] = [],
  /** PRICES-HOME-1: the same company on another application, and more. */
  on?: {
    readonly authored: Record<string, unknown>;
    readonly more: readonly CustomizationPatch[];
  },
): Promise<void> {
  const { authored: billed } = recorded([], takenOrderChange());
  let at = recorded(
    [takenOrderChange()],
    draftSettlement(billed, 'Bill credit', {
      target: `${NS}entity.${BILL}`,
      applicationLabel: 'Use bill credit',
      prefix: 'CN',
      creditRole: CREDIT_INVOICE_LINES,
    }),
  );
  for (const rule of rules)
    at = recorded(
      at.patches,
      typeof rule === 'function'
        ? (rule as (authored: unknown) => unknown)(at.authored)
        : rule,
    );
  if (on) {
    const moved = applyCustomizationPatches(
      on.authored,
      [...at.patches, ...on.more],
      undefined,
      true,
    );
    assert.ok(moved.status === 'applied', JSON.stringify(moved).slice(0, 900));
    at = { ...at, authored: moved.authored };
  }
  const design = withPartReturns(
    at.authored as Record<string, unknown>,
    `${NS}entity.${ORDER}_lines`,
    9,
  );
  await withTakenBilling(name, design, (company) => run(credited(company)));
}

function credited(company: Company) {
  const {
    runtime,
    scope,
    world,
    customer,
    today,
    revision,
    invoke,
    order,
    ship,
    press,
    editLine,
    billLines,
    issue,
    revenue,
  } = company;
  const net = async () => Number(await revenue()) / 100;
  const ten = { quantity: '10', price: '5', total: '50', perSlip: '7' };
  /** A draft credit note of one bill line; no quantity where none is given. */
  const credit = async (
    bill: string,
    line: string,
    amount: string,
    quantity?: string,
  ) => {
    const { recordId } = await world.create(
      CREDIT,
      { name: 'Goods back', currency: 'CAD', document_date: today },
      { customer, invoice: bill },
    );
    await world.create(
      `${CREDIT}_lines`,
      { line_number: '1', amount, ...(quantity && { quantity }) },
      { parent: recordId, invoice_line: line },
    );
    return recordId;
  };
  const review = async (id: string) =>
    (
      await runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          runtime.operationGateway.prepareIssueConfirmation(
            view,
            issueCredit,
            id,
            scope[2]!,
          ),
      )
    ).review;
  const voided = async (type: string, recordId: string) =>
    invoke(`${type}_action_void`, {
      recordId,
      expectedRevision: await revision(type, recordId),
      arguments: {},
    });
  /** An order of 10 at 5.00 with 7 taken, billed 35.00 and issued. */
  const billedSeven = async (name: string) => {
    const sold = await order(name, [ten]);
    const slip = await ship(sold.id);
    const { documentId } = await press(sold.id);
    const [line] = await billLines(documentId!);
    await issue(documentId!, '35');
    return { ...sold, slip, bill: documentId!, billLine: line!.id };
  };
  const take = async (sold: { id: string; lines: string[] }, q: string) => {
    await editLine(sold.lines[0]!, { batch_size: q });
    return ship(sold.id);
  };

  return { ...company, net, credit, review, voided, billedSeven, take };
}

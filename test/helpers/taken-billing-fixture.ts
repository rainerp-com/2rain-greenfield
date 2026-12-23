/**
 * BILL-TAKEN-1: an owner's order whose lines take stock, with an invoice that
 * bills what was taken at the line's Quote; drafted by the staff Builder's own
 * constructor. An order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  customizationTargets,
  CustomizationPatchSchema,
  draftDocumentGenerationFromInput,
  draftLineBilling,
  draftLinkedDocument,
  lineBillingKey,
  preparePatchForRecording,
  takenBillingTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';

export const NS = 'northstar.app:';
export const ORDER = 'custom_dispatch_orders';
export const BILL = 'custom_customer_bill';

export const takenInvoice = {
  label: 'Customer bill',
  amountLabel: 'Charge',
  priceLabel: 'Quote',
  prefix: 'CB',
};

/** The Builder's answer for these choices, or null when it refuses them. */
export const draftTakenOrder = (
  invoice: Record<string, unknown> = takenInvoice,
  authored: unknown = firstPartyAuthored,
) =>
  draftLinkedDocument(
    authored,
    `${NS}entity.location`,
    'Dispatch orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTake',
      stockLimitLabel: 'Batch size',
      reference: { label: 'Product', target: `${NS}entity.item` },
      headerReference: { label: 'Customer', target: `${NS}entity.party` },
      columns: [
        { label: 'Quote', format: 'money' },
        { label: 'Charge', format: 'money' },
      ],
      invoice: invoice as never,
    },
  );

export function takenOrderChange(invoice?: Record<string, unknown>) {
  const change = preparePatchForRecording(
    CustomizationPatchSchema.parse(draftTakenOrder(invoice)),
  );
  assert.ok(change.kind === 'changeSet');
  return change;
}

/** The same order type under another name, without an invoice of its own. */
const orderOnly = (label: string, calculated: boolean, authored: unknown) =>
  draftLinkedDocument(authored, `${NS}entity.location`, label, 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    stockLimitLabel: 'Batch size',
    reference: { label: 'Product', target: `${NS}entity.item` },
    headerReference: { label: 'Customer', target: `${NS}entity.party` },
    columns: [
      { label: 'Quote', format: 'money' },
      ...(calculated ? [] : [{ label: 'Charge', format: 'money' as const }]),
    ],
  });

/** Orders whose button was added later, by each way there is to add one. */
export const LISTED = 'custom_listed_orders';
export const ASSISTED = 'custom_assisted_orders';
/** Published before a button had to name the line total. */
export const EARLIER = 'custom_earlier_orders';

/** An optional money column "Charge", in the order's own currency. */
export const chargeField = (order: string) => ({
  kind: 'addField',
  entity: `${NS}entity.${order}_lines`,
  field: {
    label: 'Charge',
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  },
});

/** An optional amount of the line that is always in CAD. */
export const agreedField = (order: string) => ({
  kind: 'addField',
  entity: `${NS}entity.${order}_lines`,
  field: {
    label: 'Agreed total',
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
  },
});

export const percentField = (order: string) => ({
  kind: 'addField',
  entity: `${NS}entity.${order}_lines`,
  field: { label: 'Percent off', type: 'decimal', scale: 2 },
});

/** Charge = Requested x Quote, less Percent off. */
export const chargeLessPercent = (order: string) => {
  const field = (name: string) => `${NS}field.${order}_lines_${name}`;
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${NS}entity.${order}_lines`,
    value: {
      kind: 'derived',
      fieldId: field('charge'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field('requested') },
        right: { kind: 'field', fieldId: field('quote') },
      },
      pricing: { percentOffFieldId: field('percent_off') },
    },
  };
};

/** `change` recorded after `patches`, as a new draft is (or as an old one). */
export function recorded(
  patches: readonly CustomizationPatch[],
  change: unknown,
  asDraft = true,
) {
  const next = [
    ...patches,
    preparePatchForRecording(CustomizationPatchSchema.parse(change)),
  ];
  const result = applyCustomizationPatches(
    firstPartyAuthored,
    next,
    undefined,
    asDraft,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
  return { patches: next, authored: result.authored };
}

/** The listed way to bill what `order` took at its Quote onto the bill. */
export const listedTaken = (authored: unknown, order: string) => {
  const listed = takenBillingTargets(authored).filter(
    (t) =>
      t.source === `${NS}entity.${order}` &&
      t.document === `${NS}entity.${BILL}` &&
      t.amount.endsWith('_quote'),
  );
  assert.equal(listed.length, 1, `one way to bill ${order}`);
  return listed[0]!;
};

/**
 * `base`, then: Listed orders (typed Charge; "Bill lines on an invoice"),
 * Assisted orders (Charge calculated less Percent off; the assistant's draft)
 * and Earlier orders (typed Charge, and an Agreed total that is always in CAD;
 * a stored button without a line total).
 */
export function withOtherRoutes(base: readonly CustomizationPatch[]) {
  let at = { patches: [...base], authored: firstPartyAuthored as unknown };
  const add = (change: (authored: unknown) => unknown, asDraft = true) => {
    at = recorded(at.patches, change(at.authored), asDraft);
  };
  at = recorded(base.slice(0, -1), base.at(-1)!);
  add((authored) => orderOnly('Listed orders', false, authored));
  add((authored) => {
    const target = listedTaken(authored, LISTED);
    return draftLineBilling([target], lineBillingKey(target), 'Bill taken')
      .member;
  });
  add((authored) => orderOnly('Assisted orders', true, authored));
  // A calculated value is optional; a column of the order form never is.
  add(() => percentField(ASSISTED));
  add(() => chargeField(ASSISTED));
  // Its lines read the order's currency, so it is fixed at creation.
  add(() => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${NS}entity.${ASSISTED}`,
    value: { kind: 'createOnly', fieldId: `${NS}field.${ASSISTED}_currency` },
  }));
  add(() => chargeLessPercent(ASSISTED));
  add((authored) =>
    draftDocumentGenerationFromInput(
      customizationTargets(
        normalizeApplicationPackage(authored as never) as never,
      ),
      {
        kind: 'declareDocumentGeneration',
        label: 'Bill taken',
        billMapping: lineBillingKey(listedTaken(authored, ASSISTED)),
      },
    ),
  );
  add((authored) => orderOnly('Earlier orders', false, authored));
  add(() => agreedField(EARLIER));
  add((authored) => {
    const target = listedTaken(authored, EARLIER);
    const { member } = draftLineBilling(
      [target],
      lineBillingKey(target),
      'Bill taken',
      {},
      `${NS}field.${EARLIER}_lines_charge`,
    );
    const lines = { ...(member.target as { lines: object }).lines };
    delete (lines as { total?: string }).total;
    return { ...member, target: { ...member.target, lines } };
  }, false);
  return at;
}

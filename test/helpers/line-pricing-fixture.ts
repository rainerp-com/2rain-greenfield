import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { declareItem } from './open-item-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';

/**
 * BILLING-RULES-REDO-1: two owner-built documents with priced lines, built
 * only from Customize changes: a supplier bill (purchase, payable) and a
 * customer invoice (sale, receivable). Each line computes its amount from
 * quantity x unit price with the three pricing rules. Nothing here is built
 * in; the document names are examples.
 */
export const ns = 'northstar.app:';
export const party = ns + 'entity.party';
export const entity = (local: string) => ns + 'entity.custom_' + local;
export const relation = (local: string) => ns + 'relation.custom_' + local;
export const field = (local: string) => ns + 'field.custom_' + local;
const role = (local: string) => 'northstar.ledger:role.' + local;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};

export type PricedKind = 'priced_bill' | 'priced_invoice' | 'priced_order';
export const PRICED_KINDS: readonly PricedKind[] = [
  'priced_bill',
  'priced_invoice',
];

const linesOf = (record: string) => ({
  kind: 'addLineTable',
  entity: record,
  label: 'Lines',
  fields: [
    { label: 'Item', type: 'text' },
    { label: 'Quantity', type: 'decimal', scale: 3 },
    { label: 'Unit price', ...money },
    { label: 'Percent off', type: 'decimal', scale: 2 },
    { label: 'Amount off', ...money },
    { label: 'No charge', type: 'yesNo' },
    { label: 'Amount', ...money },
  ],
});

/** The document type and its lines (no pricing yet). */
export function pricedDocument(kind: PricedKind) {
  const bill = kind === 'priced_bill';
  const record = entity(kind);
  const account = role(bill ? 'expense' : 'revenue');
  // Fix lane: an order is a document that is neither issued nor posted (no
  // open item, no lifecycle): its priced lines are only ever saved.
  if (kind === 'priced_order')
    return [
      {
        kind: 'addRecordType',
        label: 'Priced order',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ],
      },
      { kind: 'addLink', entity: record, label: 'Account', target: party },
      linesOf(record),
      // Money on its lines reads the order's currency, fixed at creation.
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: record,
        value: { kind: 'createOnly', fieldId: field(`${kind}_currency`) },
      },
    ];
  return [
    {
      kind: 'addRecordType',
      label: bill ? 'Priced bill' : 'Priced invoice',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' },
        { label: 'Document date', type: 'date' },
        ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
          label,
          ...money,
        })),
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: record,
      initial: 'Draft',
      states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
        (label) => ({ label }),
      ),
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    {
      kind: 'addLink',
      entity: record,
      label: 'Account',
      target: party,
      required: true,
    },
    linesOf(record),
    {
      ...declareItem(
        kind,
        'debit',
        {
          lines: {
            relation: relation(kind + '_lines_parent'),
            amountField: field(kind + '_lines_amount'),
          },
        },
        bill ? 'payable' : 'receivable',
      ),
      documentDateField: field(kind + '_document_date'),
      numbering: { prefix: bill ? 'PB' : 'PI' },
    },
    {
      kind: 'declareOpenItemPosting',
      entity: record,
      defaultRoleId: account,
      allowedRoleIds: [account],
    },
  ];
}

const line = (kind: PricedKind, name: string) => field(`${kind}_lines_${name}`);

/** The Customize change that prices a document's lines (all three rules). */
export function pricingChange(
  kind: PricedKind,
  pricing: Record<string, string> = {
    noChargeFieldId: line(kind, 'no_charge'),
    percentOffFieldId: line(kind, 'percent_off'),
    amountOffFieldId: line(kind, 'amount_off'),
  },
) {
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(`${kind}_lines`),
    value: {
      kind: 'derived',
      fieldId: line(kind, 'amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: line(kind, 'quantity') },
        right: { kind: 'field', fieldId: line(kind, 'unit_price') },
      },
      pricing,
    },
  };
}

export const change = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));

/** The owner's changes, in the order Customize records them. */
export function pricedChanges(kinds: readonly PricedKind[] = PRICED_KINDS) {
  return kinds.flatMap((kind) => [
    change({ kind: 'changeSet', patches: pricedDocument(kind) }),
    change(pricingChange(kind)),
  ]);
}

export function pricedAuthored(kinds: readonly PricedKind[] = PRICED_KINDS) {
  const result = applyCustomizationPatches(
    firstPartyAuthored,
    pricedChanges(kinds),
    undefined,
    true,
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return result.authored;
}

// The fixture installs the compiled result with test permissions so the
// gateway can execute it in an empty company.
export function pricedApplication(kinds: readonly PricedKind[] = PRICED_KINDS) {
  const authored = pricedAuthored(kinds);
  return rentalApplication(authored, customPermissionBindings(authored));
}

/**
 * The same documents before the owner prices them: the starting release of
 * the Customize-path test, which drafts, approves and activates
 * `pricingChange` through the Customize service.
 */
export function unpricedApplication(
  kinds: readonly PricedKind[] = PRICED_KINDS,
) {
  const result = applyCustomizationPatches(
    firstPartyAuthored,
    kinds.map((kind) =>
      change({ kind: 'changeSet', patches: pricedDocument(kind) }),
    ),
    undefined,
    true,
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return rentalApplication(
    result.authored,
    customPermissionBindings(result.authored),
  );
}

import assert from 'node:assert/strict';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/document-generation-draft.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { declareItem } from './open-item-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';

const ns = 'northstar.app:';
const party = ns + 'entity.party';
const entity = (local: string) => ns + 'entity.custom_' + local;
const relation = (local: string) => ns + 'relation.custom_' + local;
const field = (local: string) => ns + 'field.custom_' + local;
const role = (local: string) => 'northstar.ledger:role.' + local;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};

function document(bill: boolean) {
  const local = bill ? 'supplier_bill' : 'supplier_payment';
  const label = bill ? 'Supplier bill' : 'Supplier payment';
  const record = entity(local);
  const account = role(bill ? 'expense' : 'cash');
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' },
        { label: 'Document date', type: 'date' },
        ...(!bill ? [{ label: 'Amount', ...money }] : []),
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
    ...(bill
      ? [
          {
            kind: 'addLineTable',
            entity: record,
            label: 'Lines',
            fields: [
              { label: 'Item', type: 'text' },
              { label: 'Amount', ...money },
            ],
          },
        ]
      : []),
    {
      ...declareItem(
        local,
        bill ? 'debit' : 'credit',
        bill
          ? {
              lines: {
                relation: relation(local + '_lines_parent'),
                amountField: field(local + '_lines_amount'),
              },
            }
          : { amountField: field(local + '_amount') },
        'payable',
      ),
      documentDateField: field(local + '_document_date'),
      numbering: { prefix: bill ? 'SB' : 'SP' },
    },
    {
      kind: 'declareOpenItemPosting',
      entity: record,
      defaultRoleId: account,
      allowedRoleIds: [account],
    },
  ];
}

// These are owner declarations. The fixture installs the compiled result
// with test permissions so the gateway can execute it in an empty company.
export function payableApplication() {
  const change = (patch: unknown) =>
    preparePatchForRecording(CustomizationPatchSchema.parse(patch));
  const source = change(
    draftLinkedDocument(
      firstPartyAuthored,
      ns + 'entity.location',
      'Incoming requests',
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Expected',
        columns: [
          { label: 'Unit rate', format: 'exactDecimal' },
          { label: 'Discount', format: 'money' },
          { label: 'Amount', format: 'money' },
        ],
        headerReference: { label: 'Supplier', target: party },
        reference: { label: 'Material', target: ns + 'entity.item' },
        stock: 'supply',
      },
    ),
  );
  const allocation = entity('supplier_allocation');
  const setup = [
    source,
    change({ kind: 'changeSet', patches: document(true) }),
    change({ kind: 'changeSet', patches: document(false) }),
    change({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Supplier allocation',
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text' },
            { label: 'Amount', type: 'decimal', scale: 2 },
          ],
        },
        {
          kind: 'addLink',
          entity: allocation,
          label: 'Payment',
          target: entity('supplier_payment'),
          required: true,
        },
        {
          kind: 'addLink',
          entity: allocation,
          label: 'Bill',
          target: entity('supplier_bill'),
          required: true,
        },
        {
          kind: 'declareOpenItemApplication',
          entity: allocation,
          source: relation('supplier_allocation_payment'),
          target: relation('supplier_allocation_bill'),
          amountField: field('supplier_allocation_amount'),
        },
      ],
    }),
  ];
  const prepare = (chain: typeof setup) => {
    const result = applyCustomizationPatches(
      firstPartyAuthored,
      chain,
      undefined,
      true,
    );
    assert.ok(
      result.status === 'applied',
      JSON.stringify(result.status === 'applied' ? null : result),
    );
    return result.authored;
  };
  const choices = lineBillingTargets(
    normalizeApplicationPackage(prepare(setup)),
  ).filter((t) => t.source === entity('incoming_requests'));
  assert.deepEqual(
    choices.map((t) => [t.document, t.amount]).sort(),
    [
      [entity('supplier_bill'), field('incoming_requests_lines_amount')],
      [entity('supplier_bill'), field('incoming_requests_lines_discount')],
    ],
    'a supply document must be able to draft its amounts onto a payable bill',
  );
  const bill = choices.find(
    (t) => t.amount === field('incoming_requests_lines_amount'),
  )!;
  const { member } = draftLineBilling(
    choices,
    lineBillingKey(bill),
    'Draft supplier bill',
  );
  const authored = prepare([...setup, change(member)]);
  return rentalApplication(authored, customPermissionBindings(authored));
}

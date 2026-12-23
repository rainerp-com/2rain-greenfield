/**
 * BILL-TAKEN-1 beside HOURS-TO-BILL-1: one record ("Jobs") whose lines take
 * stock and whose people clock time, billed by two buttons; and two invoice
 * types, so that the button that bills what was taken can be moved from one to
 * the other. Every change is drafted by the function the Builder's form calls.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  customPermissionBindings,
  draftLineBilling,
  draftLinkedDocument,
  lineBillingKey,
  parseCustomizationPatch,
  preparePatchForRecording,
  takenBillingTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readApp } from './labour-cost-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  BILL,
  JOB,
  SERVICE_INVOICE,
  timeButton,
} from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;

/** The invoice type of the Builder's order form, without its order. */
const invoiceType = (label: string, prefix: string) => (authored: Row) => {
  const drafted = draftLinkedDocument(
    authored,
    entity('location'),
    'Works',
    'exactDecimal',
    {
      linesLabel: 'Work items',
      valueLabel: 'Quantity',
      columns: [{ label: 'Charge', format: 'money' }],
      headerReference: { label: 'Customer', target: entity('party') },
      reference: { label: 'Product', target: entity('item') },
      stock: 'demandAndTake',
      invoice: { label, amountLabel: 'Charge', prefix },
    },
  ) as { patches: readonly { kind: string; label?: string }[] };
  const { patches } = drafted;
  const from = patches.findIndex(
    (p) => p.kind === 'addRecordType' && p.label === label,
  );
  const to = patches.findIndex((p) => p.kind === 'declareDocumentGeneration');
  assert.ok(from > 0 && to > from, 'the order form changed its members');
  return { kind: 'changeSet', patches: patches.slice(from, to) };
};

const STEPS: readonly ((authored: Row) => unknown)[] = [
  invoiceType('Customer bill', 'CB'),
  invoiceType('Service invoice', 'SI'),
  (authored) =>
    draftLinkedDocument(authored, entity('location'), 'Jobs', 'exactDecimal', {
      linesLabel: 'Work lines',
      valueLabel: 'Quantity',
      columns: [
        { label: 'Quote', format: 'money' },
        { label: 'Charge', format: 'money' },
      ],
      headerReference: { label: 'Customer', target: entity('party') },
      reference: { label: 'Product', target: entity('item') },
      stock: 'demandAndTake',
      timeEntries: true,
    }),
  () => ({
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Rate', type: 'decimal', scale: 4 },
  }),
  (authored) =>
    timeButton(authored, JOB, {
      rate: JSON.stringify({ fieldId: `${NS}:field.${JOB}_rate` }),
      rounding: 'exact',
      detail: 'total',
      approvedStates: undefined,
    }),
];

export function takenDraftsApplication() {
  const base = readApp();
  const patches: CustomizationPatch[] = [];
  let authored = base as Row;
  for (const [at, step] of STEPS.entries()) {
    const parsed = parseCustomizationPatch(step(authored));
    assert.ok(
      parsed.status === 'parsed',
      `change ${String(at)}: ${JSON.stringify(parsed).slice(0, 1500)}`,
    );
    patches.push(preparePatchForRecording(parsed.patch));
    const applied = applyCustomizationPatches(base, patches, undefined, true);
    assert.ok(
      applied.status === 'applied',
      `change ${String(at)}: ${JSON.stringify(applied).slice(0, 1500)}`,
    );
    authored = applied.authored as Row;
  }
  authored.package = base.package;
  return {
    authored,
    release: () =>
      rentalApplication(
        authored as never,
        customPermissionBindings(authored as never),
      ),
    /** The one listed button that bills what Jobs took onto `document`. */
    taken: (document: string) => {
      const listed = takenBillingTargets(authored).filter(
        (t) =>
          t.source === entity(JOB) &&
          t.document === entity(document) &&
          t.amount.endsWith('_quote'),
      );
      assert.equal(listed.length, 1, `one way to bill onto ${document}`);
      return draftLineBilling(
        listed,
        lineBillingKey(listed[0]!),
        'Bill what was taken',
      ).member;
    },
  };
}
export { BILL, JOB, SERVICE_INVOICE };

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { draftLinkedDocument } from '../../packages/customization/src/linked-document-draft.js';

type Json = Record<string, unknown>;
export function patch(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
  return parsed.patch;
}

/** A supply plan and an actual-cost receipt against it, as the drafter
 * proposes them, before any entered-unit choice. */
export function pricedReceiptFixture(
  base?: Json,
  options: { enteredUnits?: true } = {},
) {
  const authored =
    base ??
    (JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json);
  const location = 'northstar.app:entity.location';
  const reference = { target: 'northstar.app:entity.item', label: 'Product' };
  const source = patch(
    draftLinkedDocument(authored, location, 'Source requests', 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      reference,
      columns: [{ label: 'Unit', format: 'shortCode' }],
      stock: 'supply',
    }),
  );
  assert.ok(source.kind === 'changeSet');
  const plan = source.patches.at(-1);
  assert.ok(plan?.kind === 'declareItemFlow');
  const setup = applyCustomizationPatches(authored, [source], undefined, true);
  assert.ok(setup.status === 'applied');
  const proposal = draftLinkedDocument(
    setup.authored,
    location,
    'Arrivals',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Arrived',
      reference,
      columns: [],
      headerReference: { target: plan.recordType, label: 'Source' },
      stock: 'receiveAgainstSupplyWithCost',
      ...options,
    },
  );
  assert.ok(proposal);
  const receipt = preparePatchForRecording(patch(proposal));
  assert.ok(receipt.kind === 'changeSet');
  return { authored, setup: setup.authored as Json, source, receipt };
}

const LINE = 'northstar.app:entity.custom_arrivals_lines';
const lineField = (label: string) =>
  'northstar.app:field.custom_arrivals_lines_' +
  label.toLowerCase().replaceAll(' ', '_');
export const ENTERED = {
  line: LINE,
  quantity: lineField('Entered quantity'),
  unit: lineField('Entered unit'),
  unitCost: lineField('Entered unit cost'),
  stockQuantity: lineField('Arrived'),
  stockUnit: lineField('Unit'),
  stockCost: lineField('Unit cost'),
};

/** The same receipt, entered in any unit: the drafted stock unit and unit
 * cost become optional figures the conversion writes. */
export function enteredUnitsReceipt(
  receipt: CustomizationPatch,
  options: { enteredScale?: number; stockCostScale?: number } = {},
) {
  const changed = structuredClone(receipt) as unknown as {
    patches: Json[];
  };
  const table = changed.patches.find((p) => p.kind === 'addLineTable')!;
  const fields = table.fields as Json[];
  for (const f of fields) {
    if (f.label === 'Unit') f.required = false;
    if (f.label === 'Unit cost') {
      f.required = false;
      if (options.stockCostScale !== undefined) {
        f.scale = options.stockCostScale;
        f.precision = 20 + options.stockCostScale;
      }
    }
  }
  fields.push(
    {
      type: 'exactDecimal',
      label: 'Entered quantity',
      required: false,
      precision: 29,
      scale: 9,
    },
    { label: 'Entered unit', type: 'text', required: false },
    {
      type: 'exactDecimal',
      label: 'Entered unit cost',
      required: false,
      precision: 20 + (options.enteredScale ?? 4),
      scale: options.enteredScale ?? 4,
    },
  );
  const lifecycle = changed.patches.find(
    (p) => p.kind === 'declareLifecycle' && p.receiveStock,
  )!;
  (lifecycle.receiveStock as Json).enteredUnits = {
    quantity: ENTERED.quantity,
    unit: ENTERED.unit,
    unitCost: ENTERED.unitCost,
  };
  return patch(changed);
}

/** The plan and the entered-unit receipt applied in one chain, with the
 * permission bindings a compiled release needs. */
export function enteredUnitsApplication() {
  const { authored, source, receipt } = pricedReceiptFixture();
  const applied = applyCustomizationPatches(
    authored,
    [source, enteredUnitsReceipt(receipt)],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return {
    authored: applied.authored as Json,
    bindings: applied.permissionBindings,
  };
}

/** A shipment whose lines take stock, entered in any unit, as the Builder
 * form drafts it. */
export function enteredUnitsShipmentApplication() {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const shipment = draftLinkedDocument(
    authored,
    'northstar.app:entity.location',
    'Shipment',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Shipped',
      reference: { target: 'northstar.app:entity.item', label: 'Product' },
      stock: true,
      enteredUnits: true,
    },
  );
  const applied = applyCustomizationPatches(
    authored,
    [preparePatchForRecording(patch(shipment))],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return {
    authored: applied.authored as Json,
    bindings: applied.permissionBindings,
  };
}

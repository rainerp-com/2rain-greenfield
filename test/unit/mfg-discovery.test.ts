/**
 * GAP DISCOVERY (MFG-AUDIT-1, 2026-12-11): a small manufacturer (a shop that
 * makes steel gates and railings to order and keeps a few stock models) runs
 * bills of materials, sales orders, purchase orders and work orders using ONLY
 * the Customize building blocks plus the built-in Sales and Purchasing
 * modules. Same method as `fab-project-discovery.test.ts` and the
 * distributor audit (`dist-discovery.test.ts` on packet/DIST-AUDIT-1): every
 * step runs through the real parser (`parseCustomizationPatch`) and the real
 * apply path (`applyCustomizationPatches`, publish-time link check on), and
 * each accepted step is compiled IN PROCESS (`compileCustomizationCandidate`;
 * the isolated worker is at its 90 s product limit). A refused step is
 * asserted with its CURRENT exact text, so the packet that closes it flips
 * one assertion here and one row in docs/execution/audits/MFG-GAPS.md.
 *
 * A step that only works as hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it). `has` steps assert what the shipped
 * release contains (entities, operations, surfaces, fields, relations, choice
 * options and top-level declaration blocks). Probes for kinds that do not
 * exist use plausible GENERIC names only to read the parser's "unsupported"
 * answer; they are not designs.
 *
 * Walk: (A) bill of materials, one level then multi-level; (B) sales order;
 * (C) work order from the order or by hand, materials from the BOM x quantity;
 * (D) parts from stock, labour by time clock; (E) completion puts finished
 * goods into stock at a cost; (F) shortage, purchase order, receipt;
 * (G) what posts to the books.
 */
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { draftTimeEntries } from '../../packages/customization/src/time-clock.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  isDrafterKind,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const ent = (local: string) => `${NS}:entity.custom_${local}`;
const fld = (local: string) => `${NS}:field.custom_${local}`;
const rel = (local: string) => `${NS}:relation.custom_${local}`;
const tr = (local: string) => `${NS}:transition.custom_${local}`;
const fp = (kind: 'entity' | 'field' | 'relation', local: string) =>
  `${NS}:${kind}.${local}`;
const PARTY = fp('entity', 'party');
const ITEM = fp('entity', 'item');
const LOCATION = fp('entity', 'location');
const SO = fp('entity', 'sales_order');
const PO = fp('entity', 'purchase_order');
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
const tip = parseCompiledApplication(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
/** Shaped like the worker's attestation; the in-process compile is a test record. */
const IN_PROCESS = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 90_000,
} as const;

type Outcome =
  'accepted' | 'refused' | 'invalid' | 'unsupported' | 'shipped' | 'missing';
type Authored = Record<string, unknown>;
interface Step {
  readonly id: string;
  readonly kind: string;
  /** Patch the owner would make; absent for a `has` step. */
  readonly build?: (
    authored: Authored,
    chain: readonly CustomizationPatch[],
  ) => unknown;
  /** Things the shipped release must contain (IDs without the namespace, or `block:<top-level key>`). */
  readonly has?: readonly string[];
  readonly expect: Outcome;
  /** The exact current refusal / issues / unsupported / missing text ('' when accepted or shipped). */
  readonly text: string;
  /** Whether the AI drafter can propose this step today. */
  readonly drafter: boolean;
  /** The kind is in the drafter registry although this step's variant is not drafted. */
  readonly registered?: boolean;
  /** Apply it to the running tenant (default: yes when accepted and compiled). */
  readonly keep?: boolean;
  /** Compile the chain plus this step: 'compiled', or the exact compile rejection text it must contain. */
  readonly compile?: string;
}

const textName = { label: 'Name', type: 'text', required: true } as const;
const record = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [textName, ...fields],
});
const dec = (label: string, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
  required: true,
});
const addField = (entity: string, field: Record<string, unknown>) => ({
  kind: 'addField',
  entity,
  field,
});
const link = (
  entity: string,
  label: string,
  target: string,
  required = true,
) => ({ kind: 'addLink', entity, label, target, required });
const lifecycle = (entity: string, states: string[], moves: string[][]) => ({
  kind: 'declareLifecycle',
  entity,
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const value = (entity: string, v: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value: v,
});
const f = (fieldId: string) => ({ kind: 'field', fieldId });
const op = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
} as const;
const invoiceState = (s: string) => `${NS}:state.custom_invoice_${s}`;
const lineStock = (
  recordType: string,
  lines: string,
  more: Record<string, unknown>,
) => ({
  kind: 'declareLineStock',
  schemaVersion: 'v6',
  recordType: ent(recordType),
  lines: rel(`${lines}_parent`),
  item: rel(`${lines}_item`),
  ...more,
});

// prettier-ignore
const STEPS: readonly Step[] = [
  // ======== 0. WHAT THE OWNER OPENS FIRST: the built-in modules ========
  { id: 'P01 built-in Sales: sale order with lines, shipment, customer invoice and payment', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.sales_order', 'entity.sales_order_line', 'entity.shipment', 'entity.customer_invoice', 'entity.customer_payment', 'operation.sales_order_release', 'operation.shipment_post', 'operation.customer_invoice_post', 'surface.sales_order_form'] },
  { id: 'P02 built-in Purchasing: purchase order, goods receipt with a unit cost, supplier bill', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.purchase_order', 'entity.purchase_order_line', 'entity.goods_receipt', 'entity.vendor_bill', 'operation.purchase_order_release', 'operation.goods_receipt_post', 'operation.vendor_bill_post', 'field.goods_receipt_line_unit_cost', 'surface.purchase_order_form', 'surface.goods_receipt_form'] },
  { id: 'P03 built-in stock: on-hand lookup, stock by item, inventory value, buying worklist, item standard cost and reorder point', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.posted_stock_balance', 'surface.inventory_on_hand_lookup', 'surface.item_stock_list', 'surface.inventory_value_list', 'surface.item_buying_list', 'field.item_standard_cost_cad', 'field.item_reorder_point', 'operation.inventory_transaction_post'] },
  { id: 'P04 built-in bill of materials, work order or production under the obvious names', kind: 'has', drafter: false, expect: 'missing',
    text: 'not in the shipped release: entity.bill_of_material, entity.work_order, entity.production_order, operation.work_order_complete, surface.work_order_list',
    has: ['entity.bill_of_material', 'entity.work_order', 'entity.production_order', 'operation.work_order_complete', 'surface.work_order_list'] },
  { id: 'P05 a production receipt kind on the built-in stock transaction, or a cost on its lines', kind: 'has', drafter: false, expect: 'missing',
    text: 'not in the shipped release: option.inventory_transaction_type_production, field.inventory_transaction_line_unit_cost',
    has: ['option.inventory_transaction_type_goods_receipt', 'option.inventory_transaction_type_adjustment', 'option.inventory_transaction_type_production', 'field.inventory_transaction_line_unit_cost'] },
  // ======== A. BILL OF MATERIALS ========
  { id: 'A01 Bill of materials: finished product (Item), batch quantity, Active / Retired, with Components lines (item, quantity per)', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Bill of materials', [{ label: 'Currency', type: 'currency', required: true }, dec('Batch quantity', 3), { label: 'Notes', type: 'longText' }]),
      link(ent('bill_of_materials'), 'Product', ITEM),
      { kind: 'addLineTable', entity: ent('bill_of_materials'), label: 'Components', fields: [{ label: 'Description', type: 'text' }, dec('Quantity per', 3), dec('Unit cost'), { label: 'Line cost', type: 'decimal', scale: 2 }, { label: 'Standard unit cost', type: 'decimal', scale: 2 }, { label: 'Sub-assembly cost', type: 'decimal', scale: 2 }] },
      link(ent('bill_of_materials_lines'), 'Item', ITEM),
      lifecycle(ent('bill_of_materials'), ['Draft', 'Active', 'Retired'], [['Activate', 'Draft', 'Active'], ['Retire', 'Active', 'Retired']]),
    ] }) },
  { id: 'A02 component line cost = quantity per x unit cost; BOM material cost = sum of the lines', kind: 'addDerivedValue (derived + total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      value(ent('bill_of_materials_lines'), { kind: 'derived', fieldId: fld('bill_of_materials_lines_line_cost'), expression: op('multiply', f(fld('bill_of_materials_lines_quantity_per')), f(fld('bill_of_materials_lines_unit_cost'))) }),
      value(ent('bill_of_materials'), { kind: 'total', label: 'Material cost', relationId: rel('bill_of_materials_lines_parent'), operator: 'sum', aggregandFieldId: fld('bill_of_materials_lines_line_cost') }),
    ] }) },
  { id: 'A03 the component unit cost comes from the item\'s standard cost (a computed value reading the linked Item)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'An operand is a decimal, money or quantity field of the same record with a declared currency.', keep: false,
    build: () => value(ent('bill_of_materials_lines'), { kind: 'derived', fieldId: fld('bill_of_materials_lines_standard_unit_cost'), expression: f(fp('field', 'item_standard_cost_cad')) }) },
  { id: 'A04 item: made here or bought (a choice on the built-in item)', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => addField(ITEM, { label: 'Make or buy', type: 'choice', options: ['Make', 'Buy'] }) },
  { id: 'A05 item: its default bill of materials (a link on the built-in item)', kind: 'addLink', drafter: true, expect: 'unsupported', text: 'A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet', keep: false,
    build: () => link(ITEM, 'Default BOM', ent('bill_of_materials'), false) },
  { id: 'A06 multi-level: a component line names the sub-assembly\'s own BOM (an optional link added later to the line table)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => link(ent('bill_of_materials_lines'), 'Sub-assembly BOM', ent('bill_of_materials'), false) },
  { id: 'A07 multi-level cost: a sub-assembly line costs what its own BOM costs (a computed value reading the linked BOM\'s total)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'A stored derived value cannot read a total; compute it as a derived total of the record instead.', keep: false,
    build: () => value(ent('bill_of_materials_lines'), { kind: 'derived', fieldId: fld('bill_of_materials_lines_sub_assembly_cost'), expression: f(fld('bill_of_materials_material_cost')) }) },
  { id: 'A08 multi-level explosion: open every level down to bought parts (a generic "expand through a self link" member)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareLineExpansion".',
    build: () => ({ kind: 'declareLineExpansion', lines: rel('bill_of_materials_lines_parent'), through: rel('bill_of_materials_lines_sub_assembly_bom') }) },
  // ======== B. SALES ORDER ========
  { id: 'B01 built-in sale order: made to order, promised date (fields on its header)', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      addField(SO, { label: 'Made to order', type: 'yesNo' }),
      addField(SO, { label: 'Promised date', type: 'date' }),
    ] }) },
  { id: 'B02 built-in sale order line: which work order makes it (a field on the line)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.sales_order_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
    build: () => addField(fp('entity', 'sales_order_line'), { label: 'Work order number', type: 'text' }) },
  { id: 'B03 a declared Customer order: customer, currency, lines (item, quantity, price), Draft -> Confirmed -> In production -> Shipped', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Customer order', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Promised date', type: 'date' }]),
      link(ent('customer_order'), 'Customer', PARTY),
      { kind: 'addLineTable', entity: ent('customer_order'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Quantity', 3), dec('Unit price'), { label: 'Amount', type: 'decimal', scale: 2 }] },
      link(ent('customer_order_lines'), 'Item', ITEM),
      lifecycle(ent('customer_order'), ['Draft', 'Confirmed', 'In production', 'Shipped', 'Cancelled'], [['Confirm', 'Draft', 'Confirmed'], ['Start production', 'Confirmed', 'In production'], ['Ship', 'In production', 'Shipped'], ['Cancel', 'Draft', 'Cancelled']]),
    ] }) },
  { id: 'B04 order line amount = quantity x unit price; order total', kind: 'addDerivedValue (derived + total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      value(ent('customer_order_lines'), { kind: 'derived', fieldId: fld('customer_order_lines_amount'), expression: op('multiply', f(fld('customer_order_lines_quantity')), f(fld('customer_order_lines_unit_price'))) }),
      value(ent('customer_order'), { kind: 'total', label: 'Order total', relationId: rel('customer_order_lines_parent'), operator: 'sum', aggregandFieldId: fld('customer_order_lines_amount') }),
    ] }) },
  // ======== C. WORK ORDER ========
  { id: 'C01 Work order by hand: product (Item), BOM, quantity to make, warehouse, customer order, Planned -> Released -> In progress -> Completed, with Materials lines', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Work order', [{ label: 'Currency', type: 'currency', required: true }, dec('Quantity to make', 3), { label: 'Hours worked', type: 'decimal', scale: 2 }, { label: 'Labour rate', type: 'decimal', scale: 2 }, { label: 'Labour cost', type: 'decimal', scale: 2 }]),
      link(ent('work_order'), 'Product', ITEM),
      link(ent('work_order'), 'Bill of materials', ent('bill_of_materials'), false),
      link(ent('work_order'), 'Warehouse', LOCATION, false),
      link(ent('work_order'), 'Customer order', ent('customer_order'), false),
      { kind: 'addLineTable', entity: ent('work_order'), label: 'Materials', fields: [{ label: 'Description', type: 'text' }, dec('Quantity per', 3), { label: 'Quantity required', type: 'decimal', scale: 3 }, dec('Unit cost'), { label: 'Line cost', type: 'decimal', scale: 2 }, { label: 'Short by', type: 'decimal', scale: 3 }] },
      link(ent('work_order_lines'), 'Item', ITEM),
      lifecycle(ent('work_order'), ['Planned', 'Released', 'In progress', 'Completed', 'Cancelled'], [['Release', 'Planned', 'Released'], ['Start', 'Released', 'In progress'], ['Complete', 'In progress', 'Completed'], ['Cancel', 'Planned', 'Cancelled']]),
    ] }) },
  { id: 'C02 the built-in sale order raises a work order', kind: 'declareDocumentGeneration', drafter: false, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to raise from.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise work order', source: SO,
      target: { kind: 'create', entity: ent('work_order'), backLink: rel('work_order_customer_order'), header: [] } }) },
  { id: 'C03 the declared Customer order raises a work order (header to header; the quantity to make lives on the order line)', kind: 'declareDocumentGeneration', drafter: false, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Copy a value into Quantity to make: it is required on Work order.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise work order', source: ent('customer_order'),
      target: { kind: 'create', entity: ent('work_order'), backLink: rel('work_order_customer_order'), header: [{ from: fld('customer_order_name'), to: fld('work_order_name') }, { from: fld('customer_order_currency'), to: fld('work_order_currency') }], repeat: 'eachPress' } }) },
  { id: 'C03b one work order per order line: the Customer order LINE raises a work order (product and quantity are on the line)', kind: 'declareDocumentGeneration', drafter: false, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to raise from.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Make this line', source: ent('customer_order_lines'),
      target: { kind: 'create', entity: ent('work_order'), backLink: rel('work_order_customer_order'), header: [{ from: fld('customer_order_lines_description'), to: fld('work_order_name') }, { from: fld('customer_order_lines_quantity'), to: fld('work_order_quantity_to_make') }, { from: rel('customer_order_lines_item'), to: rel('work_order_product') }] } }) },
  { id: 'C04 the BOM raises a work order for one batch, its component lines copied as Materials (one level, not scaled), beside the BOM material cost total', kind: 'declareDocumentGeneration', drafter: false, expect: 'accepted', text: '', compile: 'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum.',
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Make from this BOM', source: ent('bill_of_materials'),
      target: { kind: 'create', entity: ent('work_order'), backLink: rel('work_order_bill_of_materials'), repeat: 'eachPress',
        header: [{ from: fld('bill_of_materials_name'), to: fld('work_order_name') }, { from: fld('bill_of_materials_currency'), to: fld('work_order_currency') }, { from: rel('bill_of_materials_product'), to: rel('work_order_product') }, { from: fld('bill_of_materials_batch_quantity'), to: fld('work_order_quantity_to_make') }],
        lines: { from: rel('bill_of_materials_lines_parent'), to: rel('work_order_lines_parent'), map: [{ from: fld('bill_of_materials_lines_description'), to: fld('work_order_lines_description') }, { from: fld('bill_of_materials_lines_quantity_per'), to: fld('work_order_lines_quantity_per') }, { from: fld('bill_of_materials_lines_unit_cost'), to: fld('work_order_lines_unit_cost') }, { from: rel('bill_of_materials_lines_item'), to: rel('work_order_lines_item') }] } } }) },
  { id: 'C05 material quantity required = quantity per x the work order\'s quantity to make (a line value reading its header)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'An operand is a decimal, money or quantity field of the same record with a declared currency.', keep: false,
    build: () => value(ent('work_order_lines'), { kind: 'derived', fieldId: fld('work_order_lines_quantity_required'), expression: op('multiply', f(fld('work_order_lines_quantity_per')), f(fld('work_order_quantity_to_make'))) }) },
  { id: 'C06 fill the Materials from the chosen BOM, scaled by quantity to make / batch quantity (the X29 line fill, as a Customize member)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareLineFill".',
    build: () => ({ kind: 'declareLineFill', targetEntity: ent('work_order'), targetLines: rel('work_order_lines_parent'), sourceLink: rel('work_order_bill_of_materials'), sourceLines: rel('bill_of_materials_lines_parent'), scale: { targetQuantityField: fld('work_order_quantity_to_make'), sourceBatchField: fld('bill_of_materials_batch_quantity') } }) },
  { id: 'C07 staff approve a work order before it is released (compiles alone; not kept, see D01c)', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'requireApproval', entity: ent('work_order'), action: 'Release' }) },
  { id: 'C08 work order cost, before stock and clock are added: line cost, material cost, labour = hours x rate (typed), unit cost = (materials + labour) / quantity', kind: 'addDerivedValue (derived + total + derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'changeSet', patches: [
      value(ent('work_order_lines'), { kind: 'derived', fieldId: fld('work_order_lines_line_cost'), expression: op('multiply', f(fld('work_order_lines_quantity_per')), f(fld('work_order_lines_unit_cost'))) }),
      value(ent('work_order'), { kind: 'total', label: 'Material cost', relationId: rel('work_order_lines_parent'), operator: 'sum', aggregandFieldId: fld('work_order_lines_line_cost') }),
      value(ent('work_order'), { kind: 'derived', fieldId: fld('work_order_labour_cost'), expression: op('multiply', f(fld('work_order_hours_worked')), f(fld('work_order_labour_rate'))) }),
      value(ent('work_order'), { kind: 'derivedTotal', label: 'Unit cost', expression: { ...op('divide', op('add', { kind: 'value', label: 'Material cost' }, f(fld('work_order_labour_cost'))), f(fld('work_order_quantity_to_make'))), scale: 2 }, scale: 2 }),
    ] }) },
  // ======== D. PARTS FROM STOCK, LABOUR BY TIME CLOCK ========
  { id: 'D01 Start takes the materials from the warehouse on a slip a person confirms, quantity only', kind: 'declareLineStock', drafter: false, expect: 'refused', text: 'CUSTOMIZE_LINE_STOCK_INVALID: Taking stock on a move or per line is coming soon; choose a button for now.', keep: false,
    build: () => lineStock('work_order', 'work_order_lines', { noun: 'materials', quantity: fld('work_order_lines_quantity_required'), location: { on: 'header', link: rel('work_order_warehouse') }, take: { when: 'move', moves: [tr('work_order_start')] }, costing: 'quantityOnly' }) },
  { id: 'D01a the same on a Take button, on a work order that already needs staff approval to Release', kind: 'requireApproval + declareLineStock', drafter: true, expect: 'refused', text: 'CUSTOMIZE_LINE_STOCK_INVALID: Work order\'s lifecycle is also moved by an approval, so stock cannot be kept in step with it. Remove that, or choose another record type.', keep: false,
    build: () => ({ kind: 'changeSet', patches: [{ kind: 'requireApproval', entity: ent('work_order'), action: 'Release' }, lineStock('work_order', 'work_order_lines', { noun: 'materials', quantity: fld('work_order_lines_quantity_required'), location: { on: 'header', link: rel('work_order_warehouse') }, take: { when: 'button' }, costing: 'quantityOnly' })] }) },
  { id: 'D01b the same on a Take button, quantity only', kind: 'declareLineStock', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
    build: () => lineStock('work_order', 'work_order_lines', { noun: 'materials', quantity: fld('work_order_lines_quantity_required'), location: { on: 'header', link: rel('work_order_warehouse') }, take: { when: 'button' }, costing: 'quantityOnly' }) },
  { id: 'D01c staff approval on Release, added AFTER the materials come from stock (the reverse order of D01a; accepted, compiles)', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'requireApproval', entity: ent('work_order'), action: 'Release' }) },
  { id: 'D02 the same, with cost (moving average) so the work order knows what the parts cost', kind: 'declareLineStock', drafter: false, expect: 'refused', text: 'CUSTOMIZE_LINE_STOCK_INVALID: Stock with cost is coming soon; choose quantity only for now.', keep: false,
    build: () => lineStock('work_order', 'work_order_lines', { noun: 'materials', quantity: fld('work_order_lines_quantity_required'), location: { on: 'header', link: rel('work_order_warehouse') }, take: { when: 'button' }, costing: 'withCost' }) },
  { id: 'D03 people clock in and out on a work order (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
    build: (a, chain) => ({ kind: 'changeSet', patches: [...draftTimeEntries(a as never, { entityId: ent('work_order') }, chain)] }) },
  { id: 'D04 hours worked on the work order = the clocked time (a total over its time entries)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addActualHoursTotal".',
    build: () => ({ kind: 'addActualHoursTotal', entity: ent('work_order') }) },
  // ======== E. COMPLETE: finished goods into stock at a cost ========
  { id: 'E01 the same work order cost as C08, now that the work order has a stock slip and a time clock', kind: 'addDerivedValue (derived + total + derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum.', keep: false,
    build: () => ({ kind: 'changeSet', patches: [
      value(ent('work_order_lines'), { kind: 'derived', fieldId: fld('work_order_lines_line_cost'), expression: op('multiply', f(fld('work_order_lines_quantity_per')), f(fld('work_order_lines_unit_cost'))) }),
      value(ent('work_order'), { kind: 'total', label: 'Material cost', relationId: rel('work_order_lines_parent'), operator: 'sum', aggregandFieldId: fld('work_order_lines_line_cost') }),
      value(ent('work_order'), { kind: 'derived', fieldId: fld('work_order_labour_cost'), expression: op('multiply', f(fld('work_order_hours_worked')), f(fld('work_order_labour_rate'))) }),
      value(ent('work_order'), { kind: 'derivedTotal', label: 'Unit cost', expression: { ...op('divide', op('add', { kind: 'value', label: 'Material cost' }, f(fld('work_order_labour_cost'))), f(fld('work_order_quantity_to_make'))), scale: 2 }, scale: 2 }),
    ] }) },
  { id: 'E02 labour cost = hours worked x labour rate, both typed (no total, no clock read)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => value(ent('work_order'), { kind: 'derived', fieldId: fld('work_order_labour_cost'), expression: op('multiply', f(fld('work_order_hours_worked')), f(fld('work_order_labour_rate'))) }) },
  { id: 'E03 Complete puts the finished goods into the warehouse (line stock in the other direction)', kind: 'declareLineStock', drafter: false, expect: 'invalid', text: 'Unrecognized key: "direction"', keep: false,
    build: () => lineStock('work_order', 'work_order_lines', { direction: 'putIn', quantity: fld('work_order_lines_quantity_required'), location: { on: 'header', link: rel('work_order_warehouse') }, take: { when: 'move', moves: [tr('work_order_complete')] }, costing: 'quantityOnly' }) },
  { id: 'E04 Complete receives the product into stock at the work order\'s unit cost (a generic "record puts stock in at a cost" member)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareStockReceipt".',
    build: () => ({ kind: 'declareStockReceipt', recordType: ent('work_order'), item: rel('work_order_product'), quantity: fld('work_order_quantity_to_make'), location: rel('work_order_warehouse'), unitCost: { kind: 'value', label: 'Unit cost' }, when: tr('work_order_complete') }) },
  { id: 'E05 Complete raises a built-in stock transaction (adjustment in) for the product', kind: 'declareDocumentGeneration', drafter: false, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to create.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Receive finished goods', source: ent('work_order'),
      target: { kind: 'create', entity: fp('entity', 'inventory_transaction'), backLink: rel('work_order_product'), header: [] } }) },
  // ======== F. SHORTAGE, PURCHASE ORDER, RECEIPT ========
  { id: 'F01 a material line shows what is short: required - on hand (a computed value reading the stock balance)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'An operand is a decimal, money or quantity field of the same record with a declared currency.', keep: false,
    build: () => value(ent('work_order_lines'), { kind: 'derived', fieldId: fld('work_order_lines_short_by'), expression: op('subtract', f(fld('work_order_lines_quantity_required')), f(fp('field', 'posted_stock_balance_posted_quantity'))) }) },
  { id: 'F02 released work orders count as demand for their materials (reserve stock or feed the buying worklist)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareLineDemand".',
    build: () => ({ kind: 'declareLineDemand', recordType: ent('work_order'), lines: rel('work_order_lines_parent'), item: rel('work_order_lines_item'), quantity: fld('work_order_lines_quantity_required') }) },
  { id: 'F03 the work order raises a built-in purchase order for its materials', kind: 'declareDocumentGeneration', drafter: false, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to create.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Buy materials', source: ent('work_order'),
      target: { kind: 'create', entity: PO, backLink: rel('work_order_product'), header: [] } }) },
  { id: 'F04 the built-in purchase order says which work order it buys for (a link on it)', kind: 'addLink', drafter: true, expect: 'unsupported', text: 'A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet', keep: false,
    build: () => link(PO, 'Work order', ent('work_order'), false) },
  { id: 'F05 the built-in purchase order: a work order number (a text field on its header)', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => addField(PO, { label: 'For work order', type: 'text' }) },
  { id: 'F06 a declared Material request: supplier, warehouse, work order, lines (item, quantity, cost), Draft -> Ordered -> Received', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Material request', [{ label: 'Currency', type: 'currency', required: true }]),
      link(ent('material_request'), 'Supplier', PARTY, false),
      link(ent('material_request'), 'Warehouse', LOCATION),
      link(ent('material_request'), 'Work order', ent('work_order'), false),
      { kind: 'addLineTable', entity: ent('material_request'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Quantity', 3), dec('Unit cost')] },
      link(ent('material_request_lines'), 'Item', ITEM),
      lifecycle(ent('material_request'), ['Draft', 'Ordered', 'Received'], [['Order', 'Draft', 'Ordered'], ['Receive', 'Ordered', 'Received']]),
    ] }) },
  { id: 'F07 the work order raises the Material request with its material lines copied (all lines, not only the short ones)', kind: 'declareDocumentGeneration', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Request materials', source: ent('work_order'),
      target: { kind: 'create', entity: ent('material_request'), backLink: rel('material_request_work_order'), repeat: 'eachPress',
        header: [{ from: fld('work_order_name'), to: fld('material_request_name') }, { from: fld('work_order_currency'), to: fld('material_request_currency') }, { from: rel('work_order_warehouse'), to: rel('material_request_warehouse') }],
        lines: { from: rel('work_order_lines_parent'), to: rel('material_request_lines_parent'), map: [{ from: fld('work_order_lines_description'), to: fld('material_request_lines_description') }, { from: fld('work_order_lines_quantity_required'), to: fld('material_request_lines_quantity') }, { from: fld('work_order_lines_unit_cost'), to: fld('material_request_lines_unit_cost') }, { from: rel('work_order_lines_item'), to: rel('material_request_lines_item') }] } } }) },
  { id: 'F08 receiving the declared Material request puts the goods into stock (line stock in the other direction)', kind: 'declareLineStock', drafter: false, expect: 'invalid', text: 'Unrecognized key: "direction"', keep: false,
    build: () => lineStock('material_request', 'material_request_lines', { direction: 'putIn', quantity: fld('material_request_lines_quantity'), location: { on: 'header', link: rel('material_request_warehouse') }, take: { when: 'move', moves: [tr('material_request_receive')] }, costing: 'quantityOnly' }) },
  // ======== G. THE MONEY SIDE ========
  { id: 'G01 the built-in Sales and Purchasing documents declare an open item, document tax or posting rule (what makes a document post to the books)', kind: 'has', drafter: false, expect: 'missing',
    text: 'not in the shipped release: block:openItems, block:openItemPostings, block:documentTaxes, block:documentPostings',
    has: ['block:openItems', 'block:openItemPostings', 'block:documentTaxes', 'block:documentPostings'] },
  { id: 'G02 a declared Invoice record type (customer, currency, number, date, money totals, lines)', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Invoice', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))]),
      lifecycle(ent('invoice'), ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
      { kind: 'addLineTable', entity: ent('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...money }] },
      link(ent('invoice'), 'Customer', PARTY),
      link(ent('invoice'), 'Customer order', ent('customer_order'), false),
    ] }) },
  { id: 'G03 the Invoice is a receivable open item and posts to the ledger (revenue)', kind: 'declareOpenItem + declareOpenItemPosting', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      { kind: 'declareOpenItem', entity: ent('invoice'), direction: 'receivable', side: 'debit', counterparty: rel('invoice_customer'), currencyField: fld('invoice_currency'), numberField: fld('invoice_number'), documentDateField: fld('invoice_document_date'), subtotalField: fld('invoice_subtotal'), totalField: fld('invoice_total'), appliedField: fld('invoice_applied'), balanceField: fld('invoice_balance'), lines: { relation: rel('invoice_lines_parent'), amountField: fld('invoice_lines_amount') }, states: { draft: invoiceState('draft'), open: invoiceState('open'), partiallySettled: invoiceState('partially_settled'), settled: invoiceState('settled'), void: invoiceState('void') }, issue: tr('invoice_issue'), void: tr('invoice_void'), numbering: { prefix: 'INV' } },
      { kind: 'declareOpenItemPosting', entity: ent('invoice'), defaultRoleId: 'northstar.ledger:role.revenue', allowedRoleIds: ['northstar.ledger:role.revenue'], lineChoosesAccount: false },
    ] }) },
  { id: 'G04 the Customer order bills its lines onto that Invoice (declareDocumentGeneration bill)', kind: 'declareDocumentGeneration', drafter: false, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Billing lines onto an invoice is not available yet; a later version adds it.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Bill order', source: ent('customer_order'),
      target: { kind: 'bill', document: ent('invoice'), counterparty: rel('customer_order_customer'), currency: { fieldId: fld('customer_order_currency') },
        lines: { kind: 'relation', relation: rel('customer_order_lines_parent'), amount: fld('customer_order_lines_amount') }, earned: { kind: 'pressDay' } } }) },
  { id: 'G05 a manual journal line can be tagged to a work order (cost object), e.g. to move labour or overhead by hand', kind: 'declareJournalCostObject', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'declareJournalCostObject', operationId: `${NS}:operation.bookkeeping_draft_post`, entityId: ent('work_order'), scope: 'line', relationId: rel('journal_work_order') }) },
  { id: 'G06 stock moved by the work order (parts out, product in) posts inventory, work in progress and cost of goods to the books', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareStockPosting".',
    build: () => ({ kind: 'declareStockPosting', recordType: ent('work_order'), assetRole: 'northstar.ledger:role.inventory_asset', counterRole: 'northstar.ledger:role.work_in_progress' }) },
];

const refusalText = (r: { code: string; message: string }) =>
  `${r.code}: ${r.message}`;

function shippedPool(): Set<string> {
  const pool = new Set<string>();
  for (const key of [
    'entities',
    'operations',
    'surfaces',
    'fields',
    'relations',
  ])
    for (const row of base[key] as Authored[]) {
      for (const v of Object.values(row))
        if (typeof v === 'string' && v.startsWith(`${NS}:`)) pool.add(v);
      const options = (row.fieldType as Authored | undefined)?.options;
      if (Array.isArray(options))
        for (const o of options as Authored[])
          if (typeof o.optionId === 'string') pool.add(o.optionId);
    }
  for (const [key, v] of Object.entries(base))
    if (Array.isArray(v) && v.length > 0) pool.add(`${NS}:block:${key}`);
  return pool;
}
const POOL = shippedPool();

function run(
  step: Step,
  authored: Authored,
  chain: readonly CustomizationPatch[],
) {
  if (step.has) {
    const missing = step.has.filter((id) => !POOL.has(`${NS}:${id}`));
    return missing.length
      ? {
          outcome: 'missing' as Outcome,
          text: `not in the shipped release: ${missing.join(', ')}`,
        }
      : { outcome: 'shipped' as Outcome, text: '' };
  }
  const input = step.build!(authored, chain);
  const parsed = parseCustomizationPatch(input);
  if (parsed.status === 'unsupported')
    return { outcome: 'unsupported' as Outcome, text: parsed.message };
  if (parsed.status === 'invalid')
    return { outcome: 'invalid' as Outcome, text: parsed.issues.join(' | ') };
  const applied = applyCustomizationPatches(
    base,
    [...chain, parsed.patch],
    undefined,
    true,
  );
  if (applied.status === 'applied')
    return {
      outcome: 'accepted' as Outcome,
      text: '',
      next: applied.authored as Authored,
      patch: parsed.patch,
    };
  if (applied.status === 'refused')
    return { outcome: 'refused' as Outcome, text: refusalText(applied) };
  return { outcome: 'unsupported' as Outcome, text: applied.message };
}

function compileInProcess(chain: readonly CustomizationPatch[]): string {
  const result = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain,
    parent: tip,
    sandbox: IN_PROCESS,
  });
  return result.status === 'compiled' ? 'compiled' : JSON.stringify(result);
}

test('a small manufacturer, built step by step through Customize and the built-in modules', async (t) => {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  for (const step of STEPS) {
    const idKey = step.id.split(' ')[0]!;
    if ((process.env.MFG_SKIP ?? '').split(',').includes(idKey)) continue;
    await t.test(step.id, () => {
      const result = run(step, authored, chain);
      let compiled = '';
      if (
        result.outcome === 'accepted' &&
        (step.compile || process.env.MFG_DUMP)
      ) {
        compiled = compileInProcess([...chain, result.patch!]);
      }
      if (process.env.MFG_DUMP)
        appendFileSync(
          process.env.MFG_DUMP,
          `${JSON.stringify({ id: idKey, outcome: result.outcome, text: result.text, compile: compiled.slice(0, 900), drafter: step.kind === 'has' ? null : kindDrafter(step) })}\n`,
        );
      assert.equal(
        result.outcome,
        step.expect,
        `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`,
      );
      assert.equal(result.text, step.text, `${step.id}: refusal text changed`);
      if (step.kind !== 'has')
        assert.equal(
          kindDrafter(step),
          step.registered ?? step.drafter,
          `${step.id}: drafter coverage of ${kindName(step)} changed`,
        );
      if (step.compile)
        assert.ok(
          compiled === step.compile || compiled.includes(step.compile),
          `${step.id}: ${compiled.slice(0, 900)}`,
        );
      if (
        result.outcome === 'accepted' &&
        step.keep !== false &&
        (!step.compile || compiled === 'compiled')
      ) {
        authored = result.next!;
        chain.push(result.patch!);
      }
    });
  }

  await t.test('everything accepted compiles together, in process', () => {
    assert.equal(compileInProcess(chain), 'compiled');
  });
});

function kindName(step: Step): string {
  return step.kind.startsWith('none exists')
    ? ''
    : step.kind.split(/[ (]/u)[0]!;
}
function kindDrafter(step: Step): boolean {
  const kind = kindName(step);
  return kind !== '' && isDrafterKind(kind);
}

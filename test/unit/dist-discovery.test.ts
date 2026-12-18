/**
 * GAP DISCOVERY (DIST-AUDIT-1, 2026-12-10): a wholesale distributor (plumbing
 * and electrical supplies) buys and sells inventory, through big contracts and
 * through cash and card counter sales, using ONLY Customize: the screen forms
 * and the AI drafter. Same method as `rental-customize-discovery.test.ts` and
 * `fab-project-discovery.test.ts`: every step runs through the real parser
 * (`parseCustomizationPatch`) and the real apply path
 * (`applyCustomizationPatches`, publish-time link check on). A refused step is
 * asserted with its CURRENT exact text, so the packet that closes it flips one
 * assertion here and one row in docs/execution/audits/DIST-CUSTOMIZE-GAPS.md.
 * A step that only works as hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it).
 *
 * Compiles run IN PROCESS (`compileCustomizationCandidate`), never in the
 * isolated worker (that worker is at its 90 s product limit). The in-process
 * call passes a sandbox attestation shaped like the worker's; this is a test
 * record, not a product path. Much of distribution is FIRST-PARTY on main
 * (purchase order, receipt, sale order, shipment, inventory posting, price
 * lists, stock counts); a `has` step asserts the owner's screen and operation
 * exist in the shipped release, and the patch steps record what the owner can
 * ADAPT. Probes for kinds that do not exist use plausible names only to read
 * the parser's "unsupported" answer.
 */
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  assertEveryStepSameAsReferencePath,
  assertSameAsReferencePath,
} from '../helpers/compile-step-identity.js';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  isDrafterKind,
  parseCustomizationPatch,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const ent = (local: string) => `${NS}:entity.custom_${local}`;
const fld = (local: string) => `${NS}:field.custom_${local}`;
const rel = (local: string) => `${NS}:relation.custom_${local}`;
const fp = (kind: 'entity' | 'field' | 'relation', local: string) =>
  `${NS}:${kind}.${local}`;
const PARTY = fp('entity', 'party');
const ITEM = fp('entity', 'item');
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
  readonly build?: (authored: Authored) => unknown;
  /** First-party things the shipped release must contain (entities, operations, surfaces, fields, relations). */
  readonly has?: readonly string[];
  readonly expect: Outcome;
  /** The exact current refusal / issues / unsupported message ('' when accepted). */
  readonly text: string;
  /** Whether the AI drafter can propose this step today. */
  readonly drafter: boolean;
  /** The kind is in the drafter registry although this step's variant is not drafted. */
  readonly registered?: boolean;
  /** Apply it to the running tenant (default: yes when accepted). */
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
const lifecycle = (entity: string, states: string[], moves: string[][]) => ({
  kind: 'declareLifecycle',
  entity,
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const total = (entity: string, value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value,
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
const orderList = `${NS}:surface.sales_order_list`;

// prettier-ignore
const STEPS: readonly Step[] = [
  // ======== 1. WHAT THE OWNER OPENS FIRST: the first-party modules (use as shipped) ========
  { id: 'F01 first-party selling: sale order, shipment, invoice, payment, credit screens and moves', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.sales_order', 'entity.shipment', 'entity.customer_invoice', 'entity.customer_payment', 'entity.customer_credit', 'operation.sales_order_release', 'operation.shipment_post', 'operation.customer_invoice_post', 'operation.customer_payment_post', 'operation.customer_credit_post', 'surface.sales_order_form', 'surface.shipment_form', 'surface.customer_payment_form'] },
  { id: 'F02 first-party buying: purchase order, goods receipt, supplier bill and payment', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.purchase_order', 'entity.goods_receipt', 'entity.vendor_bill', 'entity.vendor_payment', 'operation.purchase_order_release', 'operation.goods_receipt_post', 'operation.vendor_bill_post', 'surface.purchase_order_form', 'surface.goods_receipt_form'] },
  { id: 'F03 first-party stock: receipts, shipments, transfers, counts (cycle, blind), balances, reservations', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.inventory_transaction', 'entity.posted_stock_balance', 'entity.reservation', 'entity.stock_count', 'operation.stock_count_start', 'operation.stock_count_review', 'operation.stock_count_post', 'operation.inventory_transaction_post', 'surface.stock_count_form', 'surface.item_stock_list', 'field.stock_count_counting_mode'] },
  { id: 'F04 first-party price lists: a list per customer, quantity breaks, valid dates, priority', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['entity.price_list', 'entity.price_list_entry', 'entity.price_list_assignment', 'field.price_list_entry_minimum_quantity', 'field.price_list_entry_valid_to', 'field.price_list_assignment_party_id', 'surface.price_list_assignment_form'] },
  { id: 'F05 first-party counter sale, account terms and credit limit', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['surface.counter_sale_list', 'field.sales_order_counter_sale', 'field.party_payment_terms', 'field.party_credit_limit', 'field.party_credit_hold', 'field.customer_payment_method'] },
  { id: 'F06 first-party partial shipments and receipts against an order line', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['relation.shipment_line_order_line', 'relation.goods_receipt_line_order_line', 'entity.sales_order_shipped', 'entity.purchase_order_received'] },
  { id: 'F07 first-party reorder point, reorder-up-to, alias (supplier part numbers), multiple warehouses', kind: 'has', drafter: false, expect: 'shipped', text: '',
    has: ['field.item_reorder_point', 'field.item_reorder_up_to', 'field.item_reorder_rule', 'entity.item_alias', 'field.location_type', 'relation.location_parent'] },
  { id: 'F08 first-party customer statements / account balances screen, under the obvious names', kind: 'has', drafter: false, expect: 'missing', text: 'not in the shipped release: surface.customer_statement_list, surface.customer_account_detail',
    has: ['surface.customer_statement_list', 'surface.customer_account_detail'] },
  { id: 'F09 first-party back-order list and a return (RMA) move, under the obvious names', kind: 'has', drafter: false, expect: 'missing', text: 'not in the shipped release: surface.sales_order_backorder_list, operation.customer_return_post, operation.sales_return_create',
    has: ['surface.sales_order_backorder_list', 'operation.customer_return_post', 'operation.sales_return_create'] },
  // ======== 2. ADAPT THE FIRST-PARTY RECORDS (fields, lifecycle, approval) ========
  { id: 'M01 item: pack size, hazmat, tracking (None / Lot / Serial)', kind: 'addField + addChoice', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      addField(ITEM, { label: 'Pack size', type: 'number' }),
      addField(ITEM, { label: 'Hazmat', type: 'yesNo' }),
      addField(ITEM, { label: 'Tracking', type: 'choice', options: ['None', 'Lot', 'Serial'] }),
    ] }) },
  { id: 'M02 customer: account type and tax exempt', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      addField(PARTY, { label: 'Account type', type: 'choice', options: ['Contract', 'Walk-in'] }),
      addField(PARTY, { label: 'Tax exempt', type: 'yesNo' }),
    ] }) },
  { id: 'M03 warehouse: a bin / aisle note', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => addField(fp('entity', 'location'), { label: 'Aisle', type: 'text' }) },
  { id: 'M04 a Bin record type linked to its warehouse (created with its link)', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Bin', [{ label: 'Pick sequence', type: 'number' }]),
      { kind: 'addLink', entity: ent('bin'), label: 'Warehouse', target: fp('entity', 'location'), required: true },
    ] }) },
  { id: 'M05 units: how many each in a case (a plain number on the item)', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => addField(ITEM, { label: 'Each per case', type: 'number' }) },
  { id: 'M05b units: an exact decimal (a pack quantity such as 0.5 kg) on the item', kind: 'addField', drafter: true, expect: 'unsupported', text: 'Add these fields to your own record types for now.', keep: false,
    build: () => addField(ITEM, { label: 'Net weight', type: 'decimal', scale: 3 }) },
  { id: 'M06 units: sell by the case, stock in each (declare a conversion)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareUnitConversion".',
    build: () => ({ kind: 'declareUnitConversion', baseUnit: 'each', unit: 'case', factor: '24' }) },
  { id: 'M07 lot number on the goods receipt line', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.goods_receipt_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
    build: () => addField(fp('entity', 'goods_receipt_line'), { label: 'Lot number', type: 'text' }) },
  { id: 'M08 serial number on the shipment line', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.shipment_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
    build: () => addField(fp('entity', 'shipment_line'), { label: 'Serial number', type: 'text' }) },
  { id: 'M09 lot on the stock count line', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.stock_count_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
    build: () => addField(fp('entity', 'stock_count_line'), { label: 'Lot number', type: 'text' }) },
  { id: 'M10 a Lot record type (item, lot number, expiry, quantity received)', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Lot', [{ label: 'Expiry', type: 'date' }, dec('Quantity received', 3)]),
      { kind: 'addLink', entity: ent('lot'), label: 'Item', target: ITEM, required: true },
    ] }) },
  { id: 'M11 stock kept by lot (stock balance split by lot or serial)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareStockDimension".',
    build: () => ({ kind: 'declareStockDimension', dimension: 'lot', item: ITEM }) },
  { id: 'M12 a field on the price list (contract number)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.price_list is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
    build: () => addField(fp('entity', 'price_list'), { label: 'Contract number', type: 'text' }) },
  // ======== 3. BIG CONTRACTS: customer agreement, blanket order, release ========
  { id: 'C01 Customer agreement: customer, price list, valid from / to, committed quantity, lifecycle, with Lines (item, quantity, agreed price)', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Agreement', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Valid from', type: 'date' }, { label: 'Valid to', type: 'date' }, { label: 'Terms', type: 'longText' }]),
      { kind: 'addLink', entity: ent('agreement'), label: 'Customer', target: PARTY, required: true, recipientScope: 'tenantShared' },
      { kind: 'addLink', entity: ent('agreement'), label: 'Price list', target: fp('entity', 'price_list'), required: false },
      { kind: 'addLineTable', entity: ent('agreement'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Committed quantity', 3), dec('Agreed price'), { label: 'Line value', type: 'decimal', scale: 2 }] },
      { kind: 'addLink', entity: ent('agreement_lines'), label: 'Item', target: ITEM, required: true },
      lifecycle(ent('agreement'), ['Draft', 'Proposed', 'Active', 'Declined', 'Expired', 'Cancelled'], [['Propose', 'Draft', 'Proposed'], ['Accept', 'Proposed', 'Active'], ['Decline', 'Proposed', 'Declined'], ['Expire', 'Active', 'Expired'], ['Cancel', 'Active', 'Cancelled']]),
    ] }) },
  { id: 'C02 staff approve an agreement before it is proposed to the customer', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'requireApproval', entity: ent('agreement'), action: 'Propose' }) },
  { id: 'C03 agreement line value = committed quantity x agreed price', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => total(ent('agreement_lines'), { kind: 'derived', fieldId: fld('agreement_lines_line_value'), expression: op('multiply', f(fld('agreement_lines_committed_quantity')), f(fld('agreement_lines_agreed_price'))) }) },
  { id: 'C04 agreement committed value = sum of its line values', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => total(ent('agreement'), { kind: 'total', label: 'Committed value', relationId: rel('agreement_lines_parent'), operator: 'sum', aggregandFieldId: fld('agreement_lines_line_value') }) },
  { id: 'C04b the same line value in MONEY on a Price quote (quantity x unit price; the Currency is fixed once saved)', kind: 'addRecordType + addLineTable + addDerivedValue', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'changeSet', patches: [
      record('Price quote', [{ label: 'Currency', type: 'currency', required: true }]),
      { kind: 'addLineTable', entity: ent('price_quote'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Quantity', 3), { label: 'Unit price', ...money }, { label: 'Line total', ...money, required: false }] },
      total(ent('price_quote'), { kind: 'createOnly', fieldId: fld('price_quote_currency') }),
      total(ent('price_quote_lines'), { kind: 'derived', fieldId: fld('price_quote_lines_line_total'), expression: op('multiply', f(fld('price_quote_lines_quantity')), f(fld('price_quote_lines_unit_price'))) }),
    ] }) },
  { id: 'C04c the same, with the Currency left editable (the owner forgot to fix it)', kind: 'addRecordType + addLineTable + addDerivedValue', drafter: true, expect: 'accepted', text: '', compile: 'The currency field this value reads must be declared create-only and required.', keep: false,
    build: () => ({ kind: 'changeSet', patches: [
      record('Price quote', [{ label: 'Currency', type: 'currency', required: true }]),
      { kind: 'addLineTable', entity: ent('price_quote'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Quantity', 3), { label: 'Unit price', ...money }, { label: 'Line total', ...money, required: false }] },
      total(ent('price_quote_lines'), { kind: 'derived', fieldId: fld('price_quote_lines_line_total'), expression: op('multiply', f(fld('price_quote_lines_quantity')), f(fld('price_quote_lines_unit_price'))) }),
    ] }) },
  { id: 'C05 the sale order says which agreement it releases against (a link on the built-in sale order)', kind: 'addLink', drafter: true, expect: 'unsupported', text: 'A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet', keep: false,
    build: () => ({ kind: 'addLink', entity: SO, label: 'Agreement', target: ent('agreement'), required: false }) },
  { id: 'C06 Release record: an order released against an agreement (agreement link, order number, quantity, value)', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Release', [{ label: 'Order number', type: 'text' }, dec('Quantity', 3), dec('Value'), { label: 'Value in money', ...money, required: true }, { label: 'Currency', type: 'currency', required: true }]),
      { kind: 'addLink', entity: ent('release'), label: 'Agreement', target: ent('agreement'), required: true },
      lifecycle(ent('release'), ['Planned', 'Shipped', 'Cancelled'], [['Ship', 'Planned', 'Shipped'], ['Cancel', 'Planned', 'Cancelled']]),
    ] }) },
  { id: 'C07 agreement released value = sum of its releases (a total over records that link to it)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => total(ent('agreement'), { kind: 'total', label: 'Released value', relationId: rel('release_agreement'), operator: 'sum', aggregandFieldId: fld('release_value') }) },
  { id: 'C07b the same total over a MONEY field of the releases (Currency fixed once saved)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'A total\'s amounts read their currency from a field of the totalled record, through the totalled relation.', keep: false,
    build: () => ({ kind: 'changeSet', patches: [
      total(ent('release'), { kind: 'createOnly', fieldId: fld('release_currency') }),
      total(ent('agreement'), { kind: 'total', label: 'Released in money', relationId: rel('release_agreement'), operator: 'sum', aggregandFieldId: fld('release_value_in_money') }),
    ] }) },
  { id: 'C08 agreement remaining = committed - released (a computed value over two totals)', kind: 'addDerivedValue (derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => total(ent('agreement'), { kind: 'derivedTotal', label: 'Remaining', expression: op('subtract', { kind: 'value', label: 'Committed value' }, { kind: 'value', label: 'Released value' }), scale: 2 }) },
  { id: 'C09 only releases still Planned or Shipped count (not the cancelled)', kind: 'addDerivedValue (total with where)', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_NOT_FOUND: No field northstar.app:derived_state_field.machine.custom_release to filter on.', keep: false,
    build: (a) => total(ent('agreement'), { kind: 'total', label: 'Live released', relationId: rel('release_agreement'), operator: 'sum', aggregandFieldId: fld('release_value'), where: [{ fieldId: stateFieldOf(a, 'release'), operator: 'notEqual', value: 'Cancelled' }] }) },
  { id: 'C10 a release cannot be saved when it would pass the agreement remaining (a rule across two records)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'Choose a visible field of the same type, currency and unit through one declared relation.', keep: false,
    build: () => ({ kind: 'addValidation', rule: { kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_release_within_agreement`, targetId: ent('release'), boundOperationIds: [`${NS}:operation.custom_release_create`],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' }, absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
      message: 'This release is more than the agreement has left.', fieldAnchors: [fld('release_value')],
      predicate: { schemaVersion: 'v6', kind: 'comparison', operator: 'lessThanOrEqual', left: { schemaVersion: 'v6', kind: 'field', fieldId: fld('release_value'), select: 'value' }, right: { schemaVersion: 'v6', kind: 'path', relationIds: [rel('release_agreement')], fieldId: fld('agreement_remaining') } } } }) },
  { id: 'C11 the sale order line takes its price from the customer\'s agreement line', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addPriceSource".',
    build: () => ({ kind: 'addPriceSource', entity: SO, source: ent('agreement_lines') }) },
  { id: 'C12 agreement ends by itself on its Valid to date', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addDateTrigger".',
    build: () => ({ kind: 'addDateTrigger', entity: ent('agreement'), field: fld('agreement_valid_to'), action: 'Expire' }) },
  // ======== 4. SELLING: the sale order the owner already has, adapted ========
  { id: 'S01 sale order: customer PO number, ship via, drop ship, special order', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      addField(SO, { label: 'Customer PO number', type: 'text' }),
      addField(SO, { label: 'Ship via', type: 'text' }),
      addField(SO, { label: 'Drop ship', type: 'yesNo' }),
      addField(SO, { label: 'Special order', type: 'yesNo' }),
    ] }) },
  { id: 'S02 sale order line: back-ordered quantity, lot, drop-ship supplier', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.sales_order_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
    build: () => addField(fp('entity', 'sales_order_line'), { label: 'Back ordered', type: 'decimal', scale: 3 }) },
  { id: 'S03 sale order lifecycle: add Partly shipped and Back ordered', kind: 'extendLifecycle', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_NOT_FOUND: There is no tenant record type northstar.app:entity.sales_order.', keep: false,
    build: () => ({ kind: 'extendLifecycle', entity: SO, states: [{ label: 'Back ordered' }, { label: 'Partly shipped' }], transitions: [{ label: 'Back order', from: 'Released', to: 'Back ordered' }, { label: 'Ship part', from: 'Back ordered', to: 'Partly shipped' }] }) },
  { id: 'S04 staff approve a sale order before it is confirmed', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'a declared permission that no evaluator binds is refused unless it is explicitly acknowledged as unbound', keep: false,
    build: () => ({ kind: 'requireApproval', entity: SO, action: 'Confirm order' }) },
  { id: 'S05 an order cannot be confirmed when the customer is over the credit limit or on hold (a rule that reads the customer)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'Bind the rule to active create and update operations for this record type.', keep: false,
    build: () => ({ kind: 'addValidation', rule: { kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_so_credit`, targetId: SO, boundOperationIds: [`${NS}:operation.sales_order_release`],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' }, absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
      message: 'Over the credit limit.', fieldAnchors: [fp('field', 'sales_order_customer_party_id')],
      predicate: { schemaVersion: 'v6', kind: 'comparison', operator: 'equal', left: { schemaVersion: 'v6', kind: 'path', relationIds: [fp('relation', 'sales_order_customer')], fieldId: fp('field', 'party_credit_hold') }, right: { schemaVersion: 'v6', kind: 'literal', scalar: { kind: 'boolean', value: false } } } } }) },
  { id: 'S06 an open-orders list (Released); there is no back-order state or quantity to filter on', kind: 'saveListView', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: (a) => ({ kind: 'saveListView', surface: orderList, label: 'Open orders', columns: [`${NS}:list_column.sales_order_list_number`], sort: [], filters: [{ field: derivedStateField(a, 'sales_order'), value: 'Released' }] }) },
  { id: 'S07 a customer return (RMA) record: customer, original order, reason, lines, Requested -> Approved -> Received -> Credited', kind: 'addRecordType + addLink + addLineTable + declareLifecycle + requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Customer return', [{ label: 'Original order', type: 'text' }, { label: 'Reason', type: 'longText' }, { label: 'Restock', type: 'yesNo' }]),
      { kind: 'addLink', entity: ent('customer_return'), label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: ent('customer_return'), label: 'Return to', target: fp('entity', 'location'), required: false },
      { kind: 'addLineTable', entity: ent('customer_return'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Quantity', 3), { label: 'Condition', type: 'choice', options: ['Resalable', 'Damaged'] }] },
      { kind: 'addLink', entity: ent('customer_return_lines'), label: 'Item', target: ITEM, required: true },
      lifecycle(ent('customer_return'), ['Requested', 'Approved', 'Received', 'Credited', 'Rejected'], [['Approve', 'Requested', 'Approved'], ['Reject', 'Requested', 'Rejected'], ['Receive', 'Approved', 'Received'], ['Credit', 'Received', 'Credited']]),
      { kind: 'requireApproval', entity: ent('customer_return'), action: 'Approve' },
    ] }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter; this variant is not drafted (its catalog lists only record types apply accepts).
  { id: 'S08 receiving the returned goods puts them back in stock (a stock move from the return)', kind: 'declareLineStock', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_LINE_STOCK_INVALID: Customer return\'s lifecycle is also moved by an approval, so stock cannot be kept in step with it. Remove that, or choose another record type.', keep: false,
    build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: ent('customer_return'), lines: rel('customer_return_lines_parent'), noun: 'goods',
      item: rel('customer_return_lines_item'), quantity: fld('customer_return_lines_quantity'), location: { on: 'header', link: rel('customer_return_return_to') },
      take: { when: 'button' }, costing: 'quantityOnly' }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
  { id: 'S09 the return raises a customer credit (a credit note from the return)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to create.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise credit', source: ent('customer_return'),
      target: { kind: 'create', entity: fp('entity', 'customer_credit'), backLink: rel('customer_return_customer'), header: [] } }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter raises only from a listed company-owned record type).
  { id: 'S10 drop ship: a sale order line raises a purchase order to the supplier', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to raise from.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: SO,
      target: { kind: 'create', entity: PO, backLink: rel('x'), header: [] } }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
  { id: 'S11 special order: a custom Special order record raises a purchase order', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Release, so the new record points back.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: ent('release'),
      target: { kind: 'create', entity: PO, backLink: rel('release_agreement'), header: [] } }) },
  // ======== 5. BUYING: the purchase order the owner already has, adapted ========
  { id: 'P01 purchase order: ship via, confirmed ETA, supplier acknowledged', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      addField(PO, { label: 'Ship via', type: 'text' }),
      addField(PO, { label: 'Confirmed ETA', type: 'date' }),
      addField(PO, { label: 'Supplier acknowledged', type: 'yesNo' }),
    ] }) },
  { id: 'P02 staff approve a purchase order before it is released', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'requireApproval', entity: PO, action: 'Release order' }) },
  { id: 'P03 Supplier agreement (blanket purchase order) with Lines and a Release record linked to the purchase order', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Supplier agreement', [{ label: 'Valid to', type: 'date' }]),
      { kind: 'addLink', entity: ent('supplier_agreement'), label: 'Supplier', target: PARTY, required: true },
      { kind: 'addLineTable', entity: ent('supplier_agreement'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Committed quantity', 3), dec('Agreed cost')] },
      { kind: 'addLink', entity: ent('supplier_agreement_lines'), label: 'Item', target: ITEM, required: true },
      record('Supplier release', [dec('Quantity', 3)]),
      { kind: 'addLink', entity: ent('supplier_release'), label: 'Supplier agreement', target: ent('supplier_agreement'), required: true },
      { kind: 'addLink', entity: ent('supplier_release'), label: 'Purchase order', target: PO, required: false },
    ] }) },
  { id: 'P04 the purchase order says which supplier agreement it releases against (a link on the built-in purchase order)', kind: 'addLink', drafter: true, expect: 'unsupported', text: 'A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet', keep: false,
    build: () => ({ kind: 'addLink', entity: PO, label: 'Supplier agreement', target: ent('supplier_agreement'), required: false }) },
  { id: 'P05 the purchase order cost comes from the supplier agreement price', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addPriceSource".',
    build: () => ({ kind: 'addPriceSource', entity: PO, source: ent('supplier_agreement_lines') }) },
  { id: 'P06 receiving: carrier, condition of the load, packing slip photo (fields on the goods receipt)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.goods_receipt is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
    build: () => addField(fp('entity', 'goods_receipt'), { label: 'Carrier', type: 'text' }) },
  { id: 'P07 receiving exception: short, damaged, wrong item (a record linked to the goods receipt)', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Receiving exception', [{ label: 'Kind', type: 'choice', options: ['Short', 'Damaged', 'Wrong item'] }, dec('Quantity', 3)]),
      { kind: 'addLink', entity: ent('receiving_exception'), label: 'Goods receipt', target: fp('entity', 'goods_receipt'), required: true },
      lifecycle(ent('receiving_exception'), ['Open', 'Claimed', 'Closed'], [['Claim', 'Open', 'Claimed'], ['Close', 'Claimed', 'Closed']]),
    ] }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
  { id: 'P08 a supplier release raises the purchase order (Supplier release -> purchase order)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Supplier release, so the new record points back.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: ent('supplier_release'),
      target: { kind: 'create', entity: PO, backLink: rel('supplier_release_purchase_order'), header: [] } }) },
  // ======== 6. STOCK ========
  { id: 'I01 a field on the stock count (counter name, area)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.stock_count is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
    build: () => addField(fp('entity', 'stock_count'), { label: 'Area', type: 'text' }) },
  { id: 'I02 a Count schedule record: warehouse, how often, next due', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Count schedule', [{ label: 'Every (days)', type: 'number' }, { label: 'Next due', type: 'date' }]),
      { kind: 'addLink', entity: ent('count_schedule'), label: 'Warehouse', target: fp('entity', 'location'), required: true },
    ] }) },
  { id: 'I03 a stock transfer request between warehouses: from, to, Lines (item, quantity), approved, then moved', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Transfer request', []),
      { kind: 'addLink', entity: ent('transfer_request'), label: 'From', target: fp('entity', 'location'), required: true },
      { kind: 'addLink', entity: ent('transfer_request'), label: 'To', target: fp('entity', 'location'), required: true },
      { kind: 'addLineTable', entity: ent('transfer_request'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, dec('Quantity', 3)] },
      { kind: 'addLink', entity: ent('transfer_request_lines'), label: 'Item', target: ITEM, required: true },
      lifecycle(ent('transfer_request'), ['Requested', 'Approved', 'Moved'], [['Approve', 'Requested', 'Approved'], ['Move', 'Approved', 'Moved']]),
    ] }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter, and it drafts this variant.
  { id: 'I04 moving the stock when the transfer request is Moved (a stock move from the request)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: ent('transfer_request'), lines: rel('transfer_request_lines_parent'), noun: 'goods',
      item: rel('transfer_request_lines_item'), quantity: fld('transfer_request_lines_quantity'), location: { on: 'header', link: rel('transfer_request_from') },
      take: { when: 'button' }, costing: 'quantityOnly' }) },
  { id: 'I05 low-stock alert: raise a purchase order when stock falls under the reorder point', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addReorderTrigger".',
    build: () => ({ kind: 'addReorderTrigger', item: ITEM }) },
  // ======== 7. COUNTER SALE, CARD AND CASH ========
  { id: 'K01 receipt for a counter sale (a document template on the built-in sale order)', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'invalid', text: 'documentKind: Invalid option: expected one of "quote"|"purchaseOrder"|"invoice"|"workOrder"|"contract"|"customerStatement"', keep: false,
    build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: `${NS}:template.custom_receipt`, revisionId: `${NS}:revision.custom_receipt_1`, previousRevisionId: null, entityId: SO, label: 'Receipt', documentKind: 'receipt', headerQueryId: `${NS}:query.sales_order_get`, identityFieldId: fp('field', 'sales_order_number'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Receipt' }], pageNumbers: true }) },
  { id: 'K02 take a card payment through Stripe on a counter sale or an invoice', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCardCollection".',
    build: () => ({ kind: 'declareCardCollection', receiptEntity: fp('entity', 'customer_payment'), channels: ['payLink', 'counterTap'] }) },
  { id: 'K03 a Till session record (opening float, closing count, difference)', kind: 'addRecordType + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Till session', [dec('Opening float'), dec('Counted cash'), dec('Expected cash')]),
      lifecycle(ent('till_session'), ['Open', 'Closed'], [['Close', 'Open', 'Closed']]),
    ] }) },
  { id: 'K04 the till session totals the cash payments taken in it (a link on the built-in payment)', kind: 'addLink', drafter: true, expect: 'unsupported', text: 'A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet', keep: false,
    build: () => ({ kind: 'addLink', entity: fp('entity', 'customer_payment'), label: 'Till session', target: ent('till_session'), required: false }) },
  { id: 'K05 a field on the built-in payment (card last four, terminal)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.customer_payment is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
    build: () => addField(fp('entity', 'customer_payment'), { label: 'Card last four', type: 'text' }) },
  // ======== 8. CUSTOMER MESSAGES ========
  { id: 'N01 tell the customer when an order ships, by message type (order confirmed, shipped, back ordered, invoice, statement)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCustomerMessage".',
    build: () => ({ kind: 'declareCustomerMessage', messageType: 'orderShipped', entity: SO, channel: 'email' }) },
  { id: 'N01b agreement document template (what the customer sees)', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: `${NS}:template.custom_agreement`, revisionId: `${NS}:revision.custom_agreement_1`, previousRevisionId: null, entityId: ent('agreement'), label: 'Agreement', documentKind: 'contract', headerQueryId: `${NS}:query.custom_agreement_get`, identityFieldId: fld('agreement_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Agreement' }, { kind: 'field', label: 'Name', fieldId: fld('agreement_name') }], pageNumbers: true }) },
  { id: 'N02 customer approve / decline link on an agreement', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'declareCustomerLink', schemaVersion: 'northstar.customer-link/v1', definitionId: `${NS}:customer_link.custom_agreement_decide`, label: 'Agreement', entityId: ent('agreement'), contactRelationId: rel('agreement_customer'), maximumLifetimeHours: 24,
      purpose: { kind: 'decide', templateId: `${NS}:template.custom_agreement`, revisionId: `${NS}:revision.custom_agreement_1`, disclosedFieldIds: [fld('agreement_name')], includeCompanyName: true, approveOperationId: `${NS}:operation.custom_agreement_action_accept`, declineOperationId: `${NS}:operation.custom_agreement_action_decline` } }) },
  { id: 'N03 customer view link (order / agreement status page)', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'declareCustomerLink', schemaVersion: 'northstar.customer-link/v1', definitionId: `${NS}:customer_link.custom_agreement_view`, label: 'Agreement status', entityId: ent('agreement'), contactRelationId: rel('agreement_customer'), maximumLifetimeHours: 24,
      purpose: { kind: 'view', templateId: `${NS}:template.custom_agreement`, revisionId: `${NS}:revision.custom_agreement_1`, disclosedFieldIds: [fld('agreement_name')], includeCompanyName: true } }) },
  // ======== 9. THE OWNER'S LISTS AND NUMBERS ========
  { id: 'L01 an Active agreements list', kind: 'saveListView', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
    build: (a) => ({ kind: 'saveListView', surface: listSurfaceOf(a, 'agreement'), label: 'Active agreements', columns: [firstColumn(a, listSurfaceOf(a, 'agreement'))], sort: [], filters: [{ field: derivedStateField(a, 'agreement'), value: 'Active' }] }) },
];

function listSurfaceOf(a: Authored, entity: string): string {
  return (a.surfaces as Authored[])
    .map((x) => String(x.surfaceId))
    .find((id) => id === `${NS}:surface.custom_${entity}_list`)!;
}
function firstColumn(a: Authored, surfaceId: string): string {
  const surface = (a.surfaces as Authored[]).find(
    (x) => x.surfaceId === surfaceId,
  )!;
  return String(
    ((surface.list as Authored).columns as Authored[])[0]!.columnId,
  );
}
/** A custom entity's lifecycle state field (derived from its state machine). */
function derivedStateField(a: Authored, entity: string): string {
  const id = entity.includes(':') ? entity : ent(entity);
  const machine = (a.stateMachines as Authored[]).find(
    (m) =>
      (m.entity as Authored).targetId === id ||
      (m.entity as Authored).targetId === `${NS}:entity.${entity}`,
  )!;
  return `${NS}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
}
function stateFieldOf(a: Authored, entity: string): string {
  return derivedStateField(a, entity);
}

const refusalText = (r: { code: string; message: string }) =>
  `${r.code}: ${r.message}`;

function hasAll(ids: readonly string[]): { missing: string[] } {
  const pool = new Set<string>();
  for (const key of [
    'entities',
    'operations',
    'surfaces',
    'fields',
    'relations',
  ])
    for (const row of base[key] as Authored[])
      for (const v of Object.values(row))
        if (typeof v === 'string' && v.startsWith(`${NS}:`)) pool.add(v);
  return { missing: ids.filter((id) => !pool.has(`${NS}:${id}`)) };
}

function run(
  step: Step,
  authored: Authored,
  chain: readonly CustomizationPatch[],
) {
  if (step.has) {
    const { missing } = hasAll(step.has);
    return missing.length
      ? {
          outcome: 'missing' as Outcome,
          text: `not in the shipped release: ${missing.join(', ')}`,
        }
      : { outcome: 'shipped' as Outcome, text: '' };
  }
  const input = step.build!(authored);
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

test('a wholesale distributor, built step by step through Customize', async (t) => {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  for (const step of STEPS) {
    const idKey = step.id.split(' ')[0]!;
    if ((process.env.DIST_SKIP ?? '').split(',').includes(idKey)) continue;
    await t.test(step.id, () => {
      const result = run(step, authored, chain);
      let compiled = '';
      if (
        result.outcome === 'accepted' &&
        (step.compile || process.env.DIST_DUMP)
      ) {
        compiled = compileInProcess([...chain, result.patch!]);
      }
      if (process.env.DIST_DUMP)
        appendFileSync(
          process.env.DIST_DUMP,
          `${JSON.stringify({ id: idKey, outcome: result.outcome, text: result.text, compile: compiled.slice(0, 600), drafter: step.kind === 'has' ? null : kindDrafter(step) })}\n`,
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
          `${step.id}: ${compiled.slice(0, 600)}`,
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
  await t.test(
    'COMPILE-PERF-2: the whole chain compiles in the isolated worker to the same bytes on the fast and the reference path',
    () =>
      assertSameAsReferencePath({
        acknowledgement,
        base,
        chain,
        startAt: chain.length - 1,
        tip: serializeRelease(tip),
      }),
  );
  await t.test(
    'COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path',
    async () => {
      await assertEveryStepSameAsReferencePath({
        acknowledgement,
        base,
        chain,
        tip: serializeRelease(tip),
      });
    },
  );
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

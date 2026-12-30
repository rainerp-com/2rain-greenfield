"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEPS = exports.orderList = exports.money = exports.op = exports.f = exports.total = exports.lifecycle = exports.addField = exports.dec = exports.record = exports.textName = exports.IN_PROCESS = exports.acknowledgement = exports.tip = exports.base = exports.authoredPath = exports.PO = exports.SO = exports.ITEM = exports.PARTY = exports.fp = exports.rel = exports.fld = exports.ent = exports.NS = void 0;
exports.listSurfaceOf = listSurfaceOf;
exports.firstColumn = firstColumn;
exports.derivedStateField = derivedStateField;
exports.stateFieldOf = stateFieldOf;
/**
 * The steps of `dist-discovery.test.ts`, moved here unchanged so
 * test/postgres/combined-business-*.test.ts can compose them (COMBINED-BUSINESS-1).
 * The record and its assertions stay in that test file.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
const ent = (local) => `${exports.NS}:entity.custom_${local}`;
exports.ent = ent;
const fld = (local) => `${exports.NS}:field.custom_${local}`;
exports.fld = fld;
const rel = (local) => `${exports.NS}:relation.custom_${local}`;
exports.rel = rel;
const fp = (kind, local) => `${exports.NS}:${kind}.${local}`;
exports.fp = fp;
exports.PARTY = (0, exports.fp)('entity', 'party');
exports.ITEM = (0, exports.fp)('entity', 'item');
exports.SO = (0, exports.fp)('entity', 'sales_order');
exports.PO = (0, exports.fp)('entity', 'purchase_order');
exports.authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
exports.base = JSON.parse((0, node_fs_1.readFileSync)(exports.authoredPath, 'utf8'));
exports.tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
exports.acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(exports.authoredPath, 'northstar.app:package.application');
/** Shaped like the worker's attestation; the in-process compile is a test record. */
exports.IN_PROCESS = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 90_000,
};
exports.textName = {
    label: 'Name',
    type: 'text',
    required: true,
};
const record = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [exports.textName, ...fields],
});
exports.record = record;
const dec = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
    required: true,
});
exports.dec = dec;
const addField = (entity, field) => ({
    kind: 'addField',
    entity,
    field,
});
exports.addField = addField;
const lifecycle = (entity, states, moves) => ({
    kind: 'declareLifecycle',
    entity,
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
exports.lifecycle = lifecycle;
const total = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
exports.total = total;
const f = (fieldId) => ({ kind: 'field', fieldId });
exports.f = f;
const op = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
exports.op = op;
exports.money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
exports.orderList = `${exports.NS}:surface.sales_order_list`;
// prettier-ignore
exports.STEPS = [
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
                (0, exports.addField)(exports.ITEM, { label: 'Pack size', type: 'number' }),
                (0, exports.addField)(exports.ITEM, { label: 'Hazmat', type: 'yesNo' }),
                (0, exports.addField)(exports.ITEM, { label: 'Tracked how', type: 'choice', options: ['None', 'Lot', 'Serial'] }),
            ] }) },
    { id: 'M02 customer: account type and tax exempt', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.addField)(exports.PARTY, { label: 'Account type', type: 'choice', options: ['Contract', 'Walk-in'] }),
                (0, exports.addField)(exports.PARTY, { label: 'Tax exempt', type: 'yesNo' }),
            ] }) },
    { id: 'M03 warehouse: a bin / aisle note', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'location'), { label: 'Aisle', type: 'text' }) },
    { id: 'M04 a Bin record type linked to its warehouse (created with its link)', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Bin', [{ label: 'Pick sequence', type: 'number' }]),
                { kind: 'addLink', entity: (0, exports.ent)('bin'), label: 'Warehouse', target: (0, exports.fp)('entity', 'location'), required: true },
            ] }) },
    { id: 'M05 units: how many each in a case (a plain number on the item)', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => (0, exports.addField)(exports.ITEM, { label: 'Each per case', type: 'number' }) },
    { id: 'M05b units: an exact decimal (a pack quantity such as 0.5 kg) on the item', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => (0, exports.addField)(exports.ITEM, { label: 'Net weight', type: 'decimal', scale: 3 }) },
    { id: 'M06 units: sell by the case, stock in each (declare a conversion)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareUnitConversion".',
        build: () => ({ kind: 'declareUnitConversion', baseUnit: 'each', unit: 'case', factor: '24' }) },
    { id: 'M07 lot number on the goods receipt line', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.goods_receipt_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'goods_receipt_line'), { label: 'Lot number', type: 'text' }) },
    { id: 'M08 serial number on the shipment line', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.shipment_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'shipment_line'), { label: 'Serial number', type: 'text' }) },
    { id: 'M09 lot on the stock count line', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.stock_count_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'stock_count_line'), { label: 'Lot number', type: 'text' }) },
    { id: 'M10 a Lot record type (item, lot number, expiry, quantity received)', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Lot', [{ label: 'Expiry', type: 'date' }, (0, exports.dec)('Quantity received', 3)]),
                { kind: 'addLink', entity: (0, exports.ent)('lot'), label: 'Item', target: exports.ITEM, required: true },
            ] }) },
    { id: 'M11 stock kept by lot (stock balance split by lot or serial)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareStockDimension".',
        build: () => ({ kind: 'declareStockDimension', dimension: 'lot', item: exports.ITEM }) },
    { id: 'M12 a field on the price list (contract number)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.price_list is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.',
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'price_list'), { label: 'Contract number', type: 'text' }) },
    // ======== 3. BIG CONTRACTS: customer agreement, blanket order, release ========
    { id: 'C01 Customer agreement: customer, price list, valid from / to, committed quantity, lifecycle, with Lines (item, quantity, agreed price)', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Agreement', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Valid from', type: 'date' }, { label: 'Valid to', type: 'date' }, { label: 'Terms', type: 'longText' }]),
                { kind: 'addLink', entity: (0, exports.ent)('agreement'), label: 'Customer', target: exports.PARTY, required: true, recipientScope: 'tenantShared' },
                { kind: 'addLink', entity: (0, exports.ent)('agreement'), label: 'Price list', target: (0, exports.fp)('entity', 'price_list'), required: false },
                { kind: 'addLineTable', entity: (0, exports.ent)('agreement'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, (0, exports.dec)('Committed quantity', 3), (0, exports.dec)('Agreed price'), { label: 'Line value', type: 'decimal', scale: 2 }] },
                { kind: 'addLink', entity: (0, exports.ent)('agreement_lines'), label: 'Item', target: exports.ITEM, required: true },
                (0, exports.lifecycle)((0, exports.ent)('agreement'), ['Draft', 'Proposed', 'Active', 'Declined', 'Expired', 'Cancelled'], [['Propose', 'Draft', 'Proposed'], ['Accept', 'Proposed', 'Active'], ['Decline', 'Proposed', 'Declined'], ['Expire', 'Active', 'Expired'], ['Cancel', 'Active', 'Cancelled']]),
            ] }) },
    { id: 'C02 staff approve an agreement before it is proposed to the customer', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'requireApproval', entity: (0, exports.ent)('agreement'), action: 'Propose' }) },
    { id: 'C03 agreement line value = committed quantity x agreed price', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => (0, exports.total)((0, exports.ent)('agreement_lines'), { kind: 'derived', fieldId: (0, exports.fld)('agreement_lines_line_value'), expression: (0, exports.op)('multiply', (0, exports.f)((0, exports.fld)('agreement_lines_committed_quantity')), (0, exports.f)((0, exports.fld)('agreement_lines_agreed_price'))) }) },
    { id: 'C04 agreement committed value = sum of its line values', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => (0, exports.total)((0, exports.ent)('agreement'), { kind: 'total', label: 'Committed value', relationId: (0, exports.rel)('agreement_lines_parent'), operator: 'sum', aggregandFieldId: (0, exports.fld)('agreement_lines_line_value') }) },
    { id: 'C04b the same line value in MONEY on a Price quote (quantity x unit price; the Currency is fixed once saved)', kind: 'addRecordType + addLineTable + addDerivedValue', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Price quote', [{ label: 'Currency', type: 'currency', required: true }]),
                { kind: 'addLineTable', entity: (0, exports.ent)('price_quote'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, (0, exports.dec)('Quantity', 3), { label: 'Unit price', ...exports.money }, { label: 'Line total', ...exports.money, required: false }] },
                (0, exports.total)((0, exports.ent)('price_quote'), { kind: 'createOnly', fieldId: (0, exports.fld)('price_quote_currency') }),
                (0, exports.total)((0, exports.ent)('price_quote_lines'), { kind: 'derived', fieldId: (0, exports.fld)('price_quote_lines_line_total'), expression: (0, exports.op)('multiply', (0, exports.f)((0, exports.fld)('price_quote_lines_quantity')), (0, exports.f)((0, exports.fld)('price_quote_lines_unit_price'))) }),
            ] }) },
    { id: 'C04c the same, with the Currency left editable (the owner forgot to fix it)', kind: 'addRecordType + addLineTable + addDerivedValue', drafter: true, expect: 'accepted', text: '', compile: 'The currency field this value reads must be declared create-only and required.', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Price quote', [{ label: 'Currency', type: 'currency', required: true }]),
                { kind: 'addLineTable', entity: (0, exports.ent)('price_quote'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, (0, exports.dec)('Quantity', 3), { label: 'Unit price', ...exports.money }, { label: 'Line total', ...exports.money, required: false }] },
                (0, exports.total)((0, exports.ent)('price_quote_lines'), { kind: 'derived', fieldId: (0, exports.fld)('price_quote_lines_line_total'), expression: (0, exports.op)('multiply', (0, exports.f)((0, exports.fld)('price_quote_lines_quantity')), (0, exports.f)((0, exports.fld)('price_quote_lines_unit_price'))) }),
            ] }) },
    // BUILTIN-LINKS-1 closed: an optional link on the built-in order to a record type the owner built.
    { id: 'C05 the sale order says which agreement it releases against (a link on the built-in sale order)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'addLink', entity: exports.SO, label: 'Agreement', target: (0, exports.ent)('agreement'), required: false }) },
    { id: 'C06 Release record: an order released against an agreement (agreement link, order number, quantity, value)', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Release', [{ label: 'Order number', type: 'text' }, (0, exports.dec)('Quantity', 3), (0, exports.dec)('Value'), { label: 'Value in money', ...exports.money, required: true }, { label: 'Currency', type: 'currency', required: true }]),
                { kind: 'addLink', entity: (0, exports.ent)('release'), label: 'Agreement', target: (0, exports.ent)('agreement'), required: true },
                (0, exports.lifecycle)((0, exports.ent)('release'), ['Planned', 'Shipped', 'Cancelled'], [['Ship', 'Planned', 'Shipped'], ['Cancel', 'Planned', 'Cancelled']]),
            ] }) },
    { id: 'C07 agreement released value = sum of its releases (a total over records that link to it)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => (0, exports.total)((0, exports.ent)('agreement'), { kind: 'total', label: 'Released value', relationId: (0, exports.rel)('release_agreement'), operator: 'sum', aggregandFieldId: (0, exports.fld)('release_value') }) },
    { id: 'C07b the same total over a MONEY field of the releases (Currency fixed once saved)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'A total\'s amounts read their currency from a field of the totalled record, through the totalled relation.', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.total)((0, exports.ent)('release'), { kind: 'createOnly', fieldId: (0, exports.fld)('release_currency') }),
                (0, exports.total)((0, exports.ent)('agreement'), { kind: 'total', label: 'Released in money', relationId: (0, exports.rel)('release_agreement'), operator: 'sum', aggregandFieldId: (0, exports.fld)('release_value_in_money') }),
            ] }) },
    { id: 'C08 agreement remaining = committed - released (a computed value over two totals)', kind: 'addDerivedValue (derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => (0, exports.total)((0, exports.ent)('agreement'), { kind: 'derivedTotal', label: 'Remaining', expression: (0, exports.op)('subtract', { kind: 'value', label: 'Committed value' }, { kind: 'value', label: 'Released value' }), scale: 2 }) },
    { id: 'C09 only releases still Planned or Shipped count (not the cancelled)', kind: 'addDerivedValue (total with where)', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_NOT_FOUND: No field northstar.app:derived_state_field.machine.custom_release to filter on.', keep: false,
        build: (a) => (0, exports.total)((0, exports.ent)('agreement'), { kind: 'total', label: 'Live released', relationId: (0, exports.rel)('release_agreement'), operator: 'sum', aggregandFieldId: (0, exports.fld)('release_value'), where: [{ fieldId: stateFieldOf(a, 'release'), operator: 'notEqual', value: 'Cancelled' }] }) },
    { id: 'C10 a release cannot be saved when it would pass the agreement remaining (a rule across two records)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'Choose a visible field of the same type, currency and unit through one declared relation.', keep: false,
        build: () => ({ kind: 'addValidation', rule: { kind: 'validationRule', schemaVersion: 'v6', ruleId: `${exports.NS}:rule.custom_release_within_agreement`, targetId: (0, exports.ent)('release'), boundOperationIds: [`${exports.NS}:operation.custom_release_create`],
                trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' }, absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
                message: 'This release is more than the agreement has left.', fieldAnchors: [(0, exports.fld)('release_value')],
                predicate: { schemaVersion: 'v6', kind: 'comparison', operator: 'lessThanOrEqual', left: { schemaVersion: 'v6', kind: 'field', fieldId: (0, exports.fld)('release_value'), select: 'value' }, right: { schemaVersion: 'v6', kind: 'path', relationIds: [(0, exports.rel)('release_agreement')], fieldId: (0, exports.fld)('agreement_remaining') } } } }) },
    { id: 'C11 the sale order line takes its price from the customer\'s agreement line', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addPriceSource".',
        build: () => ({ kind: 'addPriceSource', entity: exports.SO, source: (0, exports.ent)('agreement_lines') }) },
    { id: 'C12 agreement ends by itself on its Valid to date', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addDateTrigger".',
        build: () => ({ kind: 'addDateTrigger', entity: (0, exports.ent)('agreement'), field: (0, exports.fld)('agreement_valid_to'), action: 'Expire' }) },
    // ======== 4. SELLING: the sale order the owner already has, adapted ========
    { id: 'S01 sale order: customer PO number, ship via, drop ship, special order', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.addField)(exports.SO, { label: 'Customer PO number', type: 'text' }),
                (0, exports.addField)(exports.SO, { label: 'Ship via', type: 'text' }),
                (0, exports.addField)(exports.SO, { label: 'Drop ship', type: 'yesNo' }),
                (0, exports.addField)(exports.SO, { label: 'Special order', type: 'yesNo' }),
            ] }) },
    { id: 'S02 sale order line: back-ordered quantity, lot, drop-ship supplier', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.sales_order_line is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'sales_order_line'), { label: 'Back ordered', type: 'decimal', scale: 3 }) },
    { id: 'S03 sale order lifecycle: add Partly shipped and Back ordered', kind: 'extendLifecycle', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_NOT_FOUND: There is no tenant record type northstar.app:entity.sales_order.', keep: false,
        build: () => ({ kind: 'extendLifecycle', entity: exports.SO, states: [{ label: 'Back ordered' }, { label: 'Partly shipped' }], transitions: [{ label: 'Back order', from: 'Released', to: 'Back ordered' }, { label: 'Ship part', from: 'Back ordered', to: 'Partly shipped' }] }) },
    { id: 'S04 staff approve a sale order before it is confirmed', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'a declared permission that no evaluator binds is refused unless it is explicitly acknowledged as unbound', keep: false,
        build: () => ({ kind: 'requireApproval', entity: exports.SO, action: 'Confirm order' }) },
    { id: 'S05 an order cannot be confirmed when the customer is over the credit limit or on hold (a rule that reads the customer)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'Bind the rule to active create and update operations for this record type.', keep: false,
        build: () => ({ kind: 'addValidation', rule: { kind: 'validationRule', schemaVersion: 'v6', ruleId: `${exports.NS}:rule.custom_so_credit`, targetId: exports.SO, boundOperationIds: [`${exports.NS}:operation.sales_order_release`],
                trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' }, absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
                message: 'Over the credit limit.', fieldAnchors: [(0, exports.fp)('field', 'sales_order_customer_party_id')],
                predicate: { schemaVersion: 'v6', kind: 'comparison', operator: 'equal', left: { schemaVersion: 'v6', kind: 'path', relationIds: [(0, exports.fp)('relation', 'sales_order_customer')], fieldId: (0, exports.fp)('field', 'party_credit_hold') }, right: { schemaVersion: 'v6', kind: 'literal', scalar: { kind: 'boolean', value: false } } } } }) },
    { id: 'S06 an open-orders list (Released); there is no back-order state or quantity to filter on', kind: 'saveListView', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: (a) => ({ kind: 'saveListView', surface: exports.orderList, label: 'Open orders', columns: [`${exports.NS}:list_column.sales_order_list_number`], sort: [], filters: [{ field: derivedStateField(a, 'sales_order'), value: 'Released' }] }) },
    { id: 'S07 a customer return (RMA) record: customer, original order, reason, lines, Requested -> Approved -> Received -> Credited', kind: 'addRecordType + addLink + addLineTable + declareLifecycle + requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Customer return', [{ label: 'Original order', type: 'text' }, { label: 'Reason', type: 'longText' }, { label: 'Restock', type: 'yesNo' }]),
                { kind: 'addLink', entity: (0, exports.ent)('customer_return'), label: 'Customer', target: exports.PARTY, required: true },
                { kind: 'addLink', entity: (0, exports.ent)('customer_return'), label: 'Return to', target: (0, exports.fp)('entity', 'location'), required: false },
                { kind: 'addLineTable', entity: (0, exports.ent)('customer_return'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, (0, exports.dec)('Quantity', 3), { label: 'Condition', type: 'choice', options: ['Resalable', 'Damaged'] }] },
                { kind: 'addLink', entity: (0, exports.ent)('customer_return_lines'), label: 'Item', target: exports.ITEM, required: true },
                (0, exports.lifecycle)((0, exports.ent)('customer_return'), ['Requested', 'Approved', 'Received', 'Credited', 'Rejected'], [['Approve', 'Requested', 'Approved'], ['Reject', 'Requested', 'Rejected'], ['Receive', 'Approved', 'Received'], ['Credit', 'Received', 'Credited']]),
                { kind: 'requireApproval', entity: (0, exports.ent)('customer_return'), action: 'Approve' },
            ] }) },
    // Re-recorded (APPROVAL-COMPOSES-1 review fix): a return with staff approval takes the line-stock change only with take steps reached through the approval (Approved, Received), so nothing moves before the approval; without steps apply refuses. This row is NOT met: Take takes goods OUT; putting returned goods back IN by receipt is the receive side, still open (a listed follow-up).
    { id: 'S08 receiving the returned goods puts them back in stock (a stock move from the return)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: (0, exports.ent)('customer_return'), lines: (0, exports.rel)('customer_return_lines_parent'), noun: 'goods',
            item: (0, exports.rel)('customer_return_lines_item'), quantity: (0, exports.fld)('customer_return_lines_quantity'), location: { on: 'header', link: (0, exports.rel)('customer_return_return_to') },
            take: { when: 'button', inStates: [`${exports.NS}:state.custom_customer_return_approved`, `${exports.NS}:state.custom_customer_return_received`] }, costing: 'quantityOnly' }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
    { id: 'S09 the return raises a customer credit (a credit note from the return)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a company-owned record type you built as the record to create.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise credit', source: (0, exports.ent)('customer_return'),
            target: { kind: 'create', entity: (0, exports.fp)('entity', 'customer_credit'), backLink: (0, exports.rel)('customer_return_customer'), header: [] } }) },
    // BUILTIN-LINKS-2 closed: the built-in sale order is a Raise source (by shape); its lines are copied into the purchase order's own create, each line's unit checked against its item at the press, the supplier from a field the owner added and fills with the party picker.
    // Review fix (announce 6): drafted; test/unit/builtin-links-2.test.ts has the scripted drafter draft this button byte for byte with the screen form.
    { id: 'S10 drop ship: a sale order line raises a purchase order to the supplier', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                { ...(0, exports.addField)(exports.SO, { label: 'Drop ship supplier', type: 'text' }), pickFrom: (0, exports.fp)('entity', 'party') },
                { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: exports.SO,
                    target: { kind: 'create', entity: exports.PO,
                        header: [{ from: (0, exports.fld)('sales_order_drop_ship_supplier'), to: (0, exports.fp)('field', 'purchase_order_supplier_party_id') }, { from: (0, exports.fp)('field', 'sales_order_currency'), to: (0, exports.fp)('field', 'purchase_order_currency') }],
                        lines: { from: (0, exports.fp)('relation', 'sales_order_line_order'), to: (0, exports.fp)('relation', 'purchase_order_line_order'),
                            map: [{ from: (0, exports.fp)('field', 'sales_order_line_item_id'), to: (0, exports.fp)('field', 'purchase_order_line_item_id') }, { from: (0, exports.fp)('field', 'sales_order_line_ordered_quantity'), to: (0, exports.fp)('field', 'purchase_order_line_ordered_quantity') }] },
                        repeat: 'once' } },
            ] }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
    { id: 'S11 special order: a custom Special order record raises a purchase order', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Release, so the new record points back.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: (0, exports.ent)('release'),
            target: { kind: 'create', entity: exports.PO, backLink: (0, exports.rel)('release_agreement'), header: [] } }) },
    // ======== 5. BUYING: the purchase order the owner already has, adapted ========
    { id: 'P01 purchase order: ship via, confirmed ETA, supplier acknowledged', kind: 'addField', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.addField)(exports.PO, { label: 'Ship via', type: 'text' }),
                (0, exports.addField)(exports.PO, { label: 'Confirmed ETA', type: 'date' }),
                (0, exports.addField)(exports.PO, { label: 'Supplier acknowledged', type: 'yesNo' }),
            ] }) },
    { id: 'P02 staff approve a purchase order before it is released', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'requireApproval', entity: exports.PO, action: 'Release order' }) },
    { id: 'P03 Supplier agreement (blanket purchase order) with Lines and a Release record linked to the purchase order', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Supplier agreement', [{ label: 'Valid to', type: 'date' }]),
                { kind: 'addLink', entity: (0, exports.ent)('supplier_agreement'), label: 'Supplier', target: exports.PARTY, required: true },
                { kind: 'addLineTable', entity: (0, exports.ent)('supplier_agreement'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, (0, exports.dec)('Committed quantity', 3), (0, exports.dec)('Agreed cost')] },
                { kind: 'addLink', entity: (0, exports.ent)('supplier_agreement_lines'), label: 'Item', target: exports.ITEM, required: true },
                (0, exports.record)('Supplier release', [(0, exports.dec)('Quantity', 3)]),
                { kind: 'addLink', entity: (0, exports.ent)('supplier_release'), label: 'Supplier agreement', target: (0, exports.ent)('supplier_agreement'), required: true },
                { kind: 'addLink', entity: (0, exports.ent)('supplier_release'), label: 'Purchase order', target: exports.PO, required: false },
            ] }) },
    // BUILTIN-LINKS-1 closed: an optional link on the built-in order to a record type the owner built.
    { id: 'P04 the purchase order says which supplier agreement it releases against (a link on the built-in purchase order)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'addLink', entity: exports.PO, label: 'Supplier agreement', target: (0, exports.ent)('supplier_agreement'), required: false }) },
    { id: 'P05 the purchase order cost comes from the supplier agreement price', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addPriceSource".',
        build: () => ({ kind: 'addPriceSource', entity: exports.PO, source: (0, exports.ent)('supplier_agreement_lines') }) },
    { id: 'P06 receiving: carrier, condition of the load, packing slip photo (fields on the goods receipt)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.goods_receipt is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'goods_receipt'), { label: 'Carrier', type: 'text' }) },
    { id: 'P07 receiving exception: short, damaged, wrong item (a record linked to the goods receipt)', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Receiving exception', [{ label: 'Kind', type: 'choice', options: ['Short', 'Damaged', 'Wrong item'] }, (0, exports.dec)('Quantity', 3)]),
                { kind: 'addLink', entity: (0, exports.ent)('receiving_exception'), label: 'Goods receipt', target: (0, exports.fp)('entity', 'goods_receipt'), required: true },
                (0, exports.lifecycle)((0, exports.ent)('receiving_exception'), ['Open', 'Claimed', 'Closed'], [['Claim', 'Open', 'Claimed'], ['Close', 'Claimed', 'Closed']]),
            ] }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
    { id: 'P08 a supplier release raises the purchase order (Supplier release -> purchase order)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Supplier release, so the new record points back.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: (0, exports.ent)('supplier_release'),
            target: { kind: 'create', entity: exports.PO, backLink: (0, exports.rel)('supplier_release_purchase_order'), header: [] } }) },
    // ======== 6. STOCK ========
    { id: 'I01 a field on the stock count (counter name, area)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.stock_count is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'stock_count'), { label: 'Area', type: 'text' }) },
    { id: 'I02 a Count schedule record: warehouse, how often, next due', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Count schedule', [{ label: 'Every (days)', type: 'number' }, { label: 'Next due', type: 'date' }]),
                { kind: 'addLink', entity: (0, exports.ent)('count_schedule'), label: 'Warehouse', target: (0, exports.fp)('entity', 'location'), required: true },
            ] }) },
    { id: 'I03 a stock transfer request between warehouses: from, to, Lines (item, quantity), approved, then moved', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Transfer request', []),
                { kind: 'addLink', entity: (0, exports.ent)('transfer_request'), label: 'From', target: (0, exports.fp)('entity', 'location'), required: true },
                { kind: 'addLink', entity: (0, exports.ent)('transfer_request'), label: 'To', target: (0, exports.fp)('entity', 'location'), required: true },
                { kind: 'addLineTable', entity: (0, exports.ent)('transfer_request'), label: 'Lines', fields: [{ label: 'Description', type: 'text' }, (0, exports.dec)('Quantity', 3)] },
                { kind: 'addLink', entity: (0, exports.ent)('transfer_request_lines'), label: 'Item', target: exports.ITEM, required: true },
                (0, exports.lifecycle)((0, exports.ent)('transfer_request'), ['Requested', 'Approved', 'Moved'], [['Approve', 'Requested', 'Approved'], ['Move', 'Approved', 'Moved']]),
            ] }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter, and it drafts this variant.
    { id: 'I04 moving the stock when the transfer request is Moved (a stock move from the request)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: (0, exports.ent)('transfer_request'), lines: (0, exports.rel)('transfer_request_lines_parent'), noun: 'goods',
            item: (0, exports.rel)('transfer_request_lines_item'), quantity: (0, exports.fld)('transfer_request_lines_quantity'), location: { on: 'header', link: (0, exports.rel)('transfer_request_from') },
            take: { when: 'button' }, costing: 'quantityOnly' }) },
    { id: 'I05 low-stock alert: raise a purchase order when stock falls under the reorder point', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addReorderTrigger".',
        build: () => ({ kind: 'addReorderTrigger', item: exports.ITEM }) },
    // ======== 7. COUNTER SALE, CARD AND CASH ========
    { id: 'K01 receipt for a counter sale (a document template on the built-in sale order)', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'invalid', text: 'documentKind: Invalid option: expected one of "quote"|"purchaseOrder"|"invoice"|"workOrder"|"contract"|"customerStatement"|"label"', keep: false,
        build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: `${exports.NS}:template.custom_receipt`, revisionId: `${exports.NS}:revision.custom_receipt_1`, previousRevisionId: null, entityId: exports.SO, label: 'Receipt', documentKind: 'receipt', headerQueryId: `${exports.NS}:query.sales_order_get`, identityFieldId: (0, exports.fp)('field', 'sales_order_number'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Receipt' }], pageNumbers: true }) },
    { id: 'K02 take a card payment through Stripe on a counter sale or an invoice', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCardCollection".',
        build: () => ({ kind: 'declareCardCollection', receiptEntity: (0, exports.fp)('entity', 'customer_payment'), channels: ['payLink', 'counterTap'] }) },
    { id: 'K03 a Till session record (opening float, closing count, difference)', kind: 'addRecordType + declareLifecycle', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Till session', [(0, exports.dec)('Opening float'), (0, exports.dec)('Counted cash'), (0, exports.dec)('Expected cash')]),
                (0, exports.lifecycle)((0, exports.ent)('till_session'), ['Open', 'Closed'], [['Close', 'Open', 'Closed']]),
            ] }) },
    { id: 'K04 the till session totals the cash payments taken in it (a link on the built-in payment)', kind: 'addLink', drafter: true, expect: 'unsupported', text: 'A link can be added when a record type is first created, or later to a record type or line table you built, or to a shared built-in record such as an item or location (optional only, to a record type you built)', keep: false,
        build: () => ({ kind: 'addLink', entity: (0, exports.fp)('entity', 'customer_payment'), label: 'Till session', target: (0, exports.ent)('till_session'), required: false }) },
    { id: 'K05 a field on the built-in payment (card last four, terminal)', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.customer_payment is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.', keep: false,
        build: () => (0, exports.addField)((0, exports.fp)('entity', 'customer_payment'), { label: 'Card last four', type: 'text' }) },
    // ======== 8. CUSTOMER MESSAGES ========
    { id: 'N01 tell the customer when an order ships, by message type (order confirmed, shipped, back ordered, invoice, statement)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCustomerMessage".',
        build: () => ({ kind: 'declareCustomerMessage', messageType: 'orderShipped', entity: exports.SO, channel: 'email' }) },
    { id: 'N01b agreement document template (what the customer sees)', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: `${exports.NS}:template.custom_agreement`, revisionId: `${exports.NS}:revision.custom_agreement_1`, previousRevisionId: null, entityId: (0, exports.ent)('agreement'), label: 'Agreement', documentKind: 'contract', headerQueryId: `${exports.NS}:query.custom_agreement_get`, identityFieldId: (0, exports.fld)('agreement_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Agreement' }, { kind: 'field', label: 'Name', fieldId: (0, exports.fld)('agreement_name') }], pageNumbers: true }) },
    { id: 'N02 customer approve / decline link on an agreement', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'declareCustomerLink', schemaVersion: 'northstar.customer-link/v1', definitionId: `${exports.NS}:customer_link.custom_agreement_decide`, label: 'Agreement', entityId: (0, exports.ent)('agreement'), contactRelationId: (0, exports.rel)('agreement_customer'), maximumLifetimeHours: 24,
            purpose: { kind: 'decide', templateId: `${exports.NS}:template.custom_agreement`, revisionId: `${exports.NS}:revision.custom_agreement_1`, disclosedFieldIds: [(0, exports.fld)('agreement_name')], includeCompanyName: true, approveOperationId: `${exports.NS}:operation.custom_agreement_action_accept`, declineOperationId: `${exports.NS}:operation.custom_agreement_action_decline` } }) },
    { id: 'N03 customer view link (order / agreement status page)', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'declareCustomerLink', schemaVersion: 'northstar.customer-link/v1', definitionId: `${exports.NS}:customer_link.custom_agreement_view`, label: 'Agreement status', entityId: (0, exports.ent)('agreement'), contactRelationId: (0, exports.rel)('agreement_customer'), maximumLifetimeHours: 24,
            purpose: { kind: 'view', templateId: `${exports.NS}:template.custom_agreement`, revisionId: `${exports.NS}:revision.custom_agreement_1`, disclosedFieldIds: [(0, exports.fld)('agreement_name')], includeCompanyName: true } }) },
    // ======== 9. THE OWNER'S LISTS AND NUMBERS ========
    { id: 'L01 an Active agreements list', kind: 'saveListView', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: (a) => ({ kind: 'saveListView', surface: listSurfaceOf(a, 'agreement'), label: 'Active agreements', columns: [firstColumn(a, listSurfaceOf(a, 'agreement'))], sort: [], filters: [{ field: derivedStateField(a, 'agreement'), value: 'Active' }] }) },
];
function listSurfaceOf(a, entity) {
    return a.surfaces
        .map((x) => String(x.surfaceId))
        .find((id) => id === `${exports.NS}:surface.custom_${entity}_list`);
}
function firstColumn(a, surfaceId) {
    const surface = a.surfaces.find((x) => x.surfaceId === surfaceId);
    return String(surface.list.columns[0].columnId);
}
/** A custom entity's lifecycle state field (derived from its state machine). */
function derivedStateField(a, entity) {
    const id = entity.includes(':') ? entity : (0, exports.ent)(entity);
    const machine = a.stateMachines.find((m) => m.entity.targetId === id ||
        m.entity.targetId === `${exports.NS}:entity.${entity}`);
    return `${exports.NS}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
}
function stateFieldOf(a, entity) {
    return derivedStateField(a, entity);
}

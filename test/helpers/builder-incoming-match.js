"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.attemptDeliveryMatch = attemptDeliveryMatch;
exports.pricedReceiptSetup = pricedReceiptSetup;
exports.pricedChargeSetup = pricedChargeSetup;
exports.stockBillSetup = stockBillSetup;
exports.proposeReceiptCharge = proposeReceiptCharge;
exports.previewReceiptCharge = previewReceiptCharge;
exports.incomingMatch = incomingMatch;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const builder_payable_js_1 = require("./builder-payable.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const ns = 'northstar.app:';
const bill = ns + 'entity.custom_supplier_bill';
const order = ns + 'entity.custom_incoming_requests';
const delivery = ns + 'entity.custom_intake';
const billField = (key) => ns + 'field.custom_supplier_bill_lines_' + key;
const requestField = (key) => ns + 'field.custom_incoming_requests_lines_' + key;
const deliveryRelationId = ns + 'relation.custom_supplier_bill_lines_delivery';
const orderLink = ns + 'relation.custom_supplier_bill_lines_request';
const change = (value) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(value));
// Reuse the payable definition, adding the quantity and rate the bill charges
// and the link to the source. Keep the declaration path all the way through.
function supplierBill(consumeDelivery, path) {
    const members = (0, builder_payable_js_1.supplierDocument)(true).map((m) => index_js_2.CustomizationPatchSchema.parse(m));
    const lifecycle = members.find((m) => m.kind === 'declareLifecycle');
    const lines = members.find((m) => m.kind === 'addLineTable');
    strict_1.default.ok(lifecycle && lines);
    return change({
        kind: 'changeSet',
        patches: [
            ...members.filter((m) => m.kind === 'addRecordType'),
            {
                ...lines,
                fields: [
                    ...lines.fields,
                    {
                        label: 'Billed',
                        type: 'exactDecimal',
                        precision: 29,
                        scale: 9,
                        required: true,
                    },
                    {
                        label: 'Price',
                        type: 'exactDecimal',
                        precision: 38,
                        scale: 18,
                        required: true,
                    },
                    { label: 'Unit', type: 'text', required: true },
                ],
            },
            {
                kind: 'addLink',
                entity: bill + '_lines',
                label: 'Request',
                target: path?.orderLineEntityId ?? order + '_lines',
                required: true,
            },
            ...(consumeDelivery
                ? [
                    {
                        kind: 'addLink',
                        entity: bill + '_lines',
                        label: 'Delivery',
                        target: path?.deliveryLineEntityId ?? delivery + '_lines',
                        required: true,
                    },
                ]
                : []),
            {
                ...lifecycle,
                ...(consumeDelivery === true && {
                    progress: {
                        sourceLink: deliveryRelationId,
                        quantity: billField('billed'),
                        unit: billField('unit'),
                        apply: 'Issue',
                        undo: 'Void',
                        cap: {
                            kind: 'stored',
                            quantity: ns + 'field.custom_intake_lines_quantity',
                            unit: ns + 'field.custom_intake_lines_unit',
                        },
                    },
                }),
            },
            ...members.filter((m) => !['addRecordType', 'declareLifecycle', 'addLineTable'].includes(m.kind)),
        ],
    });
}
const setup = (consumeDelivery) => [
    change((0, builder_payable_js_1.incomingRequest)('Intake')),
    supplierBill(consumeDelivery),
];
function attemptDeliveryMatch() {
    return (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, setup(true), undefined, true);
}
const chargeLine = {
    quantityFieldId: billField('billed'),
    unitPriceFieldId: billField('price'),
    unitFieldId: billField('unit'),
};
const chargeFields = () => ({
    line: chargeLine,
    order: {
        relationId: orderLink,
        quantityFieldId: requestField('expected'),
        unitPriceFieldId: requestField('unit_rate'),
        unitFieldId: requestField('unit'),
        parentRelationId: ns + 'relation.custom_incoming_requests_lines_parent',
        currencyFieldId: ns + 'field.custom_incoming_requests_currency',
    },
});
// A real priced receipt supplies the earlier delivery-to-order allocation.
// The proposed charge stays separate until the issue and void operations
// can own the second allocation. No progress is installed on the bill.
function pricedReceiptSetup(flow = 'incoming', requestAmount = true) {
    const staff = flow !== 'incoming';
    const location = ns + 'entity.location';
    const reference = {
        label: staff ? 'Product' : 'Material',
        target: ns + 'entity.item',
    };
    const plan = change((0, index_js_2.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, location, staff ? 'Source requests' : 'Incoming requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: staff ? 'Requested' : 'Expected',
        columns: [
            { label: 'Unit', format: 'shortCode' },
            { label: 'Unit rate', format: 'exactDecimal' },
            ...(requestAmount
                ? [{ label: 'Amount', format: 'money' }]
                : []),
        ],
        ...(flow !== 'staff' && {
            headerReference: { label: 'Supplier', target: ns + 'entity.party' },
        }),
        reference,
        stock: 'supply',
    }));
    const source = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [plan], undefined, true);
    strict_1.default.ok(source.status === 'applied', JSON.stringify(source.status === 'applied' ? null : source));
    const receipt = (0, index_js_2.draftLinkedDocument)(source.authored, location, staff ? 'Arrivals' : 'Intake', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: staff ? 'Arrived' : 'Quantity',
        reference,
        headerReference: {
            label: 'Source',
            target: staff ? ns + 'entity.custom_source_requests' : order,
        },
        stock: 'receiveAgainstSupplyWithCost',
    });
    strict_1.default.ok(receipt, 'priced intake requires one supply plan');
    const routed = (0, index_js_2.applyCustomizationPatches)(source.authored, [change(receipt)], undefined, true);
    strict_1.default.ok(routed.status === 'applied', JSON.stringify(routed.status === 'applied' ? null : routed));
    const path = (0, index_js_1.postedDeliveryPath)((0, index_js_1.normalizeApplicationPackage)(routed.authored), (staff ? ns + 'entity.custom_arrivals' : delivery) + '_lines');
    strict_1.default.ok(path);
    return { receiptSource: routed.authored, path };
}
function pricedChargeSetup(flow = 'incoming') {
    const { receiptSource, path } = pricedReceiptSetup(flow);
    const { authored, revision } = pricedCharge(receiptSource, path);
    return {
        receiptSource,
        billDraft: supplierBill('linkOnly', path),
        authored,
        revision,
        rule: chargeRule(revision, path),
        deliveryRelationId,
    };
}
// Vary individual posting inputs for the binder tests.
function stockBillSetup(flow = 'incoming') {
    const { receiptSource, billDraft, revision, rule } = pricedChargeSetup(flow === 'staff' ? 'staffWithSupplier' : flow);
    strict_1.default.ok(billDraft.kind === 'changeSet');
    const post = billDraft.patches.find((m) => m.kind === 'declareOpenItemPosting');
    strict_1.default.ok(post);
    const line = ns + 'entity.custom_supplier_bill_lines';
    const product = ns + 'relation.custom_supplier_bill_lines_goods';
    const stockLines = {
        itemFieldId: product,
        receiptLink: ns + 'relation.custom_supplier_bill_lines_delivery',
        quantityFieldId: ns + 'field.custom_supplier_bill_lines_billed',
    };
    const goods = {
        kind: 'addLink',
        entity: line,
        label: 'Goods',
        target: ns + 'entity.item',
        required: true,
    };
    const create = (role, link = goods) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [...billDraft.patches.filter((m) => m !== post), link, role],
    }));
    const attempt = (patch) => (0, index_js_2.applyCustomizationPatches)(receiptSource, [patch], undefined, true);
    return {
        receiptSource,
        revision,
        rule,
        post,
        stockLines,
        goods,
        create,
        attempt,
    };
}
function pricedCharge(authored, path) {
    const built = (0, index_js_2.applyCustomizationPatches)(authored, [supplierBill('linkOnly', path)], undefined, true);
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built.status === 'applied' ? null : built));
    const revision = (0, index_js_1.normalizeApplicationPackage)(built.authored);
    strict_1.default.ok(revision.languageVersion === 'v6');
    return { authored: built.authored, revision };
}
function chargeRule(revision, path) {
    const field = (entity, suffix) => {
        const matches = revision.fields.filter((f) => f.entity.targetId === entity &&
            f.lifecycle === 'active' &&
            f.fieldId.endsWith(suffix));
        strict_1.default.equal(matches.length, 1, 'expected one ' + suffix + ' field on ' + entity);
        return matches[0].fieldId;
    };
    const permission = revision.permissions.find((p) => p.permissionId === ns + 'permission.custom_supplier_bill_action_issue' &&
        p.resource.targetId === bill &&
        p.action === 'transition');
    strict_1.default.ok(permission);
    const rule = {
        schemaVersion: 'v6',
        version: 1,
        matchId: ns + 'match.custom_supplier_bill',
        entityId: bill,
        line: chargeLine,
        order: {
            relationId: orderLink,
            quantityFieldId: path.orderQuantityFieldId,
            unitPriceFieldId: field(path.orderLineEntityId, '_unit_rate'),
            unitFieldId: path.orderUnitFieldId,
            parentRelationId: path.orderParentRelationId,
            currencyFieldId: field(path.orderEntityId, '_currency'),
        },
        delivery: {
            progressLinkId: ns + 'link.custom_supplier_bill',
            unitCostFieldId: path.deliveryUnitCostFieldId,
            currencyFieldId: path.deliveryCurrencyFieldId,
        },
        priceBasis: 'deliveryCostElseOrder',
        toleranceSettingId: ns + 'setting.custom_supplier_bill_match_tolerance',
        deciderPermissionId: permission.permissionId,
    };
    return rule;
}
// Add only the draft bill to the published source and receipt definitions.
function proposeReceiptCharge(definition, path) {
    const authored = (0, index_js_1.canonicalAuthoredProjection)(definition);
    return previewReceiptCharge(pricedCharge(authored, path).revision, path);
}
// A stored bill uses the verified release directly, without adding a second bill.
function previewReceiptCharge(revision, path, orderAccountRelationId) {
    const preview = (0, index_js_1.previewPostedCharge)(revision, chargeRule(revision, path), deliveryRelationId, ns + 'measure.custom_supplier_bill', orderAccountRelationId);
    strict_1.default.ok(preview, 'the proposed bill could not charge the published receipt');
    strict_1.default.deepEqual(preview.source, path);
    return preview;
}
function incomingMatch() {
    const patches = setup(false);
    const base = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, patches, undefined, true);
    strict_1.default.ok(base.status === 'applied', JSON.stringify(base.status === 'applied' ? null : base));
    const permission = (0, index_js_1.normalizeApplicationPackage)(base.authored).permissions.find((p) => p.resource.targetId === bill && p.action === 'transition');
    strict_1.default.ok(permission);
    const rule = change({
        kind: 'declareDocumentMatch',
        schemaVersion: 'v6',
        entity: bill,
        ...chargeFields(),
        priceBasis: 'order',
        deciderPermissionId: permission.permissionId,
    });
    const result = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [...patches, rule], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(result.authored, (0, index_js_2.customPermissionBindings)(result.authored));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    const revision = (0, index_js_1.normalizeApplicationPackage)(result.authored);
    strict_1.default.ok(revision.languageVersion === 'v6');
    const bound = (0, index_js_1.bindDocumentMatches)(revision);
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const match = bound.matches.get(bill);
    const payable = revision.openItems?.find((item) => item.entityId === bill);
    const intake = revision.progressLinks?.find((link) => link.targetHeaderType === delivery);
    strict_1.default.ok(match && payable?.lines && intake);
    const measure = revision.progressMeasures?.find((m) => m.id === intake.measureId);
    strict_1.default.equal(measure?.sourceLineType, order + '_lines');
    strict_1.default.equal(measure?.sourceParentRelation, match.order.parentRelationId);
    // Read the effective Buying worklist. A progress link alone could just
    // as easily refer to a demand plan or to lines that never affect stock.
    const flows = (0, index_js_1.itemFlowsOf)(revision).filter((flow) => flow.parentRelationId === match.order.parentRelationId);
    strict_1.default.equal(flows.length, 1);
    const [plan] = flows;
    strict_1.default.ok(plan);
    strict_1.default.equal(plan.direction, 'supply');
    strict_1.default.equal(plan.quantityFieldId, match.order.quantityFieldId);
    strict_1.default.equal(revision.queries.find((q) => q.queryId === plan.lineQueryId)?.sourceEntity
        .targetId, order + '_lines');
    const target = (relation) => revision.relations.find((r) => r.relationId === relation)?.targetEntity
        .targetId;
    strict_1.default.equal(target(match.order.relationId), order + '_lines');
    strict_1.default.equal(target(ns + 'relation.custom_incoming_requests_supplier'), ns + 'entity.party');
    strict_1.default.equal(target(payable.counterpartyRelationId), ns + 'entity.party');
    strict_1.default.deepEqual(measure?.cap, {
        kind: 'storedField',
        fieldId: match.order.quantityFieldId,
    });
    strict_1.default.equal(measure?.unitField, match.order.unitFieldId);
    strict_1.default.equal(payable.direction, 'payable');
    strict_1.default.equal(payable.side, 'debit');
    return {
        match,
        amount: payable.lines.amountFieldId,
        currency: payable.currencyFieldId,
    };
}

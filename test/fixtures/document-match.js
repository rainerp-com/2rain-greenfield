"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ids = exports.SHOP = exports.MILL = void 0;
exports.matchPatches = matchPatches;
exports.matchCustomized = matchCustomized;
exports.withDeliveryProgress = withDeliveryProgress;
exports.issuePermission = issuePermission;
exports.matchDeclaration = matchDeclaration;
/**
 * P2P-1: two unrelated tenant-built document families for the match rule,
 * built with the same Customize members a business uses (design read
 * amendment 2: one is sales-side). Each has an order with priced lines, a
 * delivery whose lines name an order line, and a charging document (an open
 * item with lines) whose lines name an order line and a delivery line. The
 * progress measure and link the delivery source names are added as data, as
 * X31's fixture does. Nothing here is code under packages/.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const customization = __importStar(require("../../packages/customization/src/index.js"));
/** A fabricator buying steel: purchasing-shaped, payable. */
exports.MILL = {
    party: 'Mill',
    order: 'Material request',
    delivery: 'Yard intake',
    charge: 'Mill bill',
    direction: 'payable',
};
/** A distributor selling: sales-shaped, receivable. */
exports.SHOP = {
    party: 'Client',
    order: 'Client order',
    delivery: 'Dispatch',
    charge: 'Client invoice',
    direction: 'receivable',
};
const NS = 'northstar.app';
const local = (label) => 'custom_' + label.toLowerCase().replaceAll(' ', '_');
const ids = (v) => {
    const e = (label) => `${NS}:entity.${local(label)}`;
    const f = (label, name) => `${NS}:field.${local(label)}_${name}`;
    const r = (label, name) => `${NS}:relation.${local(label)}_${name}`;
    const lines = (label) => `${label} lines`;
    return {
        party: e(v.party),
        order: e(v.order),
        orderLines: e(v.order) + '_lines',
        delivery: e(v.delivery),
        deliveryLines: e(v.delivery) + '_lines',
        charge: e(v.charge),
        chargeLines: e(v.charge) + '_lines',
        orderField: (name) => f(lines(v.order), name),
        orderCurrency: f(v.order, 'currency'),
        orderParent: r(lines(v.order), 'parent'),
        deliveryField: (name) => f(lines(v.delivery), name),
        deliveryCurrency: f(v.delivery, 'currency'),
        deliveryParent: r(lines(v.delivery), 'parent'),
        chargeField: (name) => f(lines(v.charge), name),
        chargeHeader: (name) => f(v.charge, name),
        chargeParent: r(lines(v.charge), 'parent'),
        chargeOrderLine: r(lines(v.charge), 'order_line'),
        chargeDeliveryLine: r(lines(v.charge), 'delivery_line'),
        measure: `${NS}:measure.${local(v.delivery)}_delivered`,
        link: `${NS}:link.${local(v.charge)}_delivered`,
        issue: `${NS}:transition.${local(v.charge)}_issue`,
        void: `${NS}:transition.${local(v.charge)}_void`,
        state: (name) => `${NS}:state.${local(v.charge)}_${name}`,
    };
};
exports.ids = ids;
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
function matchPatches(v) {
    const id = (0, exports.ids)(v);
    const header = (label, extra = []) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            ...extra,
        ],
    });
    return [
        {
            kind: 'addRecordType',
            label: v.party,
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        header(v.order),
        {
            kind: 'addLineTable',
            entity: id.order,
            label: 'Lines',
            fields: [
                { label: 'Quantity', type: 'decimal', scale: 4 },
                { label: 'Unit price', type: 'decimal', scale: 4 },
                { label: 'Discount', type: 'decimal', scale: 2 },
                { label: 'Unit', type: 'text' },
            ],
        },
        header(v.delivery),
        {
            kind: 'addLineTable',
            entity: id.delivery,
            label: 'Lines',
            fields: [
                { label: 'Quantity', type: 'decimal', scale: 4 },
                { label: 'Unit cost', type: 'decimal', scale: 4 },
                { label: 'Unit', type: 'text' },
            ],
        },
        header(v.charge, [
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
                label,
                ...money,
            })),
        ]),
        {
            kind: 'declareLifecycle',
            entity: id.charge,
            initial: 'Draft',
            states: [
                { label: 'Draft' },
                { label: 'Open' },
                { label: 'Partially settled' },
                { label: 'Settled' },
                { label: 'Void' },
            ],
            transitions: [
                { label: 'Issue', from: 'Draft', to: 'Open' },
                { label: 'Void', from: 'Open', to: 'Void' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: id.charge,
            label: 'Lines',
            fields: [
                { label: 'Quantity', type: 'decimal', scale: 4 },
                { label: 'Unit price', type: 'decimal', scale: 4 },
                { label: 'Discount', type: 'decimal', scale: 2 },
                { label: 'Unit', type: 'text' },
                { label: 'Class', type: 'text' },
                // A class as a choice, and a decimal the binder must not take for
                // a price once a derived value computes it (P2P-1 review 5).
                {
                    label: 'Kind',
                    type: 'choice',
                    options: ['Goods', 'Service', 'Freight'],
                },
                { label: 'Net price', type: 'decimal', scale: 4 },
                { label: 'Amount', ...money },
            ],
        },
        {
            kind: 'addLink',
            entity: id.charge,
            label: v.party,
            target: id.party,
            required: true,
        },
        {
            kind: 'addLink',
            entity: id.chargeLines,
            label: 'Order line',
            target: id.orderLines,
            required: true,
        },
        {
            kind: 'addLink',
            entity: id.chargeLines,
            label: 'Delivery line',
            target: id.deliveryLines,
            required: true,
        },
        {
            kind: 'declareOpenItem',
            entity: id.charge,
            direction: v.direction,
            side: 'debit',
            counterparty: `${NS}:relation.${local(v.charge)}_${local(v.party).slice('custom_'.length)}`,
            currencyField: id.chargeHeader('currency'),
            numberField: id.chargeHeader('number'),
            subtotalField: id.chargeHeader('subtotal'),
            totalField: id.chargeHeader('total'),
            appliedField: id.chargeHeader('applied'),
            balanceField: id.chargeHeader('balance'),
            lines: {
                relation: id.chargeParent,
                amountField: id.chargeField('amount'),
            },
            states: {
                draft: id.state('draft'),
                open: id.state('open'),
                partiallySettled: id.state('partially_settled'),
                settled: id.state('settled'),
                void: id.state('void'),
            },
            issue: id.issue,
            void: id.void,
            numbering: { prefix: 'DOC' },
        },
    ];
}
function matchCustomized(v, extra = []) {
    const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
    const result = customization.applyCustomizationPatches(base, [...matchPatches(v), ...extra].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return {
        authored: result.authored,
        bindings: result.permissionBindings,
    };
}
/** The progress measure and link a delivery source names, as data (X31). */
function withDeliveryProgress(authored, v) {
    const id = (0, exports.ids)(v);
    authored.progressMeasures = [
        {
            id: id.measure,
            sourceLineType: id.deliveryLines,
            sourceParentRelation: id.deliveryParent,
            unitField: id.deliveryField('unit'),
            cap: { kind: 'storedField', fieldId: id.deliveryField('quantity') },
        },
    ];
    authored.progressLinks = [
        {
            id: id.link,
            measureId: id.measure,
            targetHeaderType: id.charge,
            targetLineType: id.chargeLines,
            lineParentRelation: id.chargeParent,
            sourceRelation: id.chargeDeliveryLine,
            quantityField: id.chargeField('quantity'),
            unitField: id.chargeField('unit'),
            applyTransition: id.issue,
            undoTransition: id.void,
        },
    ];
    return authored;
}
/** The transition permission on the charging type that issues it. */
function issuePermission(authored, v) {
    const id = (0, exports.ids)(v);
    const permission = authored.permissions.find((p) => p.action === 'transition' && p.resource.targetId === id.charge);
    strict_1.default.ok(permission, 'the charging type has a transition permission');
    return String(permission.permissionId);
}
/** A full match declaration on the vocabulary's charging document. */
function matchDeclaration(authored, v, overrides = {}) {
    const id = (0, exports.ids)(v);
    return {
        schemaVersion: 'v6',
        matchId: `${NS}:match.${local(v.charge)}`,
        version: 1,
        entityId: id.charge,
        line: {
            quantityFieldId: id.chargeField('quantity'),
            unitPriceFieldId: id.chargeField('unit_price'),
            discountFieldId: id.chargeField('discount'),
            classFieldId: id.chargeField('class'),
            unitFieldId: id.chargeField('unit'),
        },
        order: {
            relationId: id.chargeOrderLine,
            unitPriceFieldId: id.orderField('unit_price'),
            discountFieldId: id.orderField('discount'),
            quantityFieldId: id.orderField('quantity'),
            unitFieldId: id.orderField('unit'),
            parentRelationId: id.orderParent,
            currencyFieldId: id.orderCurrency,
        },
        delivery: {
            progressLinkId: id.link,
            unitCostFieldId: id.deliveryField('unit_cost'),
            currencyFieldId: id.deliveryCurrency,
        },
        priceBasis: 'deliveryCostElseOrder',
        twoWayClasses: ['service', 'freight'],
        toleranceSettingId: `${NS}:setting.${local(v.charge)}_match_tolerance`,
        deciderPermissionId: issuePermission(authored, v),
        ...overrides,
    };
}

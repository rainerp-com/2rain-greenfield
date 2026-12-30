"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_ACTION_CASES = exports.planOf = void 0;
exports.stockActionDefinitions = stockActionDefinitions;
/**
 * STOCK-BOOKS-CARRY-2: one list of design changes, each with whether an
 * enabled stock action stays enabled. The database's comparison
 * (`stock_action_meaning`) and the reviewer's (`stock-action-meaning.ts`)
 * both run it, so neither can drift from the other.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const document_stock_fixture_js_1 = require("./document-stock-fixture.js");
const definitionOf = (application) => JSON.parse(new TextDecoder().decode((0, composed_application_runtime_js_1.parseCompiledApplication)(application).application
    .normalizedDefinitionBytes));
/** The storage plan the go-live switch reads, lowered from a definition. */
const planOf = (definition) => {
    const revision = definition;
    return (0, storage_js_1.lowerStorageTargetV1)(revision, null, true, revision);
};
exports.planOf = planOf;
const slip = 'northstar.app:operation.custom_material_slip_post';
const take = 'northstar.app:operation.custom_material_take_post';
const back = 'northstar.app:operation.custom_material_return_post';
/** `receipt`: a priced receipt and a valued take. `putBack`: a valued take
 * and its full return. */
function stockActionDefinitions() {
    return {
        receipt: definitionOf((0, document_stock_fixture_js_1.stockIssueApplication)(false, true, true, 'receive', {
            second: 'declared',
        }).application),
        putBack: definitionOf((0, document_stock_fixture_js_1.stockIssueApplication)(true, true, true, 'issue').application),
    };
}
const find = (rows, key, id) => {
    const row = rows.find((r) => r[key] === id);
    strict_1.default.ok(row, 'the definition has no ' + id);
    return row;
};
const block = (d, operation) => find(d.operations, 'operationId', operation).documentPosting;
const field = (d, operation, role) => find(d.fields, 'fieldId', block(d, operation).roles[role]);
const link = (d, id) => find(d.relations, 'relationId', id);
/** A copy of a field or link under another ID, for a role to point at. */
const copyTo = (rows, key, id) => {
    const copy = structuredClone(find(rows, key, id));
    copy[key] = id + '_other';
    rows.push(copy);
    return copy[key];
};
const repoint = (operation, role) => (d) => {
    const { roles } = block(d, operation);
    const isLink = String(roles[role]).includes(':relation.');
    roles[role] = isLink
        ? copyTo(d.relations, 'relationId', roles[role])
        : copyTo(d.fields, 'fieldId', roles[role]);
};
const on = (app, operation, stays) => (name, change) => ({
    name,
    app,
    operation,
    stays,
    change,
});
const receiptStays = on('receipt', slip, true);
const receiptAsks = on('receipt', slip, false);
const takeAsks = on('receipt', take, false);
const backAsks = on('putBack', back, false);
exports.STOCK_ACTION_CASES = [
    receiptStays('nothing', () => undefined),
    receiptStays('a note field on the same record', (d) => {
        const { header } = block(d, slip);
        const memo = structuredClone(find(d.fields, 'fieldId', header.entity.replace(':entity.', ':field.') + '_memo'));
        memo.fieldId += '_two';
        d.fields.push(memo);
    }),
    receiptStays('new labels', (d) => {
        field(d, slip, 'unitCost').label = 'Price paid';
        find(d.operations, 'operationId', slip).label = 'Take delivery';
    }),
    receiptStays('another record type', (d) => {
        const other = structuredClone(d.entities[0]);
        other.entityId += '_other';
        other.label = 'Other';
        d.entities.push(other);
        const name = structuredClone(find(d.fields, 'fieldId', document_stock_fixture_js_1.SECOND_PRICE));
        name.fieldId = 'northstar.app:field.other_amount';
        name.entity.targetId = other.entityId;
        d.fields.push(name);
    }),
    receiptStays('another stock action removed', (d) => {
        find(d.operations, 'operationId', take).lifecycle = 'retired';
    }),
    receiptStays('an approval on the move', (d) => {
        find(d.operations, 'operationId', slip).approval = { quorum: 1 };
    }),
    receiptAsks('another unit cost', (d) => {
        block(d, slip).roles.unitCost = document_stock_fixture_js_1.SECOND_PRICE;
    }),
    ...[
        'quantity',
        'unit',
        'currency',
        'effectiveAt',
        'item',
        'location',
        'costObject',
    ].map((role) => receiptAsks('another ' + role, repoint(slip, role))),
    receiptAsks('decimals of the unit cost', (d) => {
        field(d, slip, 'unitCost').fieldType.scale = 2;
    }),
    receiptAsks('digits of the quantity', (d) => {
        field(d, slip, 'quantity').fieldType.precision = 12;
    }),
    receiptAsks('length of the unit', (d) => {
        field(d, slip, 'unit').fieldType.maximumLength = 8;
    }),
    receiptAsks('precision of the time', (d) => {
        field(d, slip, 'effectiveAt').fieldType.precision = 'second';
    }),
    receiptAsks('what the item link points at', (d) => {
        link(d, block(d, slip).roles.item).targetEntity.targetId =
            'northstar.app:entity.location';
    }),
    receiptAsks('the lines link', (d) => {
        block(d, slip).lines.relation = copyTo(d.relations, 'relationId', block(d, slip).lines.relation);
    }),
    receiptAsks('the state it starts from', (d) => {
        block(d, slip).state.from = block(d, slip).state.from.replace('_ready', '_draft');
    }),
    receiptAsks('the action removed', (d) => {
        find(d.operations, 'operationId', slip).lifecycle = 'retired';
    }),
    takeAsks('the cost method', (d) => {
        block(d, take).costing = 'quantityOnly';
    }),
    takeAsks('part costs in each record’s profit', (d) => {
        block(d, take).costObjectLink = block(d, take).roles.costObject;
    }),
    backAsks('its take records part costs in profit', (d) => {
        const issue = block(d, block(d, back).issueOperation);
        issue.costObjectLink = issue.roles.costObject;
    }),
    backAsks('its take counts another quantity', (d) => repoint(block(d, back).issueOperation, 'quantity')(d)),
    backAsks('decimals of its take’s quantity', (d) => {
        field(d, block(d, back).issueOperation, 'quantity').fieldType.scale = 2;
    }),
    backAsks('its take removed', (d) => {
        find(d.operations, 'operationId', block(d, back).issueOperation).lifecycle =
            'retired';
    }),
];

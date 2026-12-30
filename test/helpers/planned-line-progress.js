"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plannedChanges = plannedChanges;
exports.plannedProgress = plannedProgress;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const progress_customize_js_1 = require("../fixtures/progress-customize.js");
const progress_chain_suite_js_1 = require("./progress-chain-suite.js");
const ns = 'northstar.app:';
const plans = [
    {
        direction: 'supply',
        label: 'Incoming request',
        source: 'custom_incoming_request',
        action: 'Delivery',
        target: 'custom_delivery',
    },
    {
        direction: 'demand',
        label: 'Outgoing request',
        source: 'custom_outgoing_request',
        action: 'Dispatch',
        target: 'custom_dispatch',
    },
];
// The signed-in form supplies the plan. A Customize lifecycle on another
// document counts its confirmed quantities against that exact line.
function plannedChanges() {
    const base = (0, progress_customize_js_1.baseApp)();
    return plans.map(({ direction, label, action }) => {
        const draft = (0, index_js_1.draftLinkedDocument)(base, ns + 'entity.location', label, 'exactDecimal', {
            valueLabel: 'Requested',
            linesLabel: 'Items',
            progressLabel: action,
            headerReference: { target: ns + 'entity.party', label: 'Account' },
            reference: { target: ns + 'entity.item', label: 'Product' },
            stock: direction,
        });
        return (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(draft));
    });
}
async function plannedProgress({ world, remaining, nets }) {
    const location = (0, node_crypto_1.randomUUID)(), account = (0, node_crypto_1.randomUUID)(), product = (0, node_crypto_1.randomUUID)();
    const master = async (name, recordId, values) => {
        const result = await world.invoke(name + '_create', {
            recordId,
            values,
            ...(name !== 'party' && { relations: {} }),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    await master('location', location, {
        [(0, progress_chain_suite_js_1.field)('location_code')]: 'DEST',
        [(0, progress_chain_suite_js_1.field)('location_name')]: 'Destination',
        [(0, progress_chain_suite_js_1.field)('location_type')]: ns + 'option.warehouse',
    });
    await master('party', account, {
        [(0, progress_chain_suite_js_1.field)('party_number')]: 'A-01',
        [(0, progress_chain_suite_js_1.field)('party_name')]: 'Partner',
        [(0, progress_chain_suite_js_1.field)('party_contact_summary')]: 'Agreed terms',
    });
    await master('item', product, {
        [(0, progress_chain_suite_js_1.field)('item_sku')]: 'WIRE',
        [(0, progress_chain_suite_js_1.field)('item_name')]: 'Wire',
        [(0, progress_chain_suite_js_1.field)('item_base_unit')]: 'm',
    });
    for (const { direction, source, target } of plans) {
        const header = await world.create(source, { name: direction }, { location, account });
        const cap = direction === 'supply' ? '10.750000001' : '6.125000001';
        const left = direction === 'supply' ? '8.500000001' : '3.875000001';
        const line = await world.create(source + '_lines', { line_number: '1', description: 'Wire', requested: cap, unit: 'm' }, { parent: header.recordId, product });
        const act = (op, recordId, expectedRevision) => world.invoke(op, { recordId, expectedRevision }, { channel: 'UI', idempotencyKey: (0, node_crypto_1.randomUUID)() });
        strict_1.default.equal((await act(source + '_action_open', header.recordId, 1)).outcome, 'succeeded');
        const draft = async (quantity, unit = 'm') => {
            const doc = await world.create(target, { name: (0, node_crypto_1.randomUUID)() });
            await world.create(target + '_lines', { line_number: '1', quantity, unit }, { parent: doc.recordId, origin: line.recordId });
            return doc.recordId;
        };
        const read = () => remaining(target + '_remaining', line.recordId);
        const start = { cap, consumed: '0', remaining: cap };
        const first = await draft('2.25');
        strict_1.default.deepEqual(await read(), start, 'draft changed the original plan cap');
        const confirm = (id) => act(target + '_action_confirm', id, 1);
        strict_1.default.match((await (0, progress_chain_suite_js_1.errorBody)(confirm(await draft('1', 'kg')))) ?? '', /PROGRESS_UNIT_MISMATCH/u);
        strict_1.default.equal((await confirm(first)).outcome, 'succeeded');
        const partly = { cap, consumed: '2.25', remaining: left };
        strict_1.default.deepEqual(await read(), partly, 'incorrect fractional remainder after confirmation');
        strict_1.default.deepEqual(await nets(line.recordId), { [target]: '2.25' });
        const rest = await draft(left);
        strict_1.default.equal((await confirm(rest)).outcome, 'succeeded');
        strict_1.default.deepEqual(await read(), { cap, consumed: cap, remaining: '0' });
        strict_1.default.match((await (0, progress_chain_suite_js_1.errorBody)(confirm(await draft('0.000000001')))) ?? '', /PROGRESS_QUANTITY_EXCEEDED/u);
        strict_1.default.deepEqual(await nets(line.recordId), { [target]: cap });
        strict_1.default.equal((await act(target + '_action_reopen', rest, 2)).outcome, 'succeeded');
        strict_1.default.deepEqual(await read(), partly, 'reopening failed to restore just the last quantity');
        strict_1.default.equal((await act(target + '_action_reopen', first, 2)).outcome, 'succeeded');
        strict_1.default.deepEqual(await read(), start, 'reopening failed to restore the full plan cap');
    }
}

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OWNER-PURCHASE-2: what a supplier bill's page says before it is issued
 * about the order, the arrival and other issued bills, and the plain words
 * for an arrival of more than the order still has left.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const saved_charge_differences_js_1 = require("../../apps/web/src/saved-charge-differences.js");
const staff_charge_sources_js_1 = require("../../packages/postgres-provider/src/staff-charge-sources.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const line = (billed, price, received = '4', cost = '2.5', issuedElsewhere) => ({
    ...(issuedElsewhere && { issuedElsewhere }),
    order: { quantity: '10', unit: 'EA', price: '2.5', currency: 'CAD' },
    receipt: { quantity: received, unit: 'EA', currency: 'CAD', price: cost },
    charge: { quantity: billed, unit: 'EA', currency: 'CAD', price },
});
(0, node_test_1.default)('a bill that matches its arrival and the order says nothing', () => {
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('4', '2.5')), []);
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('4', '2.5', '4', '2.5', [])), []);
});
(0, node_test_1.default)('a bill for more than arrived, at another price, says both', () => {
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('5', '3')), [
        'The charge is CAD 0.5 higher per unit than the receipt.',
        'Visible charge lines total 5 EA for this receipt line, 1 EA above its saved quantity.',
    ]);
});
(0, node_test_1.default)('goods received at another price than ordered say so', () => {
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('6', '3.25', '6', '3.25')), [
        'The receipt is CAD 0.75 higher per unit than the original request.',
    ]);
    // Another currency or unit is never subtracted.
    const other = line('6', '3.25', '6', '3.25');
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)({
        ...other,
        order: { ...other.order, currency: 'USD' },
    }), []);
});
(0, node_test_1.default)('the same arrival billed twice names the bill that has it', () => {
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('4', '2.5', '4', '2.5', [{ number: 'SB-000001', quantity: '4' }])), [
        'Already billed on SB-000001: 4 EA of this receipt line. 0 EA left to bill.',
    ], 'the page is silent about the bill that already has this arrival');
});
(0, node_test_1.default)('a bill for part of what is unbilled says what it leaves', () => {
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('2', '2.5', '4', '2.5', [{ number: 'SB-000001', quantity: '1' }])), [
        'Already billed on SB-000001: 1 EA of this receipt line. 3 EA left to bill.',
        'This charge leaves 1 EA of this receipt line unbilled.',
    ]);
    // Other bills could not be read: nothing is said about what is left.
    strict_1.default.deepEqual((0, saved_charge_differences_js_1.savedChargeDifferences)(line('2', '2.5')), []);
});
// BATCH-254: SUPPLIER-RETURN-1 sends goods back; they are not left to bill.
(0, node_test_1.default)('goods that went back are not left to bill', () => {
    const told = (billed, returned, elsewhere = []) => (0, saved_charge_differences_js_1.savedChargeDifferences)({
        ...line(billed, '2.5', '10', '2.5', elsewhere),
        returned,
    });
    const back = '3 EA of this receipt line was sent back and is not to be billed.';
    strict_1.default.deepEqual(told('2', '3', [{ number: 'SB-000001', quantity: '4' }]), [
        back,
        'Already billed on SB-000001: 4 EA of this receipt line. 3 EA left to bill.',
        'This charge leaves 1 EA of this receipt line unbilled.',
    ], 'the page offered to bill goods that went back');
    // 10 arrived and 3 went back: a bill for all 10 is 3 too many.
    strict_1.default.deepEqual(told('10', '3'), [
        back,
        'Visible charge lines total 10 EA for this receipt line, 3 EA above what was kept of it.',
    ]);
    strict_1.default.deepEqual(told('7', '3'), [back]);
    strict_1.default.deepEqual(told('10', '0'), []);
    // Not readable: no figure for what is left, and the reason.
    strict_1.default.deepEqual(told('2', null, [{ number: 'SB-000001', quantity: '4' }]), [
        'Already billed on SB-000001: 4 EA of this receipt line.',
        'Whether any of this receipt line was sent back could not be read, so what is left to bill is not stated.',
    ], 'what is left was stated although returns could not be read');
    strict_1.default.deepEqual(told('10', null), []);
});
(0, node_test_1.default)('a type of bill that was not counted leaves no claim about the rest', () => {
    const told = (uncountedBills) => (0, saved_charge_differences_js_1.savedChargeDifferences)({
        ...line('2', '2.5', '4', '2.5', [{ number: 'SB-000001', quantity: '1' }]),
        uncountedBills,
    });
    const billed = 'Already billed on SB-000001: 1 EA of this receipt line.';
    strict_1.default.deepEqual(told(['Later bill']), [
        billed,
        'Not counted here: Later bill. More of this receipt line may already be billed there.',
    ]);
    strict_1.default.deepEqual(told([null]), [
        billed,
        'Bills you cannot read are not counted here. More of this receipt line may already be billed.',
    ]);
});
const id = (kind, name) => `northstar.app:${kind}.${name}`;
const billType = (name, direction = 'payable') => ({
    entityId: id('entity', name),
    direction,
    side: 'debit',
    numberFieldId: id('field', name + '_number'),
    states: {
        machineId: id('machine', name),
        open: 'open',
        partiallySettled: 'part',
        settled: 'settled',
    },
    lines: { relationId: id('relation', name + '_parent') },
});
const names = ['custom_a', 'custom_b', 'custom_sale', 'custom_other'];
const model = {
    languageVersion: 'v6',
    openItems: names.map((name) => billType(name, name === 'custom_sale' ? 'receivable' : 'payable')),
    openItemPostings: [],
    progressLinks: [],
    fields: [],
    entities: names.map((name) => ({
        entityId: id('entity', name),
        label: 'Type ' + name,
    })),
    stateMachines: names.map((name) => ({
        machineId: id('machine', name),
        stateField: { fieldId: id('field', name + '_state') },
    })),
    relations: names.flatMap((name) => [
        {
            relationId: id('relation', name + '_parent'),
            sourceEntity: { targetId: id('entity', name + '_lines') },
            targetEntity: { targetId: id('entity', name) },
        },
        {
            relationId: id('relation', name + '_lines_arrived'),
            sourceEntity: { targetId: id('entity', name + '_lines') },
            targetEntity: {
                targetId: id('entity', name === 'custom_other' ? 'elsewhere' : 'arrival_lines'),
            },
        },
    ]),
};
const typesOf = (name) => (0, staff_charge_sources_js_1.billTypesOfReceiptLine)(model, id('entity', name), {
    deliveryLineEntityId: id('entity', 'arrival_lines'),
});
(0, node_test_1.default)('every type of bill that links to the arrival is looked at', () => {
    strict_1.default.deepEqual(typesOf('custom_a')?.map(({ label }) => label), ['Type custom_a', 'Type custom_b'], 'a type of bill for the same arrival is left out without a word');
    strict_1.default.equal(typesOf('custom_draft'), null);
});
(0, node_test_1.default)('a bill still open, part paid or paid counts, a draft does not', async () => {
    const known = {
        ...typesOf('custom_b')[1],
        quantity: { fieldId: 'quantity', unitId: 'unit' },
    };
    const row = (state, unit = 'EA') => ({
        line: {
            values: { quantity: '2', unit },
            relationLabels: { [known.parentRelationId]: { recordId: state } },
        },
        bill: {
            values: {
                [known.stateFieldId]: state,
                [known.numberFieldId]: 'B-' + state,
            },
        },
    });
    const count = (type, unit, ...states) => (0, staff_charge_sources_js_1.issuedOfType)(type, states.map((recordId) => ({ recordId })), 'EA', 'this', (entityId, recordId) => Promise.resolve(row(recordId, unit)[entityId === known.entityId ? 'bill' : 'line']));
    strict_1.default.deepEqual(await count(known, 'EA', 'open', 'part', 'settled', 'draft', 'this'), ['open', 'part', 'settled'].map((state) => ({
        number: 'B-' + state,
        quantity: '2',
    })));
    // Another unit, or a design without a known quantity, is not counted.
    strict_1.default.equal(await count(known, 'BOX', 'open'), null);
    const { quantity: _none, ...unknown } = known;
    void _none;
    strict_1.default.equal(await count(unknown, 'EA', 'open'), null);
    strict_1.default.deepEqual(await count(unknown, 'EA', 'draft'), []);
});
(0, node_test_1.default)('a type of bill that cannot be read whole is listed as not counted', async () => {
    const types = typesOf('custom_a');
    const [readable, other] = types;
    const bill = { number: 'B-1', quantity: '2' };
    const counted = (mayRead, issuedOf) => (0, staff_charge_sources_js_1.billedElsewhere)(types, (queryId) => Promise.resolve(mayRead(queryId)), issuedOf);
    // One this person may not list: said without its name, and never read.
    const asked = [];
    strict_1.default.deepEqual(await counted((queryId) => !queryId.includes('custom_b_lines_list'), (type) => {
        asked.push(type.entityId);
        return Promise.resolve([bill]);
    }), { issuedElsewhere: [bill], uncountedBills: [null] }, 'a type of bill that may not be listed reads as nothing billed');
    strict_1.default.deepEqual(asked, [readable.entityId]);
    // One whose list has more pages, or whose read fails: said by name.
    for (const issuedOf of [
        () => Promise.resolve(null),
        () => Promise.reject(new Error('CHARGE_SOURCE_UNAVAILABLE')),
    ])
        strict_1.default.deepEqual(await counted(() => true, (type) => (type === other ? issuedOf() : Promise.resolve([bill]))), { issuedElsewhere: [bill], uncountedBills: ['Type custom_b'] });
});
(0, node_test_1.default)('receiving more than the order has left is refused in words', () => {
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(new Error('PROGRESS_QUANTITY_EXCEEDED')), plain_refusals_js_1.PROGRESS_EXCEEDED);
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(new Error('PROGRESS_OTHER')), null);
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MERGE-RECORDS-1, review round 1: rules that no stored stage shows. The
 * PostgreSQL proofs are merge-owed, merge-stock and staff-held-money.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const record_labels_js_1 = require("../../packages/postgres-provider/src/record-labels.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const record_merge_js_1 = require("../../packages/postgres-provider/src/record-merge.js");
const record_merge_words_js_1 = require("../../packages/postgres-provider/src/record-merge-words.js");
const record_merge_references_js_1 = require("../../packages/postgres-provider/src/record-merge-references.js");
const NS = 'northstar.app:';
const entity = {
    entityId: `${NS}entity.custom_hold`,
    columns: [
        { canonicalFieldId: 'f.state', physicalName: 'state' },
        { canonicalFieldId: 'f.balance', physicalName: 'balance' },
    ],
    derivedStateFields: [],
};
const release = (role) => ({
    storage: { relations: [], entities: [entity] },
    definition: {
        stateMachines: [
            {
                lifecycle: 'active',
                entity: { targetId: entity.entityId },
                stateField: { fieldId: 'f.state' },
                states: [
                    { stateId: 's.open', terminal: false },
                    { stateId: 's.settled', terminal: true },
                    { stateId: 's.void', terminal: true },
                ],
            },
        ],
        openItems: [
            {
                entityId: entity.entityId,
                balanceFieldId: 'f.balance',
                states: { void: 's.void' },
            },
        ],
        openItemPostings: [
            {
                openItemEntityId: entity.entityId,
                counterRole: { defaultRoleId: role, allowedRoleIds: [role] },
            },
        ],
    },
});
(0, node_test_1.default)('money held for somebody is finished only when it is void, though it is stored settled', () => {
    strict_1.default.deepEqual((0, record_merge_references_js_1.finishOf)(release('northstar.ledger:role.other_current_liability'), entity)
        ?.states, ['s.void']);
    strict_1.default.deepEqual((0, record_merge_references_js_1.finishOf)(release('northstar.ledger:role.cash'), entity)?.states, ['s.settled', 's.void']);
});
(0, node_test_1.default)('a code withheld from the person is never compared for them', () => {
    const fields = { title: 'f.name', code: 'f.code' };
    const row = (withheldFieldIds) => ({
        values: { 'f.name': 'Acme', 'f.code': 'AC-1' },
        ...(withheldFieldIds && { withheldFieldIds }),
    });
    strict_1.default.deepEqual((0, record_labels_js_1.readableOf)(row(), fields), fields);
    strict_1.default.deepEqual((0, record_labels_js_1.readableOf)(row(['f.code']), fields), {
        title: 'f.name',
        code: undefined,
    });
    strict_1.default.deepEqual((0, record_labels_js_1.readableOf)(undefined, fields), {
        title: undefined,
        code: undefined,
    });
});
(0, node_test_1.default)('a hire that ended and was billed too much is not finished until the customer is credited', () => {
    const charge = {
        status: 'charge',
        total: '500.00',
        billed: '500.00',
        unbilled: '0.00',
        currency: 'CAD',
        asOf: '2026-12-01T00:00:00.000Z',
        nothingDueYet: false,
        atEnd: null,
    };
    strict_1.default.deepEqual((0, record_merge_js_1.chargeReasons)(charge), []);
    const over = { ...charge, overBilled: ['Billed 100.00 more.'] };
    strict_1.default.deepEqual((0, record_merge_js_1.chargeReasons)(over), [{ kind: 'overBilled' }]);
    strict_1.default.match((0, record_merge_words_js_1.mergeReason)((0, record_merge_js_1.chargeReasons)(over)), /has to be credited/u);
    // While time goes on the next bills take it off, and it blocks as running.
    strict_1.default.deepEqual((0, record_merge_js_1.chargeReasons)({ ...over, running: { nextBill: null } }), [
        { kind: 'runs', day: null },
    ]);
    strict_1.default.deepEqual((0, record_merge_js_1.chargeReasons)(undefined), [{ kind: 'unknown' }]);
});
(0, node_test_1.default)('back before the agreed start: nothing is owed, unless an invoice stands or another rule may charge', () => {
    const back = (0, billing_refusals_js_1.returnedBeforeStart)('America/Edmonton', { out: '2026-05-04T10:00:00Z', back: '2026-05-04T13:00:00Z' }, '2026-05-04T15:00:00Z', false);
    const line = (issued, released = false) => ({ issued, released });
    strict_1.default.equal((0, charge_so_far_js_1.leftOpen)(back, 1, []), 'nothing');
    strict_1.default.equal((0, charge_so_far_js_1.leftOpen)(back, 1, [line(true, true)]), 'nothing');
    strict_1.default.equal((0, charge_so_far_js_1.leftOpen)(back, 1, [line(true)]), 'credit', 'an invoice for time that is not charged was taken for settled');
    strict_1.default.equal((0, charge_so_far_js_1.leftOpen)(back, 2, []), undefined, 'what a second price rule may still charge was taken for billed');
    strict_1.default.equal((0, charge_so_far_js_1.leftOpen)(new Error('lost'), 1, []), undefined);
    strict_1.default.equal((0, charge_so_far_js_1.leftOpen)(new Error('billing.negativeDifference'), 1, []), 'credit', 'more was issued than is owed, and that is an answer');
});
(0, node_test_1.default)('a credit settles what was issued too much only when no time is left to charge', () => {
    const quote = {
        lines: [{ differenceCents: '-180000' }, { differenceCents: '0' }],
    };
    const at = (serviceEnd, end) => (0, billing_generate_js_1.tooHighAtTheEnd)({ serviceEnd, asOf: '2026-06-01T00:00:00Z' }, { cycle: { end }, quote }).length;
    strict_1.default.equal(at('2026-05-11T00:00:00Z', '2026-05-11T00:00:00Z'), 1);
    const early = 'time that still runs would never be billed after a credit';
    strict_1.default.equal(at(null, '2026-05-29T00:00:00Z'), 0, early);
    strict_1.default.equal(at('2026-06-20T00:00:00Z', '2026-06-20T00:00:00Z'), 0, early);
    strict_1.default.equal(at('2026-05-30T00:00:00Z', '2026-05-29T00:00:00Z'), 0, early);
});
(0, node_test_1.default)('a rule that charges something beside its time is not answered by the refusal of the time', () => {
    const part = (kind) => ({ kind });
    strict_1.default.equal((0, charge_so_far_js_1.partsOf)({ components: [part('time')] }), 1);
    strict_1.default.equal((0, charge_so_far_js_1.partsOf)({ components: [part('time'), part('percentage')] }), 1, 'a percentage of no time is nothing');
    for (const kind of ['fixed', 'meter'])
        strict_1.default.ok((0, charge_so_far_js_1.partsOf)({ components: [part('time'), part(kind)] }) > 1, `a ${kind} amount beside the time is hidden`);
});
(0, node_test_1.default)('a refusal that leaves nothing owed is an answer; one that is not known says why', () => {
    const refused = { status: 'refused', reason: 'It is Cancelled.' };
    strict_1.default.deepEqual((0, record_merge_js_1.chargeReasons)({ ...refused, leaves: 'nothing' }), [], 'a cancelled contract blocks its customer for ever');
    strict_1.default.deepEqual((0, record_merge_js_1.chargeReasons)({ ...refused, leaves: 'credit' }), [
        { kind: 'overBilled' },
    ]);
    const unknown = (0, record_merge_js_1.chargeReasons)({
        status: 'refused',
        reason: 'Two meter readings have the same date and time.',
    });
    strict_1.default.equal((0, record_merge_words_js_1.mergeReason)(unknown), 'whether all of it was billed could not be worked out (Two meter readings have the same date and time), so open it and settle that first');
    strict_1.default.match((0, record_merge_words_js_1.mergeReason)([{ kind: 'unknown' }]), /so open it and settle/u);
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-LINES-STAGE-1, review round 2: what Issue says of a draft, button by
 * button, where the PostgreSQL journeys do not go: stages that suit no two
 * parts, collected records, a record that is not shown, and what a refusal
 * names first. The design is a plain one: Open leads to Approved and Closed,
 * Approved back to Open; Cancel ends it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_stage_words_js_1 = require("../../apps/web/src/bill-stage-words.js");
const cancel_effects_fixture_js_1 = require("../helpers/cancel-effects-fixture.js");
const NS = 'northstar.app';
const record = `${NS}:entity.custom_visit`;
const invoice = `${NS}:entity.custom_bill`;
const state = (name) => `${NS}:state.custom_visit_${name}`;
const [lines, time, collect] = ['lines', 'time', 'collect'].map((name) => `${NS}:operation.${name}`);
/** A released catalog whose moves of the record are these, and its buttons. */
const view = (() => {
    const payload = (0, cancel_effects_fixture_js_1.cancellingBookingRelease)().applications
        .at(-1)
        .artifacts.map(({ canonicalBytesBase64 }) => Buffer.from(canonicalBytesBase64, 'base64').toString('utf8'))
        .filter((text) => text.startsWith('{"kind":"operationCatalogPayload'))
        .map((text) => JSON.parse(text))[0];
    const move = payload.operations.find((o) => String(o.operationId).endsWith('custom_visit_action_reopen'));
    const operations = [
        ['Approve', 'open', 'approved'],
        ['Take back', 'approved', 'open'],
        ['Close', 'open', 'closed'],
        ['Cancel', 'open', 'cancelled'],
    ].map(([label, from, to]) => ({
        ...structuredClone(move),
        operationId: `${NS}:operation.move_${from}_${to}`,
        label,
        effect: {
            ...move.effect,
            fromStateId: state(from),
            toStateId: state(to),
            ...(to === 'cancelled' ? { cancels: true } : {}),
        },
    }));
    const bill = (operationId, label, kind) => ({
        operationId,
        label,
        sourceEntityId: record,
        target: { kind: 'bill', documentEntityId: invoice, lines: { kind } },
    });
    return {
        projections: {
            operation: { payload: { ...payload, operations } },
            surface: {
                payload: {
                    surfaces: [],
                    documentGenerations: [
                        bill(lines, 'Bill lines', 'relation'),
                        bill(time, 'Bill time', 'time'),
                        {
                            operationId: collect,
                            label: 'Collect',
                            sourceEntityId: invoice,
                            target: { kind: 'collect', sources: [{ entityId: record }] },
                        },
                    ],
                },
            },
        },
    };
})();
const open = [state('open')];
const approved = [state('approved')];
const part = (operationId, states, changed = false) => ({ operationId, states, changed });
const said = (records, { refused = false, typed = false, readdressed = false } = {}) => (0, bill_stage_words_js_1.stoppedSources)(view, invoice, {
    typed,
    readdressed,
    records: records.map(({ stage, parts, name = 'R1' }, at) => ({
        entityId: record,
        recordId: String(at),
        stage: state(stage),
        parts,
        name,
    })),
}, refused);
const DEAD = 'This draft can no longer be issued. To bill what is still owed, type an invoice for its customer by hand.';
(0, node_test_1.default)('no stage suits both parts: the one that waits goes off, the other is issued', () => {
    const both = [part(lines, open), part(time, approved)];
    // In Open the lines can be issued now; the time is billed later.
    strict_1.default.equal(said([{ stage: 'open', parts: both }]), 'R1 is Open: its time can be issued only once R1 is Approved, not on one draft with the rest. Press “Bill time” on R1 to take it off this draft. The rest can then be issued.');
    strict_1.default.equal(said([{ stage: 'approved', parts: both }]), 'R1 is Approved: its lines can be issued only once R1 is Open, not on one draft with the rest. Press “Bill lines” on R1 to take them off this draft. The rest can then be issued.');
    // In Closed no action leads anywhere: nothing frees it.
    strict_1.default.equal(said([{ stage: 'closed', parts: both }]), `R1 is Closed. ${DEAD}`);
    // Neither suits now, one does after a move: first off, then the move.
    strict_1.default.equal(said([
        {
            stage: 'approved',
            parts: [part(lines, open), part(time, [state('closed')])],
        },
    ]), 'R1 is Approved: its time can be issued only once R1 is Closed, not on one draft with the rest. Press “Bill time” on R1 to take it off this draft. The rest of R1 can be issued once it is Open. Press “Take back” first.');
});
(0, node_test_1.default)('a part whose button is gone, or that nobody may see, promises no press', () => {
    strict_1.default.equal(said([{ stage: 'closed', parts: [part(lines, null), part(null, open)] }]), `R1 is Closed. ${DEAD}`);
    strict_1.default.equal(said([{ stage: 'closed', name: null, parts: [part(lines, open)] }]), 'A record this bills, which is not shown to you, is not in a stage in which this draft can be issued. This draft cannot be issued before that.');
});
(0, node_test_1.default)('a collected record that is lost is taken off by the button of the draft', () => {
    const lost = { stage: 'closed', parts: [part(collect, open)] };
    const fine = { stage: 'open', name: 'R2', parts: [part(collect, open)] };
    strict_1.default.equal(said([lost, fine]), 'R1 is Closed: it can no longer be billed by a button. Press “Collect” on this draft to take it off this draft. To bill it all the same, type an invoice for its customer by hand. The rest can then be issued.');
    strict_1.default.equal(said([lost]), `R1 is Closed. ${DEAD}`);
});
(0, node_test_1.default)('beside a lost record, one that only has to be moved is moved before the press', () => {
    // “Collect” takes off every record that is not in its stage at that moment.
    const words = said([
        { stage: 'closed', parts: [part(collect, open)] },
        { stage: 'approved', name: 'R2', parts: [part(collect, open)] },
    ]);
    strict_1.default.equal(words, 'R2 is Approved; bill it once it is Open. Press “Take back” first. R1 is Closed: it can no longer be billed by a button. Press “Collect” on this draft to take it off this draft. To bill it all the same, type an invoice for its customer by hand. This draft cannot be issued before that.');
});
(0, node_test_1.default)('a cancelled record whose only line was taken off is not told to issue an empty draft', () => {
    const gone = { stage: 'cancelled', parts: [part(lines, null, true)] };
    const taken = (name) => `Something this draft bills for ${name} was changed or taken off after it was drafted.`;
    strict_1.default.equal(said([gone], { refused: true }), `${taken('R1')} Nothing is left on this draft to issue. To bill what is still owed, type an invoice for its customer by hand. R1 is Cancelled.`);
    // Something else stays on the draft: then the press and Issue are the way.
    const after = `${taken('R1')} Press “Bill lines” on R1 first, then issue this draft. R1 is Cancelled. This draft was made before that. Issue it only if the customer still owes it.`;
    strict_1.default.equal(said([gone], { refused: true, typed: true }), after);
    strict_1.default.equal(said([{ ...gone, parts: [part(lines, null, true), part(lines, null)] }], {
        refused: true,
    }), after);
    // A line changed on a record that is still billed is drafted again.
    strict_1.default.match(said([{ stage: 'open', parts: [part(lines, null, true)] }], {
        refused: true,
    }), /first, then issue this draft\.$/u);
});
(0, node_test_1.default)('a refusal names what stopped it and the button of that line', () => {
    const refused = { refused: true };
    strict_1.default.equal(said([{ stage: 'open', parts: [part(lines, null), part(time, null, true)] }], refused), 'Something this draft bills for R1 was changed or taken off after it was drafted. Press “Bill time” on R1 first, then issue this draft.');
    strict_1.default.match(said([{ stage: 'open', name: null, parts: [part(lines, null, true)] }], refused), /a record which is not shown to you was changed .*Ask someone who may open that record/u);
    strict_1.default.equal(said([{ stage: 'open', parts: [part(lines, null)] }], {
        refused: true,
        readdressed: true,
    }), 'The customer or currency of this draft is not the one its lines were billed for. Set it back, then issue this draft.');
    // Never silent, and nothing at all is said before Issue.
    strict_1.default.match(said([{ stage: 'open', parts: [part(lines, null)] }], refused), /Press the button that billed it again/u);
    strict_1.default.equal(said([{ stage: 'open', parts: [part(lines, null)] }]), undefined);
});

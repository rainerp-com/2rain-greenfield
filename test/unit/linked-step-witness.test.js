"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEP-REQUIRED-1: the check before go-live accepts ONE answer for each linked
 * step of a move on a new record, and stops the go-live at every other.
 * Deliveries and repair visits are words of this test only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_witness_js_1 = require("../../packages/postgres-provider/src/linked-step-witness.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const NS = 'northstar.app:';
const HIRE = '76000000-0000-4000-8000-000000000001';
const OTHER = '76000000-0000-4000-8000-000000000002';
const TODO = `${NS}state.job_open`;
const DONE = `${NS}state.job_done`;
const step = (local, more = {}) => ({
    operationId: `${NS}operation.${local}`,
    relationId: `${NS}relation.visit_${local}`,
    stepId: `${NS}linkedstep.${local}`,
    targetEntityId: `${NS}entity.${local}`,
    time: 'confirmation',
    whenLinkEmpty: 'stop',
    ...more,
});
const handOver = step('hire');
const move = step('job', { operationKind: 'move' });
const bill = step('bill', { operationKind: 'action' });
const linked = { recordId: HIRE, revision: 1 };
const base = (one, target = HIRE) => ({
    stepId: one.stepId,
    operationId: one.operationId,
    targetEntityId: one.targetEntityId,
    targetRecordId: target,
});
const preview = (more) => ({
    recordId: OTHER,
    expectedRevision: 1,
    lines: [],
    ...more,
});
const booked = (outcome, more = {}, target = HIRE) => preview({
    lines: [{ ...base(handOver, target), outcome, ...more }],
});
const moved = (outcome, more = {}, current = TODO) => preview({
    moveLines: [
        { kind: 'move', ...base(move), outcome, currentStateId: current },
    ],
    ...more,
});
const yes = (expect, more = {}) => ({
    linkedSteps: [
        {
            stepId: move.stepId,
            targetRecordId: HIRE,
            targetRevision: 1,
            expect,
            ...more,
        },
    ],
});
const acted = (outcome, more = {}) => preview({
    actionLines: [{ kind: 'action', ...base(bill), outcome }],
    ...more,
});
const jobMove = (more = {}, of = move) => ({
    step: of,
    linked,
    move: {
        fromStateId: TODO,
        toStateId: DONE,
        newStateId: TODO,
        others: new Set(),
        needsApproval: false,
        mayMove: true,
        does: 'other',
        stopped: new Set(),
        ...more,
    },
});
const asked = (steps, review, grant, ownApproval = false) => (0, linked_step_witness_js_1.linkedStepWitnessProblem)({ steps, ownApproval }, { review, grant })
    ?.problem ?? 'right';
(0, node_test_1.default)('a hand-over behind a required link: “unavailable” is right only without the right to read, “no booking” only with it', () => {
    const held = { step: handOver, linked, rights: { read: true, press: true } };
    const without = { ...held, rights: { read: false, press: false } };
    strict_1.default.equal(asked([held], booked('noBooking', { latestState: null })), 'right');
    strict_1.default.equal(asked([without], booked('unavailable')), 'right');
    strict_1.default.match(asked([held], booked('unavailable')), /answered “unavailable”, and the right answer is “noBooking”/u, 'an answer that says nothing was accepted');
    strict_1.default.match(asked([without], booked('noBooking')), /right answer is “unavailable”/u);
    // A booking role that is new on a type people use already.
    const press = { ...held, rights: { read: true, press: false } };
    strict_1.default.equal(asked([press], booked('permission')), 'right');
    strict_1.default.match(asked([held], booked('permission')), /the right answer is “noBooking”/u);
    for (const outcome of [
        'handOver',
        'alreadyOut',
        'refused',
        'tryAgain',
        'linkEmpty',
        'newWord',
    ])
        for (const facts of [held, without])
            strict_1.default.match(asked([facts], booked(outcome)), /the right answer is/u, outcome);
    strict_1.default.match(asked([{ step: handOver, linked }], booked('unavailable')), /not known/u);
    strict_1.default.match(asked([held], booked('noBooking', { latestState: 'returned' })), /a booking nobody made/u);
    strict_1.default.match(asked([held], booked('noBooking', {}, OTHER)), /about another record/u);
});
(0, node_test_1.default)('an empty link has one right answer, whatever the step', () => {
    const empty = { step: handOver, linked: null };
    strict_1.default.equal(asked([empty], booked('linkEmpty', {}, null)), 'right');
    strict_1.default.match(asked([empty], booked('noBooking', {}, null)), /“linkEmpty”/u);
    strict_1.default.match(asked([empty], booked('unavailable', {}, null)), /“linkEmpty”/u);
});
(0, node_test_1.default)('a token nobody may be given stops the go-live', () => {
    const facts = { step: handOver, linked, rights: { read: true, press: true } };
    const review = booked('noBooking');
    strict_1.default.match(asked([facts], review, 'token'), /a yes that nobody may give/u, 'a token for a hand-over without a booking was accepted');
    strict_1.default.match(asked([facts], { ...review, ...yes('handOver') }), /a yes that nobody may give/u);
    // Nor with an approval nobody gave, a rule nobody asked, or an engine action.
    const runs = moved('move', yes('move'));
    strict_1.default.match(asked([jobMove()], runs, 'token', true), /nobody may give/u);
    const ruled = { ...move, rule: { logicBlockId: 'r', port: 'p' } };
    strict_1.default.match(asked([jobMove({}, ruled)], runs, 'token'), /nobody may give/u);
    strict_1.default.equal(asked([jobMove({}, ruled)], moved('move')), 'right');
    strict_1.default.equal(asked([{ step: bill, linked }], acted('refused')), 'right');
    strict_1.default.match(asked([{ step: bill, linked }], acted('run')), /“refused”/u);
    strict_1.default.match(asked([{ step: bill, linked }], acted('refused'), 'token'), /nobody may give/u);
});
(0, node_test_1.default)('a move of a required linked record comes to a yes for exactly that record and stage', () => {
    strict_1.default.equal(asked([jobMove()], moved('move', yes('move')), 'token'), 'right');
    strict_1.default.match(asked([jobMove()], moved('move')), /did not come to the yes/u);
    for (const other of [
        { targetRecordId: OTHER },
        { targetRevision: 2 },
        { expect: 'alreadyMoved' },
        { stepId: handOver.stepId },
    ])
        strict_1.default.match(asked([jobMove()], moved('move', yes('move', other)), 'token'), /covers something else/u, JSON.stringify(other));
    strict_1.default.match(asked([jobMove()], moved('move', yes('move'), DONE), 'token'), /another stage/u);
    // The first stage decides; a design without it is never taken on trust.
    strict_1.default.equal(asked([jobMove({ newStateId: DONE })], moved('alreadyMoved', yes('alreadyMoved'), DONE), 'token'), 'right');
    const later = { fromStateId: DONE, toStateId: `${NS}state.job_closed` };
    strict_1.default.equal(asked([jobMove(later)], moved('wrongState')), 'right');
    strict_1.default.match(asked([jobMove(later)], moved('move', yes('move')), 't'), /“wrongState”/u);
    strict_1.default.match(asked([jobMove({ newStateId: null })], moved('move', yes('move')), 't'), /not known/u);
    // Its own approval, a missing right, and a step that may stay undone.
    const approval = { needsApproval: true };
    strict_1.default.equal(asked([jobMove(approval)], moved('needsApproval')), 'right');
    strict_1.default.match(asked([jobMove(approval)], moved('move', yes('move')), 't'), /“needsApproval”/u);
    strict_1.default.equal(asked([jobMove({ mayMove: false })], moved('permission')), 'right');
    const optional = { ...move, whenRefused: 'goOn' };
    strict_1.default.equal(asked([jobMove(later, optional)], moved('wrongState', yes('notMoved')), 't'), 'right');
});
(0, node_test_1.default)('a new record stands where it can be booked: a step that lets go leaves it, one that takes it moves it', () => {
    const stopped = new Set([DONE]);
    const away = { fromStateId: DONE, toStateId: TODO, stopped };
    strict_1.default.equal(asked([jobMove({ ...away, does: 'lets' })], moved('alreadyMoved', yes('alreadyMoved')), 't'), 'right');
    const repair = `${NS}state.job_repair`;
    const freed = { ...away, toStateId: repair, does: 'lets' };
    strict_1.default.equal(asked([jobMove(freed)], moved('letGo', yes('letGo')), 't'), 'right');
    strict_1.default.equal(asked([jobMove(freed)], moved('notAsApproved'), undefined, true), 'right');
    strict_1.default.match(asked([jobMove(freed)], moved('stillHeld', yes('stillHeld')), 't'), /“letGo”/u);
});
(0, node_test_1.default)('the line and the yes name the step’s own move, or one that begins in the first stage', () => {
    const other = `${NS}operation.job_reopen`;
    const line = (outcome, operationId, named) => {
        const review = moved(outcome, yes(outcome, named ? { operationId: named } : {}));
        return {
            ...review,
            moveLines: review.moveLines.map((one) => ({ ...one, operationId })),
        };
    };
    strict_1.default.match(asked([jobMove()], line('move', other, other), 't'), /names another move/u);
    strict_1.default.match(asked([jobMove()], line('move', move.operationId, other), 't'), /covers something else/u);
    // It stands where nothing can be booked, and goes its own way from there.
    const own = [
        jobMove({
            fromStateId: DONE,
            toStateId: `${NS}state.job_closed`,
            stopped: new Set([TODO, DONE]),
            does: 'lets',
            others: new Set([other]),
        }),
    ];
    strict_1.default.equal(asked(own, line('move', other, other), 't'), 'right');
    strict_1.default.equal(asked(own, line('letGo', other), 't'), 'right');
    strict_1.default.equal(asked(own, line('letGo', move.operationId), 't'), 'right');
    strict_1.default.match(asked(own, line('move', move.operationId), 't'), /names another move/u);
    const strange = `${NS}operation.job_strange`;
    strict_1.default.match(asked(own, line('move', strange, strange), 't'), /names another move/u);
    strict_1.default.match(asked(own, line('move', other), 't'), /covers something else/u);
});
(0, node_test_1.default)('each step of a list has its line, and one that stops keeps the whole list from a yes', () => {
    const facts = [
        { step: handOver, linked, rights: { read: true, press: true } },
        jobMove(),
    ];
    const both = { ...moved('move'), lines: booked('noBooking').lines };
    strict_1.default.equal(asked(facts, both), 'right');
    strict_1.default.match(asked(facts, { ...both, ...yes('move') }, 't'), /nobody may give/u);
    strict_1.default.match(asked(facts, moved('move')), /one line for each step/u);
    strict_1.default.match(asked([], preview({})), /one line for each step/u);
});
(0, node_test_1.default)('required links that cannot be made are refused when they are saved, with the links, the types and the way out', () => {
    const entity = (local) => `${NS}entity.${local}`;
    const type = (label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    });
    const link = (from, label, to, required = true) => ({
        kind: 'addLink',
        entity: entity(from),
        label,
        target: entity(to),
        required,
    });
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const saved = (patches) => {
        const done = (0, index_js_1.applyCustomizationPatches)(base, [{ kind: 'changeSet', patches }], undefined, true);
        return done.status === 'applied' ? 'applied' : done.message;
    };
    const types = [type('Deliveries'), type('Hires')];
    const there = link('custom_deliveries', 'Hire', 'custom_hires');
    const back = (required) => link('custom_hires', 'First delivery', 'custom_deliveries', required);
    strict_1.default.equal(saved([...types, there, back(true)]), 'Deliveries needs “Hire” (Hires), Hires needs “First delivery” (Deliveries): no first record could ever be made, by a person or by the check before go-live. Make one of these links optional.');
    strict_1.default.equal(saved([...types, there, back(false)]), 'applied');
    const engine = (required) => [
        ...types,
        there,
        link('custom_hires', 'Stock move', 'inventory_movement', required),
    ];
    strict_1.default.match(saved(engine(true)), /Hires needs “Stock move” \(.+\): only the system writes .+ Make the link “Stock move” on Hires optional\./u);
    strict_1.default.equal(saved(engine(false)), 'applied');
});

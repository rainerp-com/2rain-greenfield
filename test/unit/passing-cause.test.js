"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** LOST-SAYS-1: what ended a passing fault, and that a change is never one. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const operation_fault_js_1 = require("../../packages/runtime/src/operation-fault.js");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const failed = (code, more = {}) => Object.assign(new Error('x'), { code, ...more });
const step = { stepId: 's', operationId: 'o' };
(0, node_test_1.default)('a time limit, a lock and any other fault of the machinery are told apart', () => {
    strict_1.default.equal((0, operation_fault_js_1.passingCauseOf)(failed('57014')), 'time');
    for (const code of [
        '55P03',
        '40P01',
        'INVENTORY_POSTING_LOCK_TIMEOUT',
        'MODULE_HEADER_LINES_BUSY',
    ])
        strict_1.default.equal((0, operation_fault_js_1.passingCauseOf)(failed(code)), 'busy', code);
    strict_1.default.equal((0, operation_fault_js_1.passingCauseOf)(failed('08006')), 'other');
    // Beside a failed clean-up, and through a wrapper that says nothing.
    strict_1.default.equal((0, operation_fault_js_1.passingCauseOf)(new AggregateError([failed('57014'), new Error('y')])), 'time');
    strict_1.default.equal((0, operation_fault_js_1.passingCauseOf)((0, operation_fault_js_1.carryFault)(failed('55P03'), failed('MODULE_PROVIDER_FAILURE'))), 'busy');
});
(0, node_test_1.default)('a refusal, a change by somebody else and an unknown end are no such fault', () => {
    for (const error of [
        failed('MODULE_REVISION_CONFLICT'),
        // Raised where a booking moved meanwhile, and by a new release.
        failed('INVENTORY_POSTING_STORAGE_REJECTED', {
            details: { sqlstate: '40001' },
        }),
        failed('40001'),
        failed('MODULE_WRITE_RELEASE_MOVED'),
        new Error('who knows'),
    ])
        strict_1.default.equal((0, operation_fault_js_1.passingCauseOf)(error), null, String(error));
});
(0, node_test_1.default)('a list says the true reason, and keeps the words of a change', () => {
    const said = (error) => (0, step_actions_js_1.passingWords)((0, step_actions_js_1.refusedPassing)(new step_actions_js_1.StepActionRefusal('tryAgain', step, error)));
    strict_1.default.match(said(failed('57014')), /^This took too long, so nothing was/u);
    strict_1.default.match(said(failed('55P03')), /^Somebody else is working on/u);
    strict_1.default.match(said(failed('08006')), /^This could not be finished just now/u);
    strict_1.default.equal(said(failed('40001')), null);
    strict_1.default.equal(said(), null);
    strict_1.default.equal((0, step_actions_js_1.refusedPassing)(new step_actions_js_1.StepActionRefusal('stale', step, failed('57014'))), null);
});
(0, node_test_1.default)('a note that was stored is read again only by who may read what it tells about; the others read its plain words', () => {
    const stored = {
        notes: ['The first bill is INV-7.', 'Done.'],
        noteReads: [
            { plain: 'There is a first bill.', about: ['x:entity.bill'] },
            { plain: 'Done.', about: [] },
        ],
    };
    const read = (types) => (0, step_actions_js_1.notesFor)(stored, new Set(types)).notes;
    strict_1.default.deepEqual(read(['x:entity.bill']), stored.notes);
    strict_1.default.deepEqual(read([]), ['There is a first bill.', 'Done.']);
    // That it was taken back since is said before all of it.
    const back = (0, step_actions_js_1.withTakenBack)(stored, 'It was taken back since.');
    strict_1.default.deepEqual(back.notes, [
        'It was taken back since.',
        ...stored.notes,
    ]);
    strict_1.default.equal((0, step_actions_js_1.withTakenBack)(stored, undefined), stored);
});

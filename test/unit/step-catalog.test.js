"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-1 (a): the one catalogue of steps. What it says is what the compiler,
 * the review and the runner do; a stored step keeps its bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
(0, node_test_1.test)('every entry says what it acts on, what is shown, whose right it takes and why it may refuse', () => {
    for (const [kind, entry] of Object.entries(step_catalog_js_1.STEP_CATALOG)) {
        strict_1.default.equal(entry.kind, kind);
        strict_1.default.ok(entry.shows.includes('record'), `${kind} names its record`);
        strict_1.default.equal(entry.right, 'operationInRecordCompany');
        strict_1.default.ok(entry.refusals.includes('permission'), `${kind} may be denied`);
        for (const reason of entry.refusals)
            strict_1.default.ok(linked_step_js_1.LINKED_STEP_REFUSALS.includes(reason), `${kind}: ${reason}`);
        strict_1.default.equal(new Set(entry.refusals).size, entry.refusals.length, `${kind} names a refusal twice`);
    }
});
(0, node_test_1.test)('an outcome belongs to one entry, and only its "does" writes', () => {
    const outcomes = Object.values(step_catalog_js_1.STEP_CATALOG)
        .filter(({ family }) => family === 'booking' || family === 'move')
        .flatMap(({ does, already }) => [does, already]);
    // The engine actions share one outcome: they run, or the list does not.
    strict_1.default.equal((0, step_catalog_js_1.entryOfOutcome)('run')?.family, 'action');
    strict_1.default.ok(!outcomes.includes('run'));
    strict_1.default.equal(new Set(outcomes).size, outcomes.length);
    strict_1.default.equal((0, step_catalog_js_1.entryOfOutcome)('alreadyReturned')?.kind, 'return');
    strict_1.default.equal((0, step_catalog_js_1.entryOfOutcome)('noBooking'), null);
    strict_1.default.deepEqual(outcomes.filter(step_catalog_js_1.outcomeActs), [
        'handOver',
        'return',
        'move',
    ]);
});
(0, node_test_1.test)('a step stored as before is read as before', () => {
    const stored = {
        kind: 'linkedStep',
        operationId: 'northstar.app:operation.custom_visit_rental_start',
        relationId: 'northstar.app:relation.custom_delivery_visit',
        schemaVersion: 'v6',
        stepId: 'northstar.app:linkedstep.custom_delivery_complete',
        time: 'confirmation',
        whenLinkEmpty: 'stop',
    };
    strict_1.default.deepEqual(linked_step_js_1.LinkedStepDefinition.parse(stored), stored);
    strict_1.default.equal((0, step_catalog_js_1.stepFamily)(linked_step_js_1.LinkedStepDefinition.parse(stored)), 'booking');
    strict_1.default.equal((0, step_catalog_js_1.stepFamily)(linked_step_js_1.LinkedStepDefinition.parse({ ...stored, operationKind: 'move' })), 'move');
    const reviewed = {
        stepId: stored.stepId,
        targetRecordId: 'a',
        targetRevision: 1,
    };
    strict_1.default.equal((0, linked_step_js_1.isReviewedLinkedMove)({ ...reviewed, expect: 'move' }), true);
    strict_1.default.equal((0, linked_step_js_1.isReviewedLinkedMove)({
        ...reviewed,
        bookingId: 'b',
        bookingRevision: 1,
        expect: 'handOver',
    }), false);
});

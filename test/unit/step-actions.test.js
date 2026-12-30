"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-1 (c): the engine actions of the catalogue as steps: which are
 * offered and where, what a design with one may not say, the words the owner,
 * the approver and the person read, and what the step sends.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const capability_inserts_js_1 = require("../../packages/canonical-model/src/capability-inserts.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const step_actions_js_2 = require("../../apps/web/src/step-actions.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const REPAIR = (0, line_stock_fixture_js_1.ent)('repair_order');
const FOLLOW = (0, line_stock_fixture_js_1.ent)('follow_up');
const VISIT = (0, line_stock_fixture_js_1.ent)('visit');
const TAKE = (0, line_stock_fixture_js_1.op)('repair_order_lines_stock_draft_take');
const MAKE = (0, line_stock_fixture_js_1.op)('repair_order_follow_up_generate');
let built;
/** A Repair order that takes stock, is clocked on and makes a Follow up. */
function world() {
    if (built)
        return built;
    const first = (0, line_stock_fixture_js_1.applyChain)([(0, line_stock_fixture_js_1.hostChange)()]);
    strict_1.default.equal(first.status, 'applied');
    const clock = (0, index_js_2.draftTimeEntries)(first.authored, { entityId: REPAIR });
    const result = (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {}),
        ...clock,
        {
            kind: 'addRecordType',
            label: 'Follow up',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        { kind: 'addLink', entity: FOLLOW, label: 'Job', target: REPAIR },
        {
            kind: 'addRecordType',
            label: 'Visit',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        { kind: 'addLink', entity: VISIT, label: 'Job', target: REPAIR },
        {
            kind: 'declareLifecycle',
            entity: VISIT,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Started' }],
            transitions: [{ from: 'Planned', to: 'Started', label: 'Start' }],
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make follow up',
            source: REPAIR,
            gate: { states: ['northstar.app:state.custom_repair_order_parts_used'] },
            target: {
                kind: 'create',
                entity: FOLLOW,
                backLink: (0, line_stock_fixture_js_1.rel)('follow_up_job'),
                header: [{ from: (0, line_stock_fixture_js_1.fld)('repair_order_name'), to: (0, line_stock_fixture_js_1.fld)('follow_up_name') }],
                repeat: 'once',
            },
        },
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
    return (built = result.authored);
}
const clockIn = () => world().operations.find((operation) => operation.timeClock?.operation === 'clockIn').operationId;
const withSteps = (...patches) => (0, index_js_2.applyCustomizationPatches)(world(), patches.map((patch) => ({
    kind: 'addLinkedStep',
    ...patch,
})));
const compiled = (result) => {
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return (0, linked_step_js_1.compiledLinkedSteps)(result.authored);
};
(0, node_test_1.test)('the form offers each engine action once, on the record itself or through a link, and only after a move its button works after', () => {
    const targets = (0, index_js_2.linkedStepTargets)(world());
    const own = targets.find(({ entityId }) => entityId === REPAIR);
    const offered = (steps) => steps
        .filter(({ acts }) => acts)
        .map(({ acts, link, onlyAfter }) => [acts, link ?? null, onlyAfter]);
    strict_1.default.deepEqual(offered(own.steps).sort(), [
        ['clockIn', null, undefined],
        ['clockOut', null, undefined],
        ['makeRecord', null, ['Parts used']],
        ['makeSlip', null, undefined],
    ]);
    const visit = targets.find(({ entityId }) => entityId === VISIT);
    strict_1.default.deepEqual(offered(visit.steps)
        .map(([acts, link]) => [acts, link])
        .sort(), ['clockIn', 'clockOut', 'makeRecord', 'makeSlip'].map((acts) => [
        acts,
        (0, line_stock_fixture_js_1.rel)('visit_job'),
    ]));
    const draft = (action) => (0, index_js_2.draftLinkedStep)(targets, {
        kind: 'addLinkedStep',
        entity: REPAIR,
        action,
        operation: MAKE,
    });
    strict_1.default.deepEqual(draft('Parts used'), {
        kind: 'addLinkedStep',
        entity: REPAIR,
        action: 'Parts used',
        operation: MAKE,
    });
    strict_1.default.throws(() => draft('Done'), /does not work in the stage Done leads to\. It works after Parts used\./u);
    const move = own.moves.find(({ action }) => action === 'Parts used');
    strict_1.default.match((0, linked_step_js_2.linkedStepSentence)(own, move, own.steps.find(({ operation }) => operation === MAKE)), /^When a person confirms “Parts used” on a Repair order, the same confirmation also does “Make follow up” on the Repair order itself\. It makes the new record as that button does\. The person reads what it drafts before they confirm\. .*nothing of the action happens\.$/u);
});
(0, node_test_1.test)('what is stored: an action step without a link acts on the record itself, after the moves, and asks for rung 191', () => {
    const result = withSteps({ entity: REPAIR, action: 'Parts used', operation: TAKE }, { entity: REPAIR, action: 'Parts used', operation: MAKE });
    const { moves, problem } = compiled(result);
    strict_1.default.equal(problem, null);
    const steps = moves.get((0, line_stock_fixture_js_1.op)('repair_order_action_parts_used'));
    strict_1.default.deepEqual(steps.map((step) => [
        step.operationId,
        step.operationKind,
        step.relationId,
        step.targetEntityId,
    ]), [
        [TAKE, 'action', undefined, REPAIR],
        [MAKE, 'action', undefined, REPAIR],
    ]);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(result.authored).includes(linked_step_js_1.LINKED_STEP_LIST_OPERATION_READER));
});
(0, node_test_1.test)('a design is refused in words where the button could not work; a draft may come from a record the list moved', () => {
    strict_1.default.equal(compiled(withSteps({ entity: REPAIR, action: 'Done', operation: MAKE }))
        .problem?.rule, 'This step’s button does not work in the stage the action leads to.');
    strict_1.default.equal(compiled(withSteps({
        entity: VISIT,
        action: 'Start',
        link: (0, line_stock_fixture_js_1.rel)('visit_job'),
        operation: (0, line_stock_fixture_js_1.op)('repair_order_action_parts_used'),
    }, {
        entity: VISIT,
        action: 'Start',
        link: (0, line_stock_fixture_js_1.rel)('visit_job'),
        operation: MAKE,
    })).problem, null, 'a draft from the stage the list moves the job to is refused');
    // “Start the visit: move the job to In progress and clock me in.”
    const start = withSteps({
        entity: VISIT,
        action: 'Start',
        link: (0, line_stock_fixture_js_1.rel)('visit_job'),
        operation: clockIn(),
    }, {
        entity: VISIT,
        action: 'Start',
        link: (0, line_stock_fixture_js_1.rel)('visit_job'),
        operation: (0, line_stock_fixture_js_1.op)('repair_order_action_parts_used'),
    });
    const list = compiled(start);
    strict_1.default.equal(list.problem, null);
    strict_1.default.deepEqual(list.moves
        .get((0, line_stock_fixture_js_1.op)('visit_action_start'))
        .map(({ operationKind }) => operationKind), ['move', 'action'], 'a move added later runs before the clock');
    // No other engine action is a step: posting, issuing and putting back.
    const linkable = world().operations.filter(({ operationId, effect }) => effect.kind === 'registeredCapabilityEffect' &&
        (0, linked_step_js_1.linkableAction)(world(), String(operationId), REPAIR)?.kind);
    strict_1.default.deepEqual(linkable.map(({ operationId }) => operationId).sort(), [TAKE, MAKE, clockIn(), clockIn().replace('_in', '_out')].sort());
});
(0, node_test_1.test)('every engine action of the catalogue says in the one table what it writes', () => {
    const pkg = (0, index_js_1.normalizeApplicationPackage)(structuredClone(world()));
    for (const id of [TAKE, MAKE, clockIn()]) {
        const operation = pkg.operations.find((o) => o.operationId === id);
        strict_1.default.ok(Object.hasOwn(capability_inserts_js_1.CAPABILITY_INSERTS, operation.effect.capability.targetId));
        strict_1.default.notEqual((0, capability_inserts_js_1.capabilityInserts)(operation, pkg).kind, 'unknown', `${id} writes nobody knows what`);
    }
});
const names = (kind, more = {}) => ({
    kind,
    step: 'Take',
    target: 'this repair order',
    made: 'Slip',
    typeLabel: 'Repair order',
    zone: 'America/Toronto',
    ...more,
});
const line = {
    kind: 'action',
    stepId: 's',
    operationId: TAKE,
    targetEntityId: REPAIR,
    targetRecordId: 'r',
};
(0, node_test_1.test)('the person reads what each step does or why it stops, and never a key', () => {
    const says = (kind, more = {}) => (0, step_actions_js_2.stepActionLine)({ ...line, outcome: 'run', ...more }, names(kind));
    strict_1.default.match(says('makeSlip'), /Nothing leaves stock until a person confirms/u);
    strict_1.default.match(says('billLines'), /The draft is not issued\./u);
    strict_1.default.match(says('clockOut', { clockedInAt: '2031-03-04T09:00:00Z' }), /clocked in since 4 March 2031, 04:00, without a note/u);
    strict_1.default.match((0, step_actions_js_2.stepActionLine)({ ...line, outcome: 'permission' }, names('makeSlip')), /You can't use Take/u);
    strict_1.default.match((0, step_actions_js_2.stepActionRefusal)(new Error('worker.notLinked'), names('clockIn')), /not linked to a worker/u);
    strict_1.default.equal((0, step_actions_js_2.stepActionRefusal)(new Error('some.internalKey'), names('makeRecord')), 'Take cannot be done now. Open the record and choose Take there to see why.');
});
(0, node_test_1.test)('the approver is told that the step is covered and its figures are not', () => {
    const told = (0, approval_linked_step_js_1.approvalStepSentence)({
        operationId: MAKE,
        targetEntityId: REPAIR,
        access: 'read',
        acts: true,
        own: true,
    }, [{ operationId: MAKE, label: 'Make follow up' }], { target: 'Repair order', state: String });
    strict_1.default.match(told, /“Make follow up” on this record itself/u);
    strict_1.default.match(told, /covers this step, but not its figures/u);
});
(0, node_test_1.test)('a step sends the record and nothing a person would have typed; its notes keep who may read them', () => {
    const reviewed = {
        stepId: 's',
        targetRecordId: 'r',
        targetRevision: 3,
        expect: 'run',
    };
    strict_1.default.deepEqual((0, step_actions_js_1.actionInput)('makeSlip', reviewed, 4), { recordId: 'r' });
    strict_1.default.deepEqual((0, step_actions_js_1.actionInput)('makeRecord', reviewed, 4), {
        recordId: 'r',
        expectedRevision: 4,
    });
    strict_1.default.equal((0, step_actions_js_1.actionInput)('clockOut', reviewed, 4), null);
    strict_1.default.deepEqual((0, step_actions_js_1.joinedStepNotes)(undefined, [
        {
            label: 'Bill lines',
            result: {
                drafted: 0,
                notes: ['Line 1 of 40.00 is billed already.'],
                noteReads: [{ plain: 'A line was left out.', about: ['x'] }],
            },
        },
    ]), {
        notes: [
            '“Bill lines” was done with it: nothing new was drafted.',
            'Line 1 of 40.00 is billed already.',
        ],
        noteReads: [
            {
                plain: '“Bill lines” was done with it: nothing new was drafted.',
                about: [],
            },
            { plain: 'A line was left out.', about: ['x'] },
        ],
    });
});

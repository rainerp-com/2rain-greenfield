"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-1, review round 1: the lists a design may not hold because they could
 * never finish, said the same by the compiler, the form and the assistant; the
 * keys a list takes, in one order; and what the pages say of a whole list.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const step_locks_js_1 = require("../../packages/postgres-provider/src/step-locks.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const approval_linked_step_js_1 = require("../../apps/web/src/approval-linked-step.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const step_edges_fixture_js_1 = require("../helpers/step-edges-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
let built;
const before = () => (built ??= (0, step_edges_fixture_js_1.edgesBefore)((0, linked_step_fixture_js_1.linkedStepBase)()));
const clock = (verb) => String(before().operations.find((operation) => operation.timeClock?.operation === verb).operationId);
const authoredWith = (from, steps) => {
    const result = (0, index_js_1.applyCustomizationPatches)(from, steps);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
/** What the compiler, and what the form and the assistant, say of a list. */
const said = (from, steps) => {
    const compiler = (0, linked_step_js_1.compiledLinkedSteps)(authoredWith(from, steps))
        .problem?.rule;
    const last = steps.at(-1);
    let form;
    try {
        (0, index_js_1.draftLinkedStep)((0, index_js_1.linkedStepTargets)(authoredWith(from, steps.slice(0, -1))), last);
    }
    catch (error) {
        form = error.message;
    }
    return [compiler, form];
};
const SWAP = step_edges_fixture_js_1.edge.entity('swap');
const [FIRST, SECOND] = [
    step_edges_fixture_js_1.edge.rel('swap_first_job'),
    step_edges_fixture_js_1.edge.rel('swap_second_job'),
];
const onSwap = (operation, link) => (0, step_edges_fixture_js_1.step)(SWAP, 'Complete', operation, link);
(0, node_test_1.test)('a person is clocked in on one record at a time: other lists are refused in the design, by one sentence everywhere', () => {
    const [clockIn, clockOut] = [clock('clockIn'), clock('clockOut')];
    const twice = said(before(), [
        onSwap(clockIn, FIRST),
        onSwap(clockIn, SECOND),
    ]);
    strict_1.default.match(String(twice[0]), /clocks the person in only once/u, 'a list that can never finish is accepted');
    strict_1.default.equal(twice[1], twice[0]);
    const inThenOut = said(before(), [
        onSwap(clockIn, FIRST),
        onSwap(clockOut, FIRST),
    ]);
    strict_1.default.match(String(inThenOut[0]), /out before it clocks them in, not after/u);
    strict_1.default.equal(inThenOut[1], inThenOut[0]);
    const outTwice = said(before(), [
        onSwap(clockOut, FIRST),
        onSwap(clockOut, SECOND),
    ]);
    strict_1.default.match(String(outTwice[0]), /clocks the person out only once/u);
    // “Clock out of one job, clock in on the other” stays allowed.
    strict_1.default.deepEqual(said(before(), [onSwap(clockOut, FIRST), onSwap(clockIn, SECOND)]), [undefined, undefined]);
});
(0, node_test_1.test)('a button is not a step where the list has moved the linked record out of its stages', () => {
    const REPAIR = (0, line_stock_fixture_js_1.ent)('repair_order');
    const VISIT = (0, line_stock_fixture_js_1.ent)('visit');
    // The slip's button works in Open only.
    const world = (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: {
                when: 'button',
                inStates: ['northstar.app:state.custom_repair_order_open'],
            },
        }),
        {
            kind: 'addRecordType',
            label: 'Visit',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        { kind: 'addLink', entity: VISIT, label: 'Job', target: REPAIR },
        { kind: 'addLink', entity: VISIT, label: 'Next job', target: REPAIR },
        {
            kind: 'declareLifecycle',
            entity: VISIT,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Started' }],
            transitions: [{ from: 'Planned', to: 'Started', label: 'Start' }],
        },
    ]);
    strict_1.default.equal(world.status, 'applied', JSON.stringify(world).slice(0, 600));
    const from = world.authored;
    const TAKE = (0, line_stock_fixture_js_1.op)('repair_order_lines_stock_draft_take');
    const used = (0, line_stock_fixture_js_1.op)('repair_order_action_parts_used');
    const list = (slipOn) => [
        (0, step_edges_fixture_js_1.step)(VISIT, 'Start', used, (0, line_stock_fixture_js_1.rel)('visit_job')),
        (0, step_edges_fixture_js_1.step)(VISIT, 'Start', TAKE, slipOn),
    ];
    const same = said(from, list((0, line_stock_fixture_js_1.rel)('visit_job')));
    strict_1.default.match(String(same[0]), /does not work in the stage this list moves the linked record to\. Take that move or this step off the list, or do this step from an action of the linked record\.$/u, 'a slip that can never be made is accepted');
    strict_1.default.equal(same[1], same[0]);
    strict_1.default.deepEqual(said(from, list((0, line_stock_fixture_js_1.rel)('visit_next_job'))), [
        undefined,
        undefined,
    ]);
});
(0, node_test_1.test)('the rule of a list, on every short list, against a plain run of it', () => {
    // A truth of its own: play the list on two linked records and one clock.
    const kinds = {
        move: { family: 'move', leadsTo: 'b' },
        slip: { family: 'action', acts: 'makeSlip', stateIds: ['a'] },
        slipB: { family: 'action', acts: 'makeSlip', stateIds: ['b'] },
        clockIn: { family: 'action', acts: 'clockIn' },
        clockOut: { family: 'action', acts: 'clockOut' },
    };
    const steps = Object.entries(kinds).flatMap(([name, facts]) => ['one', 'two'].map((link) => ({
        ...facts,
        name,
        link,
        operation: name,
    })));
    const finishes = (list) => {
        // It is enough that ONE state of the world lets every step run.
        for (const [one, two] of ['aa', 'ab', 'ba', 'bb'])
            for (const openOn of [null, 'one', 'two']) {
                const stage = { one: one, two: two };
                let open = openOn;
                const ran = list.every(({ name, link, stateIds }) => {
                    if (name === 'move') {
                        if (stage[link] !== 'a')
                            return false;
                        stage[link] = 'b';
                    }
                    if (stateIds && !stateIds.includes(stage[link]))
                        return false;
                    if (name === 'clockIn') {
                        if (open)
                            return false;
                        open = link;
                    }
                    if (name === 'clockOut') {
                        if (open !== link || openOn !== link)
                            return false;
                        open = null;
                    }
                    return true;
                });
                if (ran)
                    return true;
            }
        return false;
    };
    const order = (list) => list.every(({ family }, at) => family === 'action' ||
        list.slice(0, at).every((prior) => prior.family === 'move'));
    const unique = (list) => new Set(list.map(({ link, operation }) => `${link} ${operation}`)).size ===
        list.length;
    let checked = 0;
    const walk = (list) => {
        if (list.length) {
            checked += 1;
            const accepted = (0, linked_step_js_1.stepListProblem)(list, undefined) === undefined;
            if (!order(list) || !unique(list))
                strict_1.default.equal(accepted, false);
            else if (!finishes(list))
                strict_1.default.ok(!accepted, `accepted and never finishes: ${list.map(({ name, link }) => `${name} ${link}`).join(', ')}`);
            else
                strict_1.default.ok(accepted, list.map(({ name }) => name).join(', '));
        }
        if (list.length < 3)
            for (const next of steps)
                walk([...list, next]);
    };
    walk([]);
    strict_1.default.equal(checked, 10 + 100 + 1000);
});
(0, node_test_1.test)('a list takes every engine’s key, sorted, whatever the order of its steps', () => {
    const authored = before();
    const operations = [
        ...authored.operations,
        {
            operationId: 'n',
            lifecycle: 'active',
            effect: {
                kind: 'createRecordEffect',
                entity: { targetId: 'northstar.app:entity.purchase_order' },
            },
            inputContract: { assignedFields: [{ sequenceId: 'purchase' }] },
        },
        {
            operationId: 'm',
            lifecycle: 'active',
            effect: {
                kind: 'createRecordEffect',
                entity: { targetId: 'northstar.app:entity.sales_order' },
            },
            inputContract: { assignedFields: [{ sequenceId: 'sale' }] },
        },
    ];
    const acts = (label) => ({
        compiled: {
            stepId: label,
            operationId: (0, step_edges_fixture_js_1.buttonOf)(authored, label),
            targetEntityId: 'x',
            time: 'confirmation',
            whenLinkEmpty: 'stop',
            operationKind: 'action',
        },
        reviewed: { targetRecordId: `record of ${label}` },
        company: 'c',
    });
    const labels = ['Raise sale', 'Bill work order', 'Raise purchase'];
    const keys = (list) => (0, step_locks_js_1.stepKeyTexts)(authored.documentGenerations, operations, { relations: [] }, { tenantId: 't', environmentId: 'e' }, list.map(acts));
    const all = keys(labels);
    strict_1.default.deepEqual(all.sequences, ['t:e:purchase', 't:e:sale']);
    // One for each step, and MANY-MAKERS-1's: the draft a bill step may share
    // with another button from the same record.
    strict_1.default.equal(all.engines.length, 4);
    strict_1.default.deepEqual(all.engines.filter((key) => key.startsWith('northstar.docgen.draft:')), keys(['Bill work order']).engines.filter((key) => key.startsWith('northstar.docgen.draft:')));
    strict_1.default.equal(all.engines.filter((key) => key.startsWith('northstar.docgen.draft:'))
        .length, 1);
    strict_1.default.equal(all.creates, true);
    strict_1.default.equal(keys(['Bill work order']).creates, false);
    strict_1.default.deepEqual([...all.engines].sort(), all.engines);
    strict_1.default.deepEqual(keys([...labels].reverse()), all);
    // SERVICE-DUE-1: the key of what is due again is taken here too, before any
    // row, as its own button takes it.
    const due = (0, step_locks_js_1.stepKeyTexts)(authored.documentGenerations, operations, { relations: [] }, { tenantId: 't', environmentId: 'e' }, [acts('Raise sale')], {
        readings: [],
        rules: [
            {
                done: { relationId: 'made for' },
                followUp: { operationIds: [(0, step_edges_fixture_js_1.buttonOf)(authored, 'Raise sale')] },
            },
        ],
    });
    strict_1.default.ok(due.engines.includes('northstar.due:t|e|c|made for|record of Raise sale'), 'a list takes the key of a due job after the rows');
});
(0, node_test_1.test)('each step has a request of its own, the same one for the same press', () => {
    strict_1.default.equal((0, step_actions_js_1.stepRequestId)('p', 's'), (0, step_actions_js_1.stepRequestId)('p', 's'));
    strict_1.default.notEqual((0, step_actions_js_1.stepRequestId)('p', 's'), (0, step_actions_js_1.stepRequestId)('p', 's.2'));
    strict_1.default.notEqual((0, step_actions_js_1.stepRequestId)('p', 's'), (0, step_actions_js_1.stepRequestId)('q', 's'));
    strict_1.default.match((0, step_actions_js_1.stepRequestId)('p', 's'), /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u);
});
(0, node_test_1.test)('no page says “it links to” of a step on the record itself', () => {
    const link = { relationId: 'r' };
    strict_1.default.equal((0, semantic_operation_gateway_js_1.linkedStepWhere)([link]), 'a step on the record it links to');
    strict_1.default.equal((0, semantic_operation_gateway_js_1.linkedStepWhere)([{}]), 'a step on the record itself');
    strict_1.default.equal((0, semantic_operation_gateway_js_1.linkedStepWhere)([{}, link]), 'steps on the record itself and on one it links to');
    const removals = (0, index_js_1.linkedStepRemovals)(authoredWith(before(), [
        (0, step_edges_fixture_js_1.step)(step_edges_fixture_js_1.ORDER, 'Close', (0, step_edges_fixture_js_1.buttonOf)(before(), 'Make order docket')),
        (0, step_edges_fixture_js_1.step)(step_edges_fixture_js_1.ORDER, 'Close', (0, step_edges_fixture_js_1.buttonOf)(before(), 'Make job docket'), step_edges_fixture_js_1.edge.rel('work_order_job')),
    ])).filter(({ entityId }) => entityId === step_edges_fixture_js_1.ORDER);
    strict_1.default.deepEqual(removals.map((removal) => /on (the [^.]+)\./u.exec((0, linked_step_js_2.linkedStepRemovalSentence)(removal))[1]), ['the Work order itself', 'the Job it links to']);
});
(0, node_test_1.test)('the approver reads once, after the steps, what is done together', () => {
    const told = (whenRefused) => (0, approval_linked_step_js_1.recordApprovalSteps)([], {
        linkedSteps: [1, 2, 3].map((n) => ({
            operationId: `o${String(n)}`,
            targetEntityId: 'job',
            access: 'read',
            targetRecordId: 'r',
            ...(n === 1 && whenRefused ? { whenRefused } : {}),
        })),
    }, () => 'Job');
    for (const [text, whole] of [
        [told(), 'All of it is done together, or none of it.'],
        [told('goOn'), 'Everything else is done together, or none of it.'],
    ]) {
        strict_1.default.equal(text.split(whole).length, 2, text);
        strict_1.default.equal(text.includes('both are done, or neither'), false, text);
    }
});
(0, node_test_1.test)('the assistant reads the choices, not the rules behind them', () => {
    const target = (0, index_js_1.linkedStepTargets)(before()).find(({ entityId }) => entityId === SWAP);
    const listed = JSON.parse((0, linked_step_js_2.listedForAssistant)(target));
    strict_1.default.ok(listed.steps.length);
    strict_1.default.ok([...listed.steps, ...listed.moves].every((x) => !('facts' in x)));
});

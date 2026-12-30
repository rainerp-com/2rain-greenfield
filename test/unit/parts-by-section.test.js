"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_invoiced_js_1 = require("../../apps/web/src/record-invoiced.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const declare_cost_plan_js_1 = require("../../packages/customization/src/apply/declare-cost-plan.js");
const line_cost_move_js_1 = require("../../packages/postgres-provider/src/line-cost-move.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const record_fact_forms_js_1 = require("../../apps/web/src/record-fact-forms.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const parts_by_section_choice_js_1 = require("../helpers/parts-by-section-choice.js");
const parts_by_section_steps_js_1 = require("../helpers/parts-by-section-steps.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const withIt = (0, three_in_one_setup_js_1.composeSteps)(parts_by_section_steps_js_1.SECTION_STEPS).authored;
const without = (0, three_in_one_setup_js_1.composeSteps)(parts_by_section_steps_js_1.SECTION_STEPS.slice(0, -1)).authored;
const hostOf = (authored) => (0, declare_cost_plan_js_1.costPlanHosts)(authored).find((one) => one.entityId === (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB));
(0, node_test_1.default)('the form lists the one way a line can say its section, once', () => {
    strict_1.default.deepEqual(hostOf(without).countsFor.map((one) => one.label), ['“For section” of the line, of the same Projects']);
    strict_1.default.deepEqual(hostOf(withIt).countsFor, []);
    strict_1.default.equal(hostOf(withIt).chosen, '“For section” of the line, of the same Projects');
    strict_1.default.equal((0, line_stock_js_1.hasLineCostFor)(without), false);
    strict_1.default.equal((0, line_stock_js_1.hasLineCostFor)(withIt), true);
    strict_1.default.equal(line_stock_js_1.LINE_COST_OPERATION_READER, 245);
});
(0, node_test_1.default)('what a line names collects costs from then on; nothing else changes', () => {
    const kinds = (authored) => authored.costObjects.map((one) => String(one.entityId));
    strict_1.default.ok(!kinds(without).includes((0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION)));
    strict_1.default.deepEqual(kinds(withIt), [...kinds(without), (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION)]);
    const rest = ({ costObjects: _costs, operations: _operations, ...others }) => {
        void [_costs, _operations];
        return others;
    };
    // The button of its act is written into the design of the line's page.
    const { surfaces, ...others } = rest(withIt);
    const { surfaces: before, ...same } = rest(without);
    strict_1.default.deepEqual(others, same);
    const LINES_PAGE = 'northstar.app:surface.custom_jobs_lines_detail';
    // The invoices of the design have the buttons of their own part before it.
    strict_1.default.ok(!before.find((one) => one.surfaceId === LINES_PAGE).popupActions);
    strict_1.default.deepEqual(surfaces.map(({ popupActions, ...page }) => {
        if (page.surfaceId !== LINES_PAGE)
            return popupActions ? { ...page, popupActions } : page;
        strict_1.default.ok(popupActions);
        strict_1.default.deepEqual(popupActions.map(({ label, place, target }) => [label.text, target.action, place]), [['Change “For section”', 'moveLine', 'line']]);
        return page;
    }), before);
});
(0, node_test_1.default)('the approver reads that nothing is posted, and nothing more later', () => {
    const [counts, stays, button, ...more] = (0, declare_cost_plan_js_1.costPlanSentences)(without, withIt);
    strict_1.default.match(counts, /count for what the line names: “For section”/u);
    strict_1.default.match(stays, /nothing is posted for this, and no closed month/u);
    strict_1.default.match(button, /each line gets “Change “For section””.*Whoever may edit the line may use it.*The assistant, links and automatic steps cannot/u);
    strict_1.default.deepEqual(more, []);
    strict_1.default.deepEqual((0, declare_cost_plan_js_1.costPlanSentences)(withIt, withIt), []);
});
const posted = {
    status: 'available',
    cutover: '2026-01-01',
    months: [],
    totals: [
        {
            currency: 'CAD',
            revenue: '0.00',
            parts: '0.00',
            otherCost: '0.00',
            cost: '0.00',
            margin: '0.00',
        },
    ],
};
const own = (amount, waiting = 0) => ({
    status: 'available',
    own: true,
    kind: 'Sections',
    waiting,
    partsWaiting: 0,
    parts: [],
    taken: [],
    totals: [{ currency: 'CAD', amount }],
    months: [{ month: '2026-05', currency: 'CAD', amount }],
    beside: [],
    moves: [],
});
const billed = {
    status: 'ready',
    totals: [
        {
            currency: 'CAD',
            invoiced: '600.00',
            draft: '0.00',
            credited: '0.00',
            booked: '0.00',
        },
    ],
};
(0, node_test_1.default)('the margin of a section holds its own parts: 600.00 less 21.75 is 578.25', () => {
    const parts = {
        posted,
        labour: undefined,
        invoiced: billed,
        partsFor: own('21.75'),
    };
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginColumns)(parts), [
        'Currency',
        'Billed',
        'Posted cost',
        'Parts of its lines',
        'All cost',
        'Margin',
    ]);
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)(parts).rows, [
        ['CAD', '600.00', '0.00', '21.75', '21.75', '578.25'],
    ]);
});
(0, node_test_1.default)('no margin while a part waits for the books or is not shown', () => {
    const rest = { posted, labour: undefined, invoiced: billed };
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({ ...rest, partsFor: own('21.75', 1) }), {
        rows: [],
        notes: [
            'The margin is not shown, because the cost of 1 part for this record waits to be posted.',
        ],
    });
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({ ...rest, partsFor: { status: 'withheld' } }).rows, []);
});
(0, node_test_1.default)('a record whose lines name sections keeps its own margin; the rows add up', () => {
    const partsFor = {
        status: 'available',
        own: false,
        kind: 'Sections',
        waiting: 0,
        partsWaiting: 0,
        taken: [],
        parts: [
            { record: 'a', name: 'Frame', currency: 'CAD', amount: '21.75' },
            { record: 'b', name: null, currency: 'CAD', amount: '7.25' },
            { record: null, name: null, currency: 'CAD', amount: '1.00' },
        ],
        totals: [{ currency: 'CAD', amount: '30.00' }],
        beside: [
            { what: 'other', currency: 'CAD', amount: '98.00' },
            { what: 'finished', currency: 'CAD', amount: '-128.00' },
        ],
        moves: [],
        months: [],
    };
    strict_1.default.deepEqual((0, record_invoiced_js_1.partsForWords)(partsFor).rows, [
        ['Frame', 'CAD', '21.75'],
        ['Not shown', 'CAD', '7.25'],
        ['No Sections named', 'CAD', '1.00'],
        ['Not from a line: bills, journals and the rest', 'CAD', '98.00'],
        ['Gone into finished goods', 'CAD', '-128.00'],
        ['Together', 'CAD', '0.00'],
    ]);
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({ posted, labour: undefined, invoiced: billed, partsFor }).rows, [['CAD', '600.00', '0.00', '0.00', '600.00']]);
    strict_1.default.equal((0, record_invoiced_js_1.partsForWords)(undefined), null);
});
(0, node_test_1.default)('a section that takes parts itself keeps 578.25, and says both', () => {
    const both = {
        ...own('21.75'),
        kind: 'Places',
        parts: [{ record: 'a', name: 'Hinge', currency: 'CAD', amount: '14.50' }],
        taken: [{ record: 'a', currency: 'CAD', amount: '14.50' }],
    };
    strict_1.default.deepEqual((0, record_invoiced_js_1.marginWords)({
        posted,
        labour: undefined,
        invoiced: billed,
        partsFor: both,
    }).rows, [['CAD', '600.00', '0.00', '21.75', '21.75', '578.25']]);
    strict_1.default.deepEqual((0, record_invoiced_js_1.partsForWords)(both).rows.at(-1), [
        'Together',
        'CAD',
        '21.75',
    ]);
    strict_1.default.deepEqual((0, record_invoiced_js_1.takenForWords)(both).rows, [
        ['Hinge', 'CAD', '14.50'],
        ['Together', 'CAD', '14.50'],
    ]);
    strict_1.default.equal((0, record_invoiced_js_1.takenForWords)(own('21.75')), null);
});
(0, node_test_1.default)('a section says when a line came or went, and that hours are not in it', () => {
    const { notes } = (0, record_invoiced_js_1.partsForWords)({
        ...own('7.25'),
        moves: [{ day: '2026-06-03', currency: 'CAD', amount: '-21.75' }],
    });
    strict_1.default.ok(notes.includes('On 2026-06-03 a line went to another record and took CAD 21.75 along. What was billed before does not change.'));
    strict_1.default.ok(notes.some((note) => note.startsWith('Time clocked on lines')));
});
const SETTER = 'northstar.app:operation.custom_jobs_lines_for_section_set';
const compile = (authored) => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
const operationsOf = (authored) => authored.operations;
(0, node_test_1.default)('one action, with the right that edits the line today and always a yes', () => {
    const setter = operationsOf(withIt).find((o) => o.operationId === SETTER);
    const edit = operationsOf(withIt).find((o) => o.operationId === 'northstar.app:operation.custom_jobs_lines_update');
    strict_1.default.deepEqual(setter.permission, edit.permission);
    strict_1.default.equal(setter.confirmation, 'humanRequired');
    strict_1.default.deepEqual(withIt.permissions, without.permissions);
    strict_1.default.deepEqual([...(0, line_stock_js_1.lineCostSetters)(withIt)], [[SETTER, 'northstar.app:relation.custom_jobs_lines_for_section']]);
    strict_1.default.deepEqual([...(0, line_stock_js_1.lineCostSetters)(without)], []);
});
(0, node_test_1.default)('A9 stays for every other link of a line, and for another right', () => {
    const changed = (change) => {
        const authored = structuredClone(withIt);
        const all = operationsOf(authored);
        change(all.find((o) => o.operationId === SETTER), all);
        return () => compile(authored);
    };
    // The same action on another optional link of a line: the section of a task.
    strict_1.default.throws(changed((setter, all) => {
        const task = 'northstar.app:operation.custom_jobs_tasks_update';
        const edit = all.find((o) => o.operationId === task);
        all.push({
            ...edit,
            operationId: 'northstar.app:operation.custom_jobs_tasks_section_set',
            confirmation: 'humanRequired',
            effect: {
                ...setter.effect,
                entity: edit.effect.entity,
                relationId: 'northstar.app:relation.custom_jobs_tasks_of_section',
            },
        });
    }), /COMPILER_SET_RELATION_UNSUPPORTED/u, 'A9: a link of a line got an action');
    // A second action on the one link that has one.
    strict_1.default.throws(changed((setter, all) => all.push({ ...setter, operationId: `${SETTER}_again` })), /COMPILER_SET_RELATION_UNSUPPORTED/u, 'A9: a second action on the link of a line');
    strict_1.default.throws(changed((setter) => {
        setter.permission = {
            ...setter.permission,
            targetId: 'northstar.app:permission.custom_jobs_lines_create',
        };
    }), /costFor/u, 'the move of a line asks for another right than its edit');
});
(0, node_test_1.default)('the assistant is never offered it', () => {
    const { artifacts } = (0, composed_application_runtime_js_1.parseCompiledApplication)(compile(withIt)).application
        .compiled.bundle;
    const discovery = artifacts
        .map((artifact) => Buffer.from(artifact.canonicalBytes).toString('utf8'))
        .find((text) => text.includes('agent-discovery-payload'));
    const offered = JSON.parse(discovery).operations;
    const ids = offered.map((one) => one.operationId);
    strict_1.default.ok(ids.includes('northstar.app:operation.custom_jobs_lines_update'));
    strict_1.default.ok(!ids.includes(SETTER), 'the move of a line is offered');
});
(0, node_test_1.default)('the yes names both sections, the day and what moves', () => {
    const told = (more) => (0, line_cost_move_js_1.lineMoveEffects)({
        record: 'W-1',
        from: 'Frame',
        to: 'Gate',
        day: '2026-06-03',
        cost: [{ currency: 'CAD', amount: '21.75' }],
        waiting: 0,
        ...more,
    });
    strict_1.default.deepEqual(told({}).slice(0, 2), [
        'CAD 21.75, what its parts have cost so far, leaves Frame and comes to Gate.',
        'It counts from 3 June 2026. The months before stay as they are.',
    ]);
    strict_1.default.equal(told({ cost: null, from: null })[0], 'What its parts have cost comes to Gate. The amount is not shown to you.');
    strict_1.default.equal(told({ cost: [], waiting: 1 })[1], '1 movement of it is not posted yet. Its cost follows the line.');
});
(0, node_test_1.default)('where every line must name its section the choice is made, without a button', () => {
    const before = structuredClone(without);
    const link = before.relations.find((one) => one.relationId === 'northstar.app:relation.custom_jobs_lines_for_section');
    link.required = true;
    const after = structuredClone(before);
    strict_1.default.equal((0, declare_cost_plan_js_1.applyCostPlan)(after, (0, parts_by_section_choice_js_1.declareCostPlanChoice)(after, (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB))), null);
    strict_1.default.equal((0, line_stock_js_1.hasLineCostFor)(after), true);
    strict_1.default.deepEqual([...(0, line_stock_js_1.lineCostSetters)(after)], []);
    strict_1.default.ok(compile(after), 'the design is refused');
    const [, , saved] = (0, declare_cost_plan_js_1.costPlanSentences)(before, after);
    strict_1.default.match(saved, /every line must name one.*For another one, add a new line that names it/u);
    strict_1.default.doesNotMatch(saved, /something else in this design/u);
});
(0, node_test_1.default)('a condition through a line says so, and stays closed in the real sign-in', () => {
    const waits = parts_by_section_steps_js_1.SECTION_BILL_STEPS.findIndex((step) => step.name.startsWith('It starts when a line for it'));
    const change = parts_by_section_steps_js_1.SECTION_BILL_STEPS[waits].draft({});
    const before = (0, three_in_one_setup_js_1.composeSteps)(parts_by_section_steps_js_1.SECTION_BILL_STEPS.slice(0, waits));
    const target = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(before.authored)).guardMoves.find((one) => one.entityId === (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION));
    const from = target.linkedHere.find((one) => one.relationId === change.requires.link);
    const drafted = (0, record_fact_forms_js_1.recordFactSubmission)(target, {
        requires: 'linkedHereIn',
        linkedHere: from.relationId,
        [`stage:${from.states.find((one) => one.label === 'Open').id}`]: 'on',
        [`stage:${from.states.find((one) => one.label === 'Closed').id}`]: 'on',
    });
    strict_1.default.deepEqual(drafted, change.requires, 'the form leaves the marker out');
    strict_1.default.equal((0, staff_review_kinds_js_1.holdsClosedPart)(change), true);
    const { throughLines, ...unmarked } = change.requires;
    strict_1.default.equal(throughLines, true);
    const tried = (0, apply_js_1.applyCustomizationPatches)(before.base, [
        ...before.changes.map((one) => one.patch),
        { ...change, requires: unmarked },
    ]);
    strict_1.default.match(JSON.stringify(tried), /there is a line\. Say that the stage of the record it stands on is asked/u);
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * START-UNDO-1: which presses can be undone, in the words an owner reads, by
 * the one check that Customize and the compiler share.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const press_undo_js_1 = require("../../packages/canonical-model/src/press-undo.js");
const customize_press_undo_form_js_1 = require("../../apps/web/src/customize-press-undo-form.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const press_undo_draft_js_1 = require("../../packages/customization/src/press-undo-draft.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const start_undo_fixture_js_1 = require("../helpers/start-undo-fixture.js");
const before = (0, start_undo_fixture_js_1.starts)();
const refusal = (...more) => {
    const result = (0, record_follows_fixture_js_1.applyFollows)([...before, ...more]);
    return result.status === 'applied'
        ? 'applied'
        : result.message;
};
const authored = (...more) => {
    const result = (0, record_follows_fixture_js_1.applyFollows)([...before, ...more]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
(0, node_test_1.default)('what can be undone is said, and what cannot is refused in words', () => {
    strict_1.default.equal(refusal((0, start_undo_fixture_js_1.undo)('quote', 'quote_job_generate')), 'applied');
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.undo)('quote', 'phase_job_generate')), /Choose a button of Quote that makes records/u);
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.undo)('hire', 'hire_action_start_hire')), /“Start hire” changes the stage of the Hire\. Choose the action that leads straight back/u);
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.undo)('hire', 'hire_action_start_hire', 'hire_action_end')), /Choose the action that leads straight back/u);
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.undo)('hire', 'hire_action_back_to_quote', 'hire_action_start_hire')), /“Back to quote” makes no records/u);
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.undo)('quote', 'quote_job_generate', 'quote_action_back_to_draft')), /does not change the stage of the Quote/u);
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.button)('Buy again', 'job', 'purchase', { repeat: 'eachPress' }), (0, start_undo_fixture_js_1.undo)('job', 'job_purchase_generate')), /which press made which is not kept/u);
    // A purchase has no stage that is marked as called off.
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.button)('Buy', 'job', 'purchase'), (0, start_undo_fixture_js_1.undo)('job', 'job_purchase_generate')), /No action calls a Purchase off/u);
    strict_1.default.match(refusal((0, start_undo_fixture_js_1.undo)('quote', 'quote_job_generate'), (0, start_undo_fixture_js_1.undo)('quote', 'quote_job_generate', undefined, 'Undo it again')), /already has a button that undoes “Start jobs”/u);
});
(0, node_test_1.default)('an action that does more than make records is not offered', () => {
    const more = [
        {
            kind: 'addField',
            entity: (0, record_follows_fixture_js_1.id)('entity', 'hire'),
            field: { label: 'Started', type: 'date' },
        },
        {
            kind: 'addLinkedStep',
            entity: (0, record_follows_fixture_js_1.id)('entity', 'hire'),
            action: 'Start hire',
            operation: (0, start_undo_fixture_js_1.op)('hire_update'),
            setField: {
                fieldId: (0, record_follows_fixture_js_1.id)('field', 'hire_started'),
                value: { kind: 'today' },
            },
        },
    ];
    strict_1.default.match(refusal(...more, (0, start_undo_fixture_js_1.undo)('hire', 'hire_action_start_hire', 'hire_action_back_to_quote')), /“Start hire” does more than make records/u);
});
(0, node_test_1.default)('an action that also holds stock is refused in words, and not offered', () => {
    const order = (0, line_stock_fixture_js_1.ent)('repair_order');
    const used = (0, start_undo_fixture_js_1.op)('repair_order_action_parts_used');
    const reopen = (0, start_undo_fixture_js_1.op)('repair_order_action_reopen');
    const at = (hold) => (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, hold),
        (0, start_undo_fixture_js_1.type)('Follow up'),
        {
            kind: 'addLink',
            entity: (0, line_stock_fixture_js_1.ent)('follow_up'),
            label: 'Job',
            target: order,
        },
        {
            kind: 'declareLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('follow_up'),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
            transitions: [
                { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
            ],
        },
        {
            ...(0, start_undo_fixture_js_1.button)('Make follow up', 'repair_order', 'follow_up'),
            target: {
                kind: 'create',
                entity: (0, line_stock_fixture_js_1.ent)('follow_up'),
                backLink: (0, line_stock_fixture_js_1.rel)('follow_up_job'),
                header: [
                    { from: (0, line_stock_fixture_js_1.fld)('repair_order_name'), to: (0, line_stock_fixture_js_1.fld)('follow_up_name') },
                ],
                repeat: 'eachPress',
            },
        },
        {
            kind: 'addLinkedStep',
            entity: order,
            action: 'Parts used',
            operation: (0, start_undo_fixture_js_1.op)('repair_order_follow_up_generate'),
        },
    ]);
    const drawn = (hold) => {
        const result = at(hold);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        return result.authored;
    };
    const why = (def) => (0, press_undo_js_1.takeBackProblem)(def, {
        schemaVersion: 'v6',
        operationId: '',
        label: 'Undo',
        sourceEntityId: order,
        target: {
            kind: 'takeBack',
            pressOperationId: used,
            backOperationId: reopen,
        },
    });
    const plain = drawn({});
    strict_1.default.equal(why(plain), null);
    strict_1.default.ok((0, press_undo_draft_js_1.pressUndoTargets)(plain).some((one) => one.press === used));
    const holding = drawn({
        hold: {
            on: [used],
            releaseOn: ['cancel', 'invoice', 'reopen'].map((one) => (0, start_undo_fixture_js_1.op)(`repair_order_action_${one}`)),
        },
    });
    strict_1.default.match(why(holding) ?? '', /^“Parts used” also holds stock for the Repair order, and an undo cannot let that go\./u);
    strict_1.default.ok(!(0, press_undo_draft_js_1.pressUndoTargets)(holding).some((one) => one.press === used));
});
(0, node_test_1.default)('the form, the assistant and the change are one', () => {
    const targets = (0, press_undo_draft_js_1.pressUndoTargets)(authored());
    strict_1.default.deepEqual(targets.map(({ entityLabel, pressLabel, backs }) => [
        entityLabel,
        pressLabel,
        backs.map(({ label }) => label).join(),
    ]), [
        ['Delivery', 'Plan check', ''],
        ['Hire', 'Plan delivery', ''],
        ['Hire', 'Plan pickup', ''],
        ['Hire', 'Start hire', 'Back to quote'],
        ['Intake', 'Fix each fault', ''],
        ['Phase', 'Start job', ''],
        ['Quote', 'Start jobs', ''],
    ]);
    const press = (0, start_undo_fixture_js_1.op)('hire_action_start_hire');
    const drafted = (0, press_undo_draft_js_1.draftPressUndo)(targets, 'Undo this start', { press });
    strict_1.default.deepEqual(drafted.target, {
        kind: 'takeBack',
        press,
        back: (0, start_undo_fixture_js_1.op)('hire_action_back_to_quote'),
    });
    strict_1.default.deepEqual((0, document_generation_draft_js_1.draftDocumentGenerationFromInput)({ pressUndos: targets }, {
        kind: 'declareDocumentGeneration',
        label: 'Undo this start',
        undo: { press },
    }), drafted);
    strict_1.default.throws(() => (0, press_undo_draft_js_1.draftPressUndo)(targets, 'Undo', { press: (0, start_undo_fixture_js_1.op)('hire_action_end') }), /Choose a listed press to undo/u);
    const html = (0, customize_press_undo_form_js_1.pressUndoForms)(targets);
    strict_1.default.match(html, /Undo what “Start jobs” on Quote made/u);
    strict_1.default.match(html, /Each “Job” is called off by “Cancel” or “Stop”\./u);
});
(0, node_test_1.default)('no right is added; a design without the button keeps its bytes', () => {
    const plain = authored();
    const undone = authored(...(0, start_undo_fixture_js_1.undos)());
    const rights = (def) => def.permissions.map((p) => p.permissionId);
    strict_1.default.deepEqual(rights(undone), rights(plain));
    const generations = (0, index_js_2.documentGenerationsOf)(plain);
    strict_1.default.deepEqual((0, press_undo_js_1.boundTakeBacks)(plain, generations), generations);
});
(0, node_test_1.default)('the release names what it calls off and asks for its reader', () => {
    const surfaceOf = (def) => {
        const compiled = (0, line_totals_fixture_js_1.compileRental)(def, (0, apply_js_1.customPermissionBindings)(def));
        strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
        return compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    };
    strict_1.default.equal(surfaceOf(authored(...(0, start_undo_fixture_js_1.undos)())), press_undo_js_1.TAKE_BACK_SURFACE_READER);
    strict_1.default.ok(surfaceOf(authored()) < press_undo_js_1.TAKE_BACK_SURFACE_READER);
    const def = authored(...(0, start_undo_fixture_js_1.undos)());
    const [hire] = (0, press_undo_js_1.boundTakeBacks)(def, (0, index_js_2.documentGenerationsOf)(def).filter((one) => one.operationId === start_undo_fixture_js_1.UNDO.hire));
    strict_1.default.deepEqual(hire.target.made, [
        ...['delivery', 'pickup', 'check'].map((type) => ({
            entityId: (0, record_follows_fixture_js_1.id)('entity', type),
            callOffOperationIds: [
                (0, start_undo_fixture_js_1.op)(`${type}_action_cancel`),
                (0, start_undo_fixture_js_1.op)(`${type}_action_stop`),
            ],
        })),
    ]);
});
(0, node_test_1.default)('the history says why', () => {
    strict_1.default.equal((0, press_undo_js_1.pressUndoneWords)('{"reason":"wrong day","records":["x"]}'), 'Took back what a press made: wrong day');
    strict_1.default.equal((0, press_undo_js_1.pressUndoneWords)('?'), 'Took back what a press made');
});

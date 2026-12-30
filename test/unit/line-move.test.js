"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINES-MOVE-1: which lines a button may move, in the words an owner reads, by
 * the one check that Customize and the compiler share.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_line_move_form_js_1 = require("../../apps/web/src/customize-line-move-form.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_move_js_1 = require("../../packages/canonical-model/src/line-move.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const line_move_draft_js_1 = require("../../packages/customization/src/line-move-draft.js");
const relation_labels_js_1 = require("../../packages/customization/src/relation-labels.js");
const lines_move_fixture_js_1 = require("../helpers/lines-move-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const lines_move_change_js_1 = require("../helpers/lines-move-change.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const before = (0, lines_move_fixture_js_1.linesMoveTypes)();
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
const gate = (...stages) => ({
    ...(0, lines_move_fixture_js_1.moveButton)(),
    gate: { states: stages.map((one) => (0, record_follows_fixture_js_1.id)('state', `work_order_${one}`)) },
});
(0, node_test_1.default)('what can be moved is said, and what cannot is refused in words', () => {
    strict_1.default.equal(refusal((0, lines_move_fixture_js_1.moveButton)()), 'applied');
    strict_1.default.match(refusal((0, lines_move_fixture_js_1.moveButton)({ lines: (0, record_follows_fixture_js_1.id)('relation', `${lines_move_fixture_js_1.STAGE}_lines_parent`) })), /Choose a line table of Work order to move\./u);
    strict_1.default.match(refusal((0, lines_move_fixture_js_1.moveButton)({ along: undefined })), /Parts name a line of Tasks by “Tasks”\. Let them go along, so nothing is left behind\./u);
    const open = (0, lines_move_fixture_js_1.moveButton)();
    delete open.gate;
    strict_1.default.match(refusal(open), /Choose the stages of Work order in which its lines may be moved\./u);
    strict_1.default.match(refusal(gate('open', 'done')), /The lines of Work order cannot be edited in “Done”/u);
    strict_1.default.match(refusal((0, lines_move_fixture_js_1.moveButton)({ same: [(0, record_follows_fixture_js_1.id)('field', `${lines_move_fixture_js_1.TASK}_task`)] })), /Choose fields and links of Work order itself\./u);
    strict_1.default.match(refusal((0, lines_move_fixture_js_1.moveButton)(), { ...(0, lines_move_fixture_js_1.moveButton)(), label: 'Move them again' }), /Work order already has a button that moves these lines\./u);
});
(0, node_test_1.default)('the form, the assistant and the change are one', () => {
    const targets = (0, line_move_draft_js_1.lineMoveTargets)(authored());
    strict_1.default.deepEqual(targets.map(({ entityLabel, linesLabel, along }) => [
        entityLabel,
        linesLabel,
        along.map(({ label }) => label).join(),
    ]), [
        ['Work order', 'Tasks', 'Parts'],
        ['Work order', 'Parts', ''],
        ['Stage of work', 'Tasks', ''],
        ['Delivery', 'Order lines', ''],
    ]);
    const submitted = (0, customize_line_move_form_js_1.lineMoveSubmission)({
        moveLines: (0, record_follows_fixture_js_1.id)('relation', `${lines_move_fixture_js_1.TASK}_parent`),
        [`moveIn:${(0, record_follows_fixture_js_1.id)('state', 'work_order_open')}`]: '1',
        [`moveIn:${(0, record_follows_fixture_js_1.id)('state', 'work_order_under_way')}`]: '1',
        [`moveSame:${(0, record_follows_fixture_js_1.id)('relation', 'work_order_unit')}`]: '1',
    });
    const drafted = (0, line_move_draft_js_1.draftLineMove)(targets, 'Move chosen lines', submitted);
    strict_1.default.deepEqual(drafted, (0, lines_move_fixture_js_1.moveButton)());
    strict_1.default.deepEqual((0, document_generation_draft_js_1.draftDocumentGenerationFromInput)({ lineMoves: targets }, {
        kind: 'declareDocumentGeneration',
        label: 'Move chosen lines',
        moveLines: submitted,
    }), drafted);
    strict_1.default.throws(() => (0, line_move_draft_js_1.draftLineMove)(targets, 'Move', {
        lines: (0, record_follows_fixture_js_1.id)('relation', `${lines_move_fixture_js_1.PARTS}_task`),
    }), /Choose listed lines to move/u);
    const html = (0, customize_line_move_form_js_1.lineMoveForms)(targets);
    strict_1.default.match(html, /Move chosen Tasks of Work order/u);
    strict_1.default.match(html, /Its Parts, by “Task”, go along\./u);
    strict_1.default.match(html, /Both have the same \(Customer always\)/u);
});
(0, node_test_1.default)('what both must agree in is worked out, customer and all', () => {
    const def = authored((0, lines_move_fixture_js_1.moveButton)(), lines_move_fixture_js_1.moveGoods);
    const bound = (0, line_move_js_1.boundLineMoves)(def, (0, index_js_1.documentGenerationsOf)(def));
    strict_1.default.deepEqual(bound.map(({ target }) => target.agreeIds), [
        [
            (0, record_follows_fixture_js_1.id)('relation', 'work_order_customer'),
            (0, record_follows_fixture_js_1.id)('relation', 'work_order_unit'),
        ],
        [(0, record_follows_fixture_js_1.id)('relation', 'delivery_customer')],
    ]);
    const said = (0, line_move_js_1.lineMoveSentence)(def, (0, index_js_1.documentGenerationsOf)(def)[0], (0, relation_labels_js_1.relationLabels)(def));
    for (const words of [
        '“Move chosen lines” on “Work order” moves the lines a person ticks in Tasks to another Work order, or into a new one.',
        'Its Parts, by “Task”, go along with each line.',
        'Both have to be in “Open” or “Under way”.',
        'have the same Customer, Unit',
        'Nobody gets a new right.',
    ])
        strict_1.default.ok(said.includes(words), said);
});
(0, node_test_1.default)('a role kept to its own records and this button exclude each other', () => {
    const button = (def) => (0, lines_move_change_js_1.moveChange)(def, (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB), (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.TASK}_parent`), ['open']);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)(button, role_reads_fixture_js_1.ownJobs).said ?? '', /cannot be kept to its own/u);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)(role_reads_fixture_js_1.ownJobs, button).said ?? '', /its own/u);
});
(0, node_test_1.default)('no right is added; a design without the button keeps its bytes', () => {
    const plain = authored();
    const moved = authored((0, lines_move_fixture_js_1.moveButton)(), lines_move_fixture_js_1.moveGoods);
    const rights = (def) => def.permissions.map((p) => p.permissionId);
    strict_1.default.deepEqual(rights(moved), rights(plain));
    const generations = (0, index_js_1.documentGenerationsOf)(plain);
    strict_1.default.deepEqual((0, line_move_js_1.boundLineMoves)(plain, generations), generations);
});
(0, node_test_1.default)('the release asks for its reader', () => {
    const surfaceOf = (def) => {
        const compiled = (0, line_totals_fixture_js_1.compileRental)(def, (0, apply_js_1.customPermissionBindings)(def));
        strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
        return compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    };
    strict_1.default.equal(surfaceOf(authored((0, lines_move_fixture_js_1.moveButton)())), line_move_js_1.LINE_MOVE_SURFACE_READER);
    strict_1.default.ok(surfaceOf(authored()) < line_move_js_1.LINE_MOVE_SURFACE_READER);
});
(0, node_test_1.default)('the history of both says what went where', () => {
    const kept = (side, back = false) => JSON.stringify({
        side,
        other: 'x',
        names: ['Tasks 4', 'Tasks 5'],
        ...(back && { back }),
    });
    const named = () => 'W-2';
    strict_1.default.equal((0, line_move_js_1.linesMovedWords)(kept('from'), named), '2 lines went to W-2: Tasks 4, Tasks 5');
    strict_1.default.equal((0, line_move_js_1.linesMovedWords)(kept('to', true), named), 'Took back a move: 2 lines came from W-2: Tasks 4, Tasks 5');
    strict_1.default.equal((0, line_move_js_1.linesMovedWords)('?', named), '0 lines went to another record');
});

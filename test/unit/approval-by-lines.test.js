"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const staff_approval_screen_js_1 = require("../../apps/web/src/staff-approval-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const approval_amount_js_1 = require("../../packages/canonical-model/src/approval-amount.js");
const move_approval_draft_js_1 = require("../../packages/customization/src/move-approval-draft.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const bill_control_designs_js_1 = require("../helpers/bill-control-designs.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
// BILL-CONTROL-1, points 1 and 2: the form and the design of an approval that is
// asked because of a line. Loom agreements are a company's own type.
const authored = (0, monthly_books_designs_js_1.booksAuthored)([
    (0, monthly_books_designs_js_1.supplierTypes)(),
    ...(0, bill_control_designs_js_1.agreements)(),
    (0, bill_control_designs_js_1.plainApproval)(),
    ...(0, bill_control_designs_js_1.roles)(),
]);
const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
const PARENT = (0, bill_control_designs_js_1.relation)('custom_office_bill_lines_parent');
const line = (local) => (0, bill_control_designs_js_1.field)(`custom_office_bill_lines_${local}`);
const agreed = (local) => (0, bill_control_designs_js_1.field)(`custom_loom_agreement_${local}`);
(0, node_test_1.default)('over is over by more than either limit, exactly, whatever the spelling', () => {
    const both = { percent: '5', amount: '0.5' };
    for (const [value, over] of [
        ['10.5', false],
        ['10.500000', false],
        ['10.500000001', true],
        ['10', false],
        ['9', false],
        ['10.51', true],
    ])
        strict_1.default.equal((0, index_js_1.overLimit)(value, '10', both), over, value);
    // The one that is reached first decides.
    strict_1.default.equal((0, index_js_1.overLimit)('100.6', '100', both), true);
    strict_1.default.equal((0, index_js_1.overLimit)('2.11', '2', both), true);
    strict_1.default.equal((0, index_js_1.overLimit)('2.11', '2', { amount: '0.5' }), false);
    strict_1.default.equal((0, index_js_1.overLimit)('0.01', '0', { percent: '5' }), true);
    strict_1.default.equal((0, index_js_1.overLimit)('7', '6', { percent: '0' }), true);
    strict_1.default.equal((0, index_js_1.overLimit)('x', '6', { percent: '0' }), null);
});
(0, node_test_1.default)('any number of a line is compared with any of its kind on the record it names, and nothing else', () => {
    const [offer] = (0, index_js_1.lineLimitOffers)(definition, bill_control_designs_js_1.BILL);
    strict_1.default.equal(offer?.relationId, PARENT);
    strict_1.default.deepEqual(offer.against
        .filter(({ through }) => through[0] === bill_control_designs_js_1.NAMES_AGREED)
        .map(({ fieldId }) => fieldId)
        .sort(), [agreed('agreed_price'), agreed('came')]);
    const refused = (check) => (0, bill_control_designs_js_1.changed)(authored, {
        ...(0, bill_control_designs_js_1.limits)(),
        lines: { ...(0, bill_control_designs_js_1.limits)().lines, checks: [check] },
    });
    const [price] = (0, bill_control_designs_js_1.checks)();
    for (const [why, bad] of [
        ['money with a plain number', { ...price, againstFieldId: agreed('came') }],
        ['a text', { ...price, fieldId: line('item') }],
        ['no limit at all', { ...price, percent: undefined, amount: undefined }],
        ['another type’s link', { ...price, through: [PARENT] }],
    ]) {
        const result = refused(JSON.parse(JSON.stringify(bad)));
        const problem = result.status === 'applied'
            ? (0, move_approvals_js_1.moveApprovalProblem)((0, index_js_1.normalizeApplicationPackage)(result.authored))
            : result.status;
        strict_1.default.ok(problem, why);
    }
});
(0, node_test_1.default)('only Issue of a document of the books waits for a yes, never edits of one that is issued', () => {
    // POSTED-FREEZE-1, door 2: such a yes would let an issued line be changed.
    const problemOf = (patch) => {
        const result = (0, bill_control_designs_js_1.changed)(authored, patch);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        return (0, move_approvals_js_1.moveApprovalProblem)((0, index_js_1.normalizeApplicationPackage)(result.authored));
    };
    strict_1.default.equal(problemOf((0, bill_control_designs_js_1.limits)()), null);
    for (const entity of [bill_control_designs_js_1.BILL, bill_control_designs_js_1.BILL_LINES])
        strict_1.default.match(problemOf({
            kind: 'requireApproval',
            entity,
            changes: true,
            whileIn: ['Open'],
        })?.rule ?? `an approval of edits of ${entity} was admitted`, /no other writer moves undeclared/u);
});
const counted = (0, monthly_books_designs_js_1.booksAuthored)([
    (0, monthly_books_designs_js_1.supplierTypes)(),
    ...(0, bill_control_designs_js_1.agreements)(),
    ...(0, bill_control_designs_js_1.units)(),
    (0, bill_control_designs_js_1.plainApproval)(),
    ...(0, bill_control_designs_js_1.roles)(),
]);
const unitsOf = (design, check) => {
    const model = (0, index_js_1.normalizeApplicationPackage)(design);
    const compiled = (0, index_js_1.compiledApprovalLines)(model, bill_control_designs_js_1.BILL, { relationId: PARENT, checks: [check] }, 'x');
    strict_1.default.ok('checks' in compiled, JSON.stringify(compiled));
    return {
        units: compiled.checks[0].units,
        said: (0, index_js_1.unitWords)(model, check),
    };
};
(0, node_test_1.default)('a unit is found in the design or named by the author; one side alone asks; none is said', () => {
    const [price, came] = (0, bill_control_designs_js_1.checks)();
    strict_1.default.equal(unitsOf(counted, price).units, undefined);
    strict_1.default.match(unitsOf(counted, price).said, /units are not compared/u);
    const both = unitsOf(counted, { ...price, ...bill_control_designs_js_1.COUNTED_IN });
    strict_1.default.deepEqual(both.units, {
        own: { fieldId: bill_control_designs_js_1.COUNTED_IN.unitFieldId },
        theirs: { fieldId: bill_control_designs_js_1.COUNTED_IN.againstUnitFieldId },
    });
    strict_1.default.match(both.said, /in another unit, or without one, needs it too/u);
    const one = unitsOf(counted, {
        ...price,
        unitFieldId: bill_control_designs_js_1.COUNTED_IN.unitFieldId,
    });
    strict_1.default.deepEqual(Object.keys(one.units), ['own']);
    strict_1.default.match(one.said, /only one of the two figures names a unit/u);
    // The design says it where another block pairs a figure with its unit.
    const paired = {
        ...counted,
        orderedCosts: [
            {
                quantity: {
                    fieldId: came.fieldId,
                    unitFieldId: bill_control_designs_js_1.COUNTED_IN.unitFieldId,
                    billed: [
                        {
                            fieldId: came.againstFieldId,
                            unitFieldId: bill_control_designs_js_1.COUNTED_IN.againstUnitFieldId,
                        },
                    ],
                },
            },
        ],
    };
    const words = (0, index_js_1.lineLimitOffers)(paired, bill_control_designs_js_1.BILL)[0];
    strict_1.default.deepEqual(words.figures.filter(({ unit }) => unit).map(({ fieldId }) => fieldId), [came.fieldId]);
    strict_1.default.deepEqual(words.against.filter(({ unit }) => unit).map(({ fieldId }) => fieldId), [came.againstFieldId]);
    // A unit of another record, or a number, is none.
    for (const bad of [
        { unitFieldId: bill_control_designs_js_1.COUNTED_IN.againstUnitFieldId },
        { unitFieldId: line('quantity') },
        { againstUnitFieldId: bill_control_designs_js_1.COUNTED_IN.unitFieldId },
    ])
        strict_1.default.match(JSON.stringify((0, index_js_1.compiledApprovalLines)((0, index_js_1.normalizeApplicationPackage)(counted), bill_control_designs_js_1.BILL, { relationId: PARENT, checks: [{ ...price, ...bad }] }, 'x')), /A unit is a text/u);
});
(0, node_test_1.default)('the form keeps the units it was given', () => {
    const choice = (0, staff_approval_screen_js_1.previewApproval)({
        ...posted,
        [names(0).unit]: bill_control_designs_js_1.COUNTED_IN.unitFieldId,
        [names(0).unitThere]: `${bill_control_designs_js_1.NAMES_AGREED}|${bill_control_designs_js_1.COUNTED_IN.againstUnitFieldId}`,
    });
    strict_1.default.ok(choice);
    const composed = (0, move_approval_draft_js_1.composeMoveApproval)((0, index_js_1.normalizeApplicationPackage)(counted), counted, choice);
    strict_1.default.ok(composed.status === 'proposed', JSON.stringify(composed));
    const [first] = (0, move_approval_draft_js_1.savedMoveApproval)(composed.change).byLines.checks;
    strict_1.default.equal(first.unitFieldId, bill_control_designs_js_1.COUNTED_IN.unitFieldId);
    strict_1.default.equal(first.againstUnitFieldId, bill_control_designs_js_1.COUNTED_IN.againstUnitFieldId);
    strict_1.default.match(composed.sentences.join(' '), /typed apart from its price/u);
});
const names = (at) => staff_approval_screen_js_1.STAFF_APPROVAL_LINES[at];
const posted = {
    previewApprovalMove: `${bill_control_designs_js_1.BILL}|Issue`,
    previewApprovalNeed: 'yes',
    previewApprovalRole: '',
    previewApprovalThrough: 'checker',
    [names(0).figure]: `${bill_control_designs_js_1.BILL}|${PARENT}|${line('unit_price')}`,
    [names(0).against]: `${bill_control_designs_js_1.NAMES_AGREED}|${agreed('agreed_price')}`,
    [names(0).percent]: '5',
    [names(0).amount]: '0.50',
    [names(1).figure]: `${bill_control_designs_js_1.BILL}|${PARENT}|${line('quantity')}`,
    [names(1).against]: `${bill_control_designs_js_1.NAMES_AGREED}|${agreed('came')}`,
    [names(1).percent]: '0',
};
(0, node_test_1.default)('the form posts what is compared, says it in words, and fills itself in again', () => {
    const choice = (0, staff_approval_screen_js_1.previewApproval)(posted);
    strict_1.default.ok(choice);
    const composed = (0, move_approval_draft_js_1.composeMoveApproval)(definition, authored, choice);
    strict_1.default.ok(composed.status === 'proposed', JSON.stringify(composed));
    const change = composed.change;
    // Amounts line by line, quantities together: nobody has to know.
    strict_1.default.deepEqual(change.lines.checks.map((one) => one.together ?? false), [false, true]);
    strict_1.default.deepEqual(change.lines.approver, { kind: 'role', roleKey: 'checker' });
    const said = composed.sentences.join(' ');
    strict_1.default.match(said, /Unit price/u);
    strict_1.default.match(said, /5 % or 0\.5/u);
    strict_1.default.match(said, /Checker/u);
    strict_1.default.ok((0, move_approval_draft_js_1.savedMoveApproval)(composed.change)?.byLines);
    // What Save and Send post back is what was read, also where the counting was
    // left as usual: another choice would be another change.
    const page = (0, component_registry_js_1.renderApprovalSlot)('properties', 'base', {
        types: (0, move_approval_draft_js_1.moveApprovalTargets)(definition),
        roles: [{ roleKey: 'checker', label: 'Checker' }],
        blind: [],
        request: choice,
        sentences: composed.sentences,
        offer: 'f'.repeat(64),
    });
    const save = [...page.matchAll(/<form method="post">([\s\S]*?)<\/form>/gu)]
        .map(([, body]) => body)
        .find((body) => body.includes('Save draft'));
    strict_1.default.deepEqual((0, staff_approval_screen_js_1.previewApproval)(Object.fromEntries([
        ...save.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/gu),
    ].map(([, name, value]) => [name, value.replaceAll('&amp;', '&')]))), choice, 'BILL-CONTROL-1 form: what is saved is not what was previewed');
    // Closed until it is opened by its own name, and the owner's to write.
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(composed.change, new Set(['approvalAmount'])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(composed.change, new Set(['approvalLines'])), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.mayLoosenApproval)(composed.change, definition), true);
    const refusal = (over) => {
        const other = (0, staff_approval_screen_js_1.previewApproval)({ ...posted, ...over });
        if (!other)
            return 'unread';
        const outcome = (0, move_approval_draft_js_1.composeMoveApproval)(definition, authored, other);
        return outcome.status;
    };
    strict_1.default.notEqual(refusal({ previewApprovalThrough: '' }), 'proposed');
    strict_1.default.notEqual(refusal({ [names(0).percent]: '-5' }), 'proposed');
    strict_1.default.notEqual(refusal({ [names(0).percent]: '', [names(0).amount]: '' }), 'proposed');
    strict_1.default.notEqual(refusal({ [names(0).against]: `${bill_control_designs_js_1.NAMES_AGREED}|${bill_control_designs_js_1.LOOM}` }), 'proposed');
    strict_1.default.notEqual(refusal({ [names(0).figure]: `${bill_control_designs_js_1.BILL_LINES}|x|y` }), 'proposed');
});
(0, node_test_1.default)('the yes to the lines comes first, the amounts after it, and the same person is asked once', () => {
    const lines = { lines: true, approver: { kind: 'owner' } };
    const head = {
        above: '1000.00',
        approver: { kind: 'role', roleKey: 'head' },
    };
    const top = { above: '5000.00', approver: { kind: 'owner' } };
    strict_1.default.equal((0, approval_amount_js_1.approvalStepsProblem)([lines, head, top]), null);
    strict_1.default.notEqual((0, approval_amount_js_1.approvalStepsProblem)([head, lines]), null);
    const asked = (amount, over) => (0, approval_amount_js_1.approvalStepsAsked)({
        amount: { currencyCode: 'CAD' },
        lines: {},
        steps: [lines, head, top],
    }, { amount, currency: 'CAD', over: Array.from({ length: over }) });
    strict_1.default.deepEqual(asked('10', 0), []);
    strict_1.default.deepEqual(asked('10', 1), [1]);
    strict_1.default.deepEqual(asked('1000.01', 0), [2]);
    strict_1.default.deepEqual(asked('1000.01', 1), [1, 2]);
    // The owner is asked for the amount already.
    strict_1.default.deepEqual(asked('6000', 1), [2, 3]);
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GREEN-TAG-1 (review B1): what was approved, posted, or signed or decided by
 * a customer is never edited afterwards, whichever the owner designed first:
 * the further stages of a record, or what settles it. Refused while the change
 * is composed, and by the compiler for a release composed in any other way.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const opened_stages_js_1 = require("../../packages/canonical-model/src/opened-stages.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
const signed_design_js_1 = require("../helpers/signed-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const app = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const apply = (over, ...changes) => (0, index_js_1.applyCustomizationPatches)(over, changes.map((change) => index_js_1.CustomizationPatchSchema.parse(change)));
function applied(over, ...changes) {
    const result = apply(over, ...changes);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
}
const said = (over, change) => {
    const result = apply(over, change);
    return result.status === 'applied'
        ? 'accepted'
        : 'message' in result
            ? result.message
            : JSON.stringify(result);
};
const at = (local) => `northstar.app:${local}`;
const open = (entity, stage) => ({
    kind: 'extendLifecycle',
    entity,
    states: [],
    transitions: [],
    editableIn: [stage],
});
const quotes = at('entity.custom_quotes');
const design = (0, signed_design_js_1.signedDesign)('custom_quotes', 'Quotes', true);
const of = (kind) => design.patches.find((p) => p.kind === kind);
/** Quotes with lines and a document: Quote > Offered > Accepted > Closed. */
const quote = applied(app, ...design.patches.filter((p) => !['addDocumentField', 'guardMove'].includes(p.kind)));
const approval = { kind: 'requireApproval', entity: quotes, action: 'Offer' };
const link = (over, more) => (0, customer_link_js_1.draftCustomerLink)((0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(over)).customerLinkTargets ?? [], {
    kind: 'declareCustomerLink',
    revisionId: design.revisionId,
    label: 'Send to the customer',
    contactRelationId: design.customer,
    maximumLifetimeHours: 2,
    ...more,
});
const slotted = applied(quote, of('addDocumentField'));
const move = (local) => at(`operation.custom_quotes_action_${local}`);
const ends = (type, stage, settled) => `What was approved, posted, signed or decided is never edited afterwards, so ${type} cannot have both editing while it is “${stage}” and ${settled}: take one of the two away.`;
/** Round 2: a line is edited wherever its record is, so what is approved of
 * a line settles it as much. Quotes whose lines have stages of their own. */
const quoteLines = at('entity.custom_quotes_lines');
const lineApproval = {
    kind: 'requireApproval',
    entity: quoteLines,
    action: 'Agree',
};
const staged = applied(quote, {
    kind: 'declareLifecycle',
    entity: quoteLines,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Agreed' }],
    transitions: [{ label: 'Agree', from: 'Open', to: 'Agreed' }],
});
const cases = [
    {
        name: 'a move that needs an approval',
        over: quote,
        type: quotes,
        label: 'Quotes',
        stage: 'Offered',
        settles: approval,
        settled: 'the approval of “Offer”',
    },
    {
        name: 'edits that need an approval',
        over: quote,
        type: quotes,
        label: 'Quotes',
        stage: 'Offered',
        settles: {
            kind: 'requireApproval',
            entity: quotes,
            changes: true,
            whileIn: ['Accepted'],
        },
        settled: 'the approval of its edits',
    },
    {
        name: 'a posting rule',
        over: (0, posting_rule_fixture_js_1.postingRuleCustomized)().authored,
        type: posting_rule_fixture_js_1.transferMember.entity,
        label: 'Cost transfer',
        stage: 'Approved',
        settles: posting_rule_fixture_js_1.transferMember,
        settled: 'its posting to the books or to stock',
    },
    {
        name: 'an open item',
        over: applied(app, ...open_item_fixture_js_1.patches),
        type: open_item_fixture_js_1.NOTE,
        label: 'Fee note',
        stage: 'Open',
        settles: (0, open_item_fixture_js_1.declareItem)('fee_note', 'debit', {
            lines: { relation: open_item_fixture_js_1.NOTE_LINES_PARENT, amountField: (0, open_item_fixture_js_1.line)('amount') },
        }),
        settled: 'its open amount',
    },
    {
        name: 'a customer’s signature',
        over: quote,
        type: quotes,
        label: 'Quotes',
        stage: 'Offered',
        settles: of('addDocumentField'),
        settled: 'the customer signature “Customer signature”',
    },
    {
        name: 'a customer’s decision',
        over: quote,
        type: quotes,
        label: 'Quotes',
        stage: 'Accepted',
        settles: link(quote, {
            approveOperationId: move('offer'),
            declineOperationId: move('accept_at_once'),
        }),
        settled: 'the customer link “Send to the customer”',
    },
    {
        name: 'a move of a line that needs an approval',
        over: staged,
        type: quotes,
        label: 'Quotes',
        stage: 'Offered',
        settles: lineApproval,
        settled: 'the approval of “Agree” on its Lines',
    },
    {
        name: 'edits of a line that need an approval',
        over: staged,
        type: quotes,
        label: 'Quotes',
        stage: 'Offered',
        settles: {
            kind: 'requireApproval',
            entity: quoteLines,
            changes: true,
            whileIn: ['Agreed'],
        },
        settled: 'the approval of edits of its Lines',
    },
];
for (const c of cases)
    (0, node_test_1.default)(`${c.name} and further stages for editing refuse each other in both orders`, () => {
        const sentence = ends(c.label, c.stage, c.settled);
        const opened = applied(c.over, open(c.type, c.stage));
        strict_1.default.equal((0, opened_stages_js_1.openedStagesProblem)(opened), null);
        strict_1.default.equal(said(opened, c.settles), sentence, 'the stage came first');
        const settled = applied(c.over, c.settles);
        strict_1.default.ok(said(settled, open(c.type, c.stage)).includes(sentence), `the stage came last: ${said(settled, open(c.type, c.stage))}`);
        // Both in one change are judged whole.
        strict_1.default.equal(said(c.over, {
            kind: 'changeSet',
            patches: [open(c.type, c.stage), c.settles],
        }), sentence);
    });
(0, node_test_1.default)('a stage the owner locked is not opened for editing, whichever is said first, and the compiler says why', () => {
    const type = at('entity.custom_contracts');
    const lines = {
        kind: 'addLineTable',
        entity: type,
        label: 'Lines',
        fields: [{ label: 'Work', type: 'text', required: true }],
    };
    const record = {
        kind: 'addRecordType',
        label: 'Contracts',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    };
    const stages = (locked) => ({
        kind: 'declareLifecycle',
        entity: type,
        initial: 'Draft',
        states: [
            { label: 'Draft' },
            { label: 'Agreed', ...(locked && { locked }) },
            { label: 'Closed', role: 'success' },
        ],
        transitions: [
            { label: 'Agree', from: 'Draft', to: 'Agreed' },
            { label: 'Revise', from: 'Agreed', to: 'Draft' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
        ],
    });
    const sentence = 'Contracts is set to be never edited while it is “Agreed”, so it cannot also be opened for editing there: take one of the two away.';
    const locked = applied(app, record, lines, stages(true));
    strict_1.default.equal((0, opened_stages_js_1.openedStagesProblem)(locked), null);
    strict_1.default.ok(said(locked, open(type, 'Agreed')).includes(sentence));
    strict_1.default.ok(!(0, index_js_1.editStageTargets)((0, three_in_one_setup_js_1.normalized)(locked)).some((t) => t.stages.includes('Agreed')), 'the form offers a stage it then refuses');
    // Opened first, then locked in the definition: no form locks a stage later.
    const opened = structuredClone(applied(app, record, lines, stages(false), open(type, 'Agreed')));
    strict_1.default.equal((0, opened_stages_js_1.openedStagesProblem)(opened), null);
    const machine = opened.stateMachines.find((m) => m.entity.targetId === type);
    machine.states.find((s) => s.label === 'Agreed').editing =
        'locked';
    strict_1.default.equal(said(opened, {
        kind: 'addField',
        entity: type,
        field: { label: 'Remark', type: 'text' },
    }), sentence);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(opened, (0, index_js_1.customPermissionBindings)(opened));
    strict_1.default.equal(compiled.diagnostics?.[0]?.rule, sentence, 'the compiler names another cause');
});
(0, node_test_1.default)('only the change being saved is asked: a recorded one is applied as it was accepted', () => {
    const both = [open(quotes, 'Offered'), approval].map((change) => index_js_1.CustomizationPatchSchema.parse(change));
    const asked = (recorded) => (0, index_js_1.applyCustomizationPatches)(quote, both, undefined, true, undefined, undefined, undefined, recorded).status;
    strict_1.default.deepEqual([asked(false), asked(true)], ['refused', 'applied'], 'a recorded change locks its company out of Customize');
});
(0, node_test_1.default)('taking the one away lets the other in; a document the customer only reads settles nothing', () => {
    const off = applied(quote, approval, { ...approval, required: false });
    strict_1.default.equal(said(off, open(quotes, 'Offered')), 'accepted');
    const opened = applied(quote, open(quotes, 'Offered'));
    strict_1.default.equal(said(opened, link(opened, {})), 'accepted');
});
(0, node_test_1.default)('the assistant’s draft of an approval on a line is judged the same, alone and in a change set', async () => {
    const opened = applied(staged, open(quotes, 'Offered'));
    const answers = [
        {
            name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['requireApproval'] },
        },
        { name: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input: lineApproval },
    ];
    const drafted = await (0, index_js_1.draftPatchFromRequest)({
        modelId: 'opened-stages-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Agreeing a line needs an approval', (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(opened)));
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
    const sentence = ends('Quotes', 'Offered', 'the approval of “Agree” on its Lines');
    strict_1.default.equal(said(opened, drafted.patch), sentence);
    strict_1.default.equal(said(staged, {
        kind: 'changeSet',
        patches: [drafted.patch, open(quotes, 'Offered')],
    }).includes(sentence), true);
});
(0, node_test_1.default)('the compiler refuses a release with both, however it was composed', () => {
    const [update, first, later] = [
        at('operation.custom_quotes_update'),
        at('state.custom_quotes_quote'),
        at('state.custom_quotes_offered'),
    ];
    const compiled = (authored) => (0, open_item_fixture_js_1.compileOpenItems)(authored, (0, index_js_1.customPermissionBindings)(authored));
    const rules = (authored) => (compiled(authored).diagnostics ?? []).map(({ rule }) => rule);
    /** The update's own guard, widened in the definition itself. */
    const widened = (over) => {
        const authored = structuredClone(over);
        const edit = authored.operations.find((o) => o.operationId === update);
        const term = edit.precondition;
        strict_1.default.equal(term.value.value, first);
        edit.precondition = {
            kind: 'anyPredicate',
            schemaVersion: 'v6',
            terms: [term, { ...term, value: { ...term.value, value: later } }],
        };
        return authored;
    };
    const approved = applied(quote, approval);
    const sentence = (settled) => ends('Quotes', 'Offered', settled);
    strict_1.default.ok(rules(widened(approved)).includes(sentence('the approval of “Offer”')), 'a release in which an approved quote can be edited was accepted');
    strict_1.default.ok(rules(widened(slotted)).includes(sentence('the customer signature “Customer signature”')));
    // The approval of a line, and of a line under a line: no form makes the
    // second, so the definition says it.
    const agreed = applied(staged, lineApproval);
    const onLines = 'the approval of “Agree” on its Lines';
    strict_1.default.ok(rules(widened(agreed)).includes(sentence(onLines)), 'a release in which an approved line can be edited was accepted');
    const nested = widened(agreed);
    const parent = nested.relations.find((r) => r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === quoteLines);
    const between = at('entity.custom_quotes_groups');
    nested.relations.push({
        ...structuredClone(parent),
        relationId: at('relation.custom_quotes_groups_parent'),
        sourceEntity: { ...parent.sourceEntity, targetId: between },
    });
    parent.targetEntity = { ...parent.targetEntity, targetId: between };
    strict_1.default.equal((0, opened_stages_js_1.openedStagesProblem)(nested)?.rule, sentence(onLines));
    // Neither alone is refused by this rule.
    for (const fine of [approved, agreed, widened(quote), widened(staged)])
        strict_1.default.deepEqual(rules(fine), []);
});

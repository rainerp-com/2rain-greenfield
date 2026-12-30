"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APPROVE-BY-AMOUNT-1: who must approve from which amount, without a database:
 * the exact limit, what counts as the amount, the shape of the change, and what
 * the reviewer of the design reads.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const approval_amount_js_1 = require("../../packages/canonical-model/src/approval-amount.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const record_approvals_js_1 = require("../../packages/runtime/src/record-approvals.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const staff_approval_screen_js_1 = require("../../apps/web/src/staff-approval-screen.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const NS = 'northstar.app';
const CLAIM = `${NS}:entity.custom_claim`;
const ORDER = `${NS}:entity.purchase_order`;
const field = (local) => `${NS}:field.${local}`;
const released = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const money = (currency) => ({ type: 'money', currency });
const CAD = { kind: 'fixed', code: 'CAD' };
const total = (label, local, relation) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: CLAIM,
    value: {
        kind: 'total',
        label,
        relationId: `${NS}:relation.${relation}`,
        operator: 'sum',
        aggregandFieldId: field(local),
    },
});
const designOf = (approves) => [
    {
        kind: 'addRecordType',
        label: 'Claim',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Fee', ...money(CAD) },
            { label: 'Own', ...money({ kind: 'stored', fieldLabel: 'Currency' }) },
            { label: 'Hours', type: 'decimal', scale: 2 },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: CLAIM,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Agreed' }],
        transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
    },
    {
        kind: 'addLineTable',
        entity: CLAIM,
        label: 'Lines',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Amount', ...money(CAD) },
        ],
    },
    total('Total', 'custom_claim_lines_amount', 'custom_claim_lines_parent'),
    {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Cost', ...money(CAD) },
        ],
    },
    {
        kind: 'addLink',
        entity: `${NS}:entity.custom_visit`,
        label: 'Claim',
        target: CLAIM,
    },
    total('Visits', 'custom_visit_cost', 'custom_visit_claim'),
    {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'lead',
            label: 'Lead',
            applicationPermissions: [
                `${NS}:permission.custom_claim_read`,
                ...approves,
            ],
        },
    },
];
const lead = { kind: 'role', roleKey: 'lead' };
const owner = { kind: 'owner' };
const steps = [
    { above: '1000.00', approver: lead },
    { above: '10000.00', approver: owner },
];
const byAmount = (over = {}) => ({
    kind: 'requireApproval',
    entity: CLAIM,
    action: 'Agree',
    amount: { fieldId: field('custom_claim_total') },
    steps,
    ...over,
});
const DESIGN = designOf([]);
function authoredOf(patches) {
    const applied = (0, index_js_2.applyCustomizationPatches)(released, patches.map((patch) => {
        const parsed = (0, index_js_2.parseCustomizationPatch)(patch);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    }));
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
const design = (...patches) => normalized(authoredOf([...DESIGN, ...patches]));
const bound = (definition) => (0, move_approval_js_1.compiledApprovalBindings)(definition);
(0, node_test_1.default)('exactly the limit is not above it, whatever the spelling', () => {
    const approval = {
        amount: {
            kind: 'field',
            fieldId: field('x'),
            queryId: `${NS}:query.x`,
            currencyCode: 'CAD',
        },
        steps: [
            { above: '1000.00', approver: { kind: 'role', roleKey: 'lead' } },
            { above: '10000.00', approver: { kind: 'owner' } },
        ],
    };
    const needed = (amount, currency = 'CAD') => (0, approval_amount_js_1.approvalStepsNeeded)(approval, { amount, currency });
    for (const [amount, steps] of [
        ['0', 0],
        ['999.999999', 0],
        ['1000', 0],
        ['1000.00', 0],
        ['1000.000000000', 0],
        ['1000.000000001', 1],
        ['1000.01', 1],
        ['10000.00', 1],
        ['10000.01', 2],
        ['99999999999999999999.99', 2],
        ['-1000.00', 0],
        ['-5000', 1],
    ])
        strict_1.default.equal(needed(amount), steps, `APPROVE-BY-AMOUNT-1 exact: ${amount} asks for another number of approvals`);
    for (const amount of [null, '', '1e9', 'NaN', '1,000.00'])
        strict_1.default.equal(needed(amount), null, 'APPROVE-BY-AMOUNT-1 unknown: an amount nobody can work out counts as a small one');
    const named = {
        ...approval,
        amount: { ...approval.amount, currencyFieldId: field('currency') },
    };
    strict_1.default.equal((0, approval_amount_js_1.approvalStepsNeeded)(named, { amount: '5', currency: 'CAD' }), 0);
    for (const currency of ['USD', null])
        strict_1.default.equal((0, approval_amount_js_1.approvalStepsNeeded)(named, { amount: '5', currency }), 2, 'APPROVE-BY-AMOUNT-1 currency: an amount was compared with limits in another currency');
    strict_1.default.equal((0, approval_amount_js_1.approvalStepsNeeded)({}, undefined), 1);
});
(0, node_test_1.default)('an own record type and the purchase order compile, each with its own amount', () => {
    const definition = design(byAmount(), {
        kind: 'requireApproval',
        entity: ORDER,
        action: 'Release order',
        amount: { currencyCode: 'CAD' },
        steps: [{ above: '1000.00', approver: owner }],
    });
    const { moves, problem } = bound(definition);
    strict_1.default.equal(problem, null);
    strict_1.default.deepEqual(moves.get(`${NS}:operation.custom_claim_action_agree`)?.amount, {
        kind: 'total',
        fieldId: field('custom_claim_total'),
        queryId: `${NS}:query.custom_claim_get`,
        totalIds: [field('custom_claim_total')],
        currencyCode: 'CAD',
    });
    strict_1.default.deepEqual(moves.get(`${NS}:operation.purchase_order_release`)?.amount, {
        kind: 'orderTotal',
        fieldId: `${NS}:metric.order_total`,
        queryId: `${NS}:query.commercial_purchase_order_get`,
        currencyCode: 'CAD',
        currencyFieldId: field('purchase_order_currency'),
    });
    // The role cannot approve yet: the engine's own sentence, for a step too.
    strict_1.default.match((0, move_approvals_js_1.moveApprovalProblem)(definition)
        ?.rule ?? '', /“Lead” is named as the approver of “Claim” but may not “Approve Agree”/u);
});
(0, node_test_1.default)('the amounts a person may choose are the record’s own', () => {
    const definition = design();
    const labels = (0, approval_amount_js_1.approvalAmountChoices)(definition, CLAIM).map(({ fieldId, currencyCode, asksCurrency }) => [
        fieldId?.split('custom_claim_').at(-1),
        currencyCode ?? (asksCurrency ? 'asks' : 'none'),
    ]);
    strict_1.default.deepEqual(labels.sort(), [
        ['fee', 'CAD'],
        ['hours', 'none'],
        ['own', 'asks'],
        ['total', 'CAD'],
    ]);
    strict_1.default.deepEqual((0, approval_amount_js_1.approvalAmountChoices)(definition, ORDER)[0], {
        asksCurrency: true,
    });
    const refused = (0, approval_amount_js_1.compiledApprovalAmount)(definition, CLAIM, {
        fieldId: field('custom_claim_visits'),
    });
    strict_1.default.match('rule' in refused ? refused.rule : '', /other records/u);
});
(0, node_test_1.default)('what cannot stand together is refused', () => {
    const parse = (over) => (0, index_js_2.parseCustomizationPatch)(byAmount(over)).status;
    for (const over of [
        { steps: undefined },
        { amount: undefined },
        { steps: [] },
        { approver: lead },
        { requesterMayDecide: true },
        { required: false },
        { steps: [{ above: '1000', approver: lead }] },
        { steps: [{ above: '-1.00', approver: lead }] },
        { steps: [...steps, ...steps] },
    ])
        strict_1.default.notEqual(parse(over), 'parsed', JSON.stringify(over));
    const rule = (over) => bound(design(byAmount(over))).problem?.rule ?? '';
    strict_1.default.match(rule({ steps: [...steps].reverse() }), /higher amount/u);
    strict_1.default.match(rule({ steps: [steps[0], { above: '2000.00', approver: lead }] }), /somebody else/u);
    strict_1.default.match(rule({ amount: { fieldId: field('custom_claim_visits') } }), /other records/u);
    strict_1.default.match(rule({ amount: { fieldId: field('custom_claim_own') } }), /which currency/u);
    strict_1.default.match(rule({
        amount: { fieldId: field('custom_claim_fee'), currencyCode: 'USD' },
    }), /in CAD/u);
    strict_1.default.match(rule({ amount: { fieldId: field('custom_claim_name') } }), /an amount or a total/u);
});
const unescaped = (value) => value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
(0, node_test_1.default)('the form posts the limits it shows, and the change stores them', () => {
    // The approval is on and the role may approve; now the amounts are set.
    const on = { kind: 'requireApproval', entity: CLAIM, action: 'Agree' };
    const authored = authoredOf([
        ...designOf([]).slice(0, -1),
        on,
        ...designOf([`${NS}:permission.custom_claim_approve_agree`]).slice(-1),
    ]);
    const definition = normalized(authored);
    const screen = {
        types: (0, index_js_2.moveApprovalTargets)(definition),
        roles: [{ roleKey: 'lead', label: 'Lead' }],
    };
    const html = unescaped((0, component_registry_js_1.approvalForm)('base', screen));
    strict_1.default.match(html, />Claim: Total \(CAD\)</u);
    strict_1.default.match(html, />Purchase order: Total with taxes and charges/u);
    const posted = {
        previewBase: 'base',
        previewLabel: 'Approval of a move',
        previewApprovalMove: `${CLAIM}|Agree`,
        previewApprovalNeed: 'yes',
        previewApprovalRole: '',
        previewApprovalAmount: `${CLAIM}|${field('custom_claim_total')}`,
        previewApprovalCurrency: '',
        previewApprovalAbove1: '1,000',
        previewApprovalBy1: 'lead',
        previewApprovalAbove2: '10,000.00',
        previewApprovalBy2: '@owner',
        previewApprovalAbove3: '',
        previewApprovalBy3: '',
    };
    const request = (0, staff_approval_screen_js_1.previewApproval)(posted);
    strict_1.default.ok(request);
    const composed = (0, index_js_2.composeMoveApproval)(definition, authored, request);
    strict_1.default.ok(composed.status === 'proposed', JSON.stringify(composed));
    strict_1.default.deepEqual(composed.change, byAmount());
    strict_1.default.ok((0, staff_approval_screen_js_1.sameApproval)(composed.stored, request));
    strict_1.default.ok((0, index_js_2.matchesMoveApproval)(definition, authored, composed.change));
    const told = composed.sentences.join(' ');
    strict_1.default.match(told, /decided by amount \("Total"\): up to 1,000\.00 CAD nobody approves; above 1,000\.00 CAD the staff role "Lead"; above 10,000\.00 CAD the owner, after the one before/u, 'APPROVE-BY-AMOUNT-1 told: the reviewer does not read the limits that are stored');
    strict_1.default.match(told, /A change of the record after a yes asks again/u);
    // One person, one step: the form and the reviewer read the same words.
    for (const text of [told, html])
        strict_1.default.ok(text.includes('One person gives one step. The owner may give a second one only when no other active person could give that step, or the one the owner already gave, at that moment; the history then says that one person gave both.'));
    const page = (0, component_registry_js_1.renderApprovalSlot)('properties', 'base', {
        ...screen,
        request,
        sentences: composed.sentences,
        offer: 'f'.repeat(64),
    });
    const save = [...page.matchAll(/<form method="post">([\s\S]*?)<\/form>/gu)]
        .map(([, body]) => body)
        .find((body) => body.includes('Save draft'));
    const again = (0, staff_approval_screen_js_1.previewApproval)(Object.fromEntries([...save.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/gu)].map(([, name, value]) => [name, unescaped(value)])));
    strict_1.default.deepEqual(again, request);
    const refusal = (over) => {
        const choice = (0, staff_approval_screen_js_1.previewApproval)({ ...posted, ...over });
        strict_1.default.ok(choice);
        const outcome = (0, index_js_2.composeMoveApproval)(definition, authored, choice);
        return outcome.status === 'refused' ? outcome.message : outcome.status;
    };
    strict_1.default.match(refusal({ previewApprovalAbove1: '1.000,00' }), /1,000\.00/u);
    strict_1.default.match(refusal({ previewApprovalBy1: '' }), /Choose who approves/u);
    strict_1.default.match(refusal({ previewApprovalAbove2: '900' }), /higher amount/u);
    strict_1.default.match(refusal({ previewApprovalAmount: `${ORDER}|` }), /record this move belongs to/u);
    strict_1.default.match(refusal({ previewApprovalAsker: 'yes' }), /does not decide/u);
    strict_1.default.match(refusal({ previewApprovalRole: 'lead' }), /in the steps by amount only/u);
    // Closed until it is opened by its own name, and the owner's to write.
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(composed.change, new Set()), true, 'APPROVE-BY-AMOUNT-1 closed: limits can be sent for review with nothing opened');
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(composed.change, new Set(['approvalAmount'])), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(on, new Set()), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.mayLoosenApproval)(composed.change, definition), true, 'APPROVE-BY-AMOUNT-1 seat: limits went on without the owner’s seat');
});
(0, node_test_1.default)('a Task says in words why no approval was asked for', () => {
    for (const code of ['NOT_NEEDED', 'AMOUNT_UNKNOWN'])
        strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(Object.assign(new Error('One fixed sentence.'), {
            name: 'ModuleRuntimeInterpreterError',
            code: 'MODULE_MOVE_APPROVAL_' + code,
        })), 'One fixed sentence.');
});
(0, node_test_1.default)('one spelling of a limit, and of an amount on the page', () => {
    for (const [typed, limit] of [
        ['1000', '1000.00'],
        ['1,000.5', '1000.50'],
        [' 010 ', '10.00'],
        ['1,00', '1,00'],
        ['1.000,00', '1.000,00'],
        ['', ''],
    ])
        strict_1.default.equal((0, staff_approval_screen_js_1.typedLimit)(typed), limit);
    strict_1.default.equal((0, surface_composition_js_1.groupedAmount)('12000.010000000'), '12,000.01');
    strict_1.default.equal((0, surface_composition_js_1.groupedAmount)('-999'), '-999.00');
    strict_1.default.equal((0, surface_composition_js_1.groupedAmount)('1234567.125'), '1,234,567.125');
});
(0, node_test_1.default)('a person who may not see the amount reads why, and is offered no Approve', () => {
    const request = {
        approvalId: 'a',
        kind: 'move',
        recordId: 'r',
        recordType: CLAIM,
        companyId: null,
        operationId: 'o',
        requestedBy: 'p',
        input: null,
        status: 'PENDING',
        decidedBy: null,
        decisionReason: null,
        viewerMayDecide: true,
        amountStep: { step: 1, of: 2, amount: '12000', currency: 'CAD' },
    };
    strict_1.default.match((0, surface_composition_js_1.recordApprovalFacts)(request, new Map()), /12,000\.00 CAD/u);
    strict_1.default.match((0, surface_composition_js_1.recordApprovalFacts)(request, new Map()), /1 of 2/u);
    strict_1.default.match((0, surface_composition_js_1.recordApprovalForm)([], request), /value="APPROVED"/u);
    for (const hidden of [
        {
            ...request,
            amountHidden: true,
            amountStep: { ...request.amountStep, amount: null },
        },
        { ...request, viewerDecidedBefore: true },
    ]) {
        const form = (0, surface_composition_js_1.recordApprovalForm)([], hidden);
        strict_1.default.doesNotMatch(form, /value="APPROVED"/u);
        strict_1.default.match(form, /value="DECLINED"/u);
        strict_1.default.match(form, /data-approval-amount-refused/u);
    }
});
(0, node_test_1.default)('an amount that is missing, or that could not be read, is not called a right', () => {
    const request = {
        approvalId: 'a',
        kind: 'move',
        recordId: 'r',
        recordType: ORDER,
        companyId: null,
        operationId: 'o',
        requestedBy: 'p',
        input: null,
        status: 'PENDING',
        decidedBy: null,
        decisionReason: null,
        viewerMayDecide: true,
        amountHidden: true,
        amountStep: { step: 1, of: 2, amount: null, currency: 'CAD' },
    };
    for (const [amountUnread, fact, why] of [
        ['missing', /The amount is missing\./u, /missing or cannot be worked out/u],
        [
            'unavailable',
            /it could not be read just now/u,
            /could not be read just now, so this request cannot be approved/u,
        ],
    ]) {
        const facts = (0, surface_composition_js_1.recordApprovalFacts)({ ...request, amountUnread }, new Map());
        strict_1.default.match(facts, fact);
        strict_1.default.doesNotMatch(facts, /you may not see/u);
        const form = (0, surface_composition_js_1.recordApprovalForm)([], { ...request, amountUnread });
        strict_1.default.match(form, why);
        strict_1.default.match(form, /You can decline it\./u);
        strict_1.default.doesNotMatch(form, /value="APPROVED"|You may not see/u);
        strict_1.default.match(form, /value="DECLINED"/u);
    }
});
(0, node_test_1.default)('whoever gave another step reads who gives which, and the history says one person gave both', () => {
    const request = {
        approvalId: 'a',
        kind: 'move',
        recordId: 'r',
        recordType: CLAIM,
        companyId: null,
        operationId: 'o',
        requestedBy: 'p',
        input: null,
        status: 'PENDING',
        decidedBy: null,
        decisionReason: null,
        viewerDecidedBefore: true,
        amountStep: { step: 2, of: 2, amount: '12000', currency: 'CAD' },
    };
    const form = (viewerInstead) => (0, surface_composition_js_1.recordApprovalForm)([], { ...request, viewerInstead });
    strict_1.default.match(form({ step: 1, names: ['Ann'] }), /you already approved step 1 of this\. Ann can give step 1 in your place, under Record approvals; then you can approve this one\. If they cannot, .* the owner gives them the right or takes the role away from them\./u);
    strict_1.default.match(form({ step: 2, names: ['Dee', 'Dan'] }), /Dee or Dan can approve this one\./u);
    strict_1.default.match(form({ step: 2, names: [] }), /Nobody else can approve/u);
    strict_1.default.doesNotMatch(form({ step: 1, names: ['Ann'] }), /value="APPROVED"/u);
    const given = {
        ...request,
        status: 'APPROVED',
        decidedBy: 'q',
        decidedByName: 'Olga',
    };
    strict_1.default.equal((0, record_approvals_js_1.approvalDeciderSentence)({ ...given, gaveMoreSteps: true }), 'One person gave more than one step of this approval: Olga. Nobody else could give them then.');
    strict_1.default.equal((0, record_approvals_js_1.approvalDeciderSentence)({
        ...given,
        lapsed: 'step',
        approver: { label: 'Lead', deciders: ['Ann'], nobody: null },
    }), 'This approval no longer counts: one person gives one step, and only Olga can give another step of this. Waiting for Ann to replace it.');
});
(0, node_test_1.default)('a decline of any later step asks again; a yes to every step does not', () => {
    const at = (step, status) => ({
        status,
        amountStep: { step, of: 3, amount: '1', currency: null },
    });
    const yes = [at(1, 'APPROVED'), at(2, 'APPROVED')];
    strict_1.default.equal((0, record_approvals_js_1.openApproval)([...yes, at(3, 'DECLINED')]), undefined, 'the asker is not told that the third step was declined');
    strict_1.default.equal((0, record_approvals_js_1.openApproval)([yes[0], at(2, 'DECLINED')]), undefined);
    const again = at(3, 'PENDING');
    strict_1.default.equal((0, record_approvals_js_1.openApproval)([...yes, at(3, 'DECLINED'), again]), again);
    const last = at(3, 'APPROVED');
    strict_1.default.equal((0, record_approvals_js_1.openApproval)([...yes, at(3, 'DECLINED'), last]), last);
    // An approval without steps stays open whatever was declined after it.
    const plain = { status: 'APPROVED' };
    strict_1.default.equal((0, record_approvals_js_1.openApproval)([plain, { status: 'DECLINED' }]), plain);
});

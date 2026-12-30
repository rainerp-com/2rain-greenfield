"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ownTypes = exports.asksPhoto = exports.asksPrice = exports.twoAccounts = exports.oneAccount = exports.copiesPrice = exports.startsAs = void 0;
exports.billed = billed;
exports.readsBill = readsBill;
/**
 * PROOF-3: what the company of `proof3-company.ts` cannot be given, in the
 * words of the form, on small designs of their own. No database.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_names_js_1 = require("./proof-names.js");
const proof3_paper_js_1 = require("./proof3-paper.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const named = { label: 'Name', type: 'text', required: true };
const refusal = (steps, one) => {
    try {
        (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)([...steps, one]).authored);
    }
    catch (error) {
        const { message, diagnostics } = error;
        return [message, ...(diagnostics ?? []).map(({ rule: why }) => why)].join(' ');
    }
    return 'applied';
};
const stages = (type, action, to) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: 'New',
    states: [{ label: 'New' }, { label: to }],
    transitions: [{ label: action, from: 'New', to }],
});
const step = (name, draft) => ({ name, draft });
/** (g) A decision that starts as a report says, by a field of this kind. */
const startsAs = (type) => refusal([
    step('Reports and decisions', () => (0, three_in_one_setup_js_1.set)([
        ...['Reports', 'Decisions'].map((label) => (0, three_in_one_setup_js_1.recordType)(label, [named, { label: 'Rent stops', type }])),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)('custom_decisions'), 'Report', (0, proof_names_js_1.entity)('custom_reports')),
    ])),
], step('A decision starts as the report', () => ({
    kind: 'declareStartingValue',
    entity: (0, proof_names_js_1.entity)('custom_decisions'),
    fieldId: (0, proof_names_js_1.field)('custom_decisions_rent_stops'),
    from: `${(0, proof_names_js_1.relation)('custom_decisions_report')} ${(0, proof_names_js_1.field)('custom_reports_rent_stops')}`,
})));
exports.startsAs = startsAs;
const inCurrency = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const section = (type, label) => [
    (0, three_in_one_setup_js_1.recordType)(label, [
        named,
        { label: 'Currency', type: 'currency', required: true },
        { label: 'How many', type: 'decimal', scale: 0 },
    ]),
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(type),
        label: 'Kit',
        fields: [{ label: 'What', type: 'text' }, inCurrency('Price')],
    },
];
/** (c) The price of a ready-made kit copied with its lines. */
const copiesPrice = () => refusal([
    step('Sections', () => (0, three_in_one_setup_js_1.set)([
        ...section('custom_ready', 'Ready'),
        ...section('custom_sections', 'Sections'),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)('custom_sections'), 'Made from', (0, proof_names_js_1.entity)('custom_ready')),
        {
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)('custom_sections'),
            initial: 'New',
            states: [{ label: 'New' }, { label: 'Done' }],
            transitions: [{ label: 'Finish', from: 'New', to: 'Done' }],
        },
    ])),
], step('Its kit with its price', () => ({
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: (0, proof_names_js_1.entity)('custom_sections'),
    lines: (0, proof_names_js_1.relation)('custom_sections_lines_parent'),
    sourceLink: (0, proof_names_js_1.relation)('custom_sections_made_from'),
    sourceLines: (0, proof_names_js_1.relation)('custom_ready_lines_parent'),
    quantity: (0, proof_names_js_1.field)('custom_sections_how_many'),
    map: ['what', 'price'].map((one) => ({
        from: (0, proof_names_js_1.field)(`custom_ready_lines_${one}`),
        to: (0, proof_names_js_1.field)(`custom_sections_lines_${one}`),
        scaled: false,
    })),
    states: [`${proof_names_js_1.N}state.custom_sections_new`],
})));
exports.copiesPrice = copiesPrice;
const REVENUE = 'northstar.ledger:role.revenue';
const OTHER_INCOME = 'northstar.ledger:role.other_income';
/** (i) The ways a section is billed onto a bill with these accounts: with its
 * whole amount, and in shares. */
function billed(accounts) {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        step('Sections and a bill', () => {
            const patches = (0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)('custom_bill'), 'Bill', (0, proof_names_js_1.entity)('party'), 'B');
            return (0, three_in_one_setup_js_1.set)([
                ...section('custom_sections', 'Sections'),
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)('custom_sections'), 'Customer', (0, proof_names_js_1.entity)('party')),
                ...patches.slice(0, -1),
                {
                    ...patches.at(-1),
                    defaultRoleId: accounts[0],
                    allowedRoleIds: accounts,
                    ...(accounts.length > 1 && { lineChoosesAccount: true }),
                },
            ]);
        }),
    ]);
    const ours = (one) => one.source === (0, proof_names_js_1.entity)('custom_sections') &&
        one.document === (0, proof_names_js_1.entity)('custom_bill');
    return [
        (0, index_js_1.lineBillingTargets)(authored)
            .filter(ours)
            .filter((o) => !o.share).length,
        (0, index_js_1.shareBillingTargets)(authored).filter(ours).length,
    ];
}
const oneAccount = () => billed([OTHER_INCOME]);
exports.oneAccount = oneAccount;
const twoAccounts = () => billed([OTHER_INCOME, REVENUE]);
exports.twoAccounts = twoAccounts;
/** (c) An extra is sent for a yes only with a price. */
const asksPrice = () => refusal([
    step('Extras', () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Extras', [
            named,
            { label: 'Price', type: 'decimal', scale: 2 },
        ]),
        stages('custom_extras', 'Ask', 'Waiting'),
    ])),
], (0, proof_hire_stock_steps_js_1.rule)('extra_price', 'custom_extras', ['action_ask'], 'price', 'Give it a price first.', {
    schemaVersion: 'v6',
    kind: 'comparison',
    operator: 'greaterThan',
    left: {
        schemaVersion: 'v6',
        kind: 'field',
        fieldId: (0, proof_names_js_1.field)('custom_extras_price'),
        select: 'value',
    },
    right: {
        schemaVersion: 'v6',
        kind: 'literal',
        scalar: {
            kind: 'decimal',
            value: '0',
            precision: 18,
            scale: 2,
            currency: null,
            unit: null,
        },
    },
}));
exports.asksPrice = asksPrice;
/** (h) A check is in order only with a photo on it. */
const asksPhoto = () => {
    const photos = `${proof_names_js_1.N}field.custom_custom_checks_photos`;
    const checks = step('Checks with photos', () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Checks', [named]),
        ...(0, field_member_draft_js_1.documentFieldMembers)((0, proof_names_js_1.entity)('custom_checks'), 'Photos', {
            maxCount: 2,
            accepted: 'images',
        }),
        stages('custom_checks', 'In order', 'Done'),
    ]));
    const asked = step('Photos first', () => {
        const made = (0, proof_hire_stock_steps_js_1.rule)('check_photos', 'custom_checks', ['action_in_order'], 'name', 'Take the photos first.', (0, proof_hire_stock_steps_js_1.required)(photos)).draft({});
        return { ...made, rule: { ...made.rule, fieldAnchors: [photos] } };
    });
    // The fields the form of a rule lists for a check.
    const listed = ((0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)([checks]).authored))
        .validationTargets ?? [])
        .find(({ entityId }) => entityId === (0, proof_names_js_1.entity)('custom_checks'))
        .fields.map(({ label }) => label);
    return { taken: refusal([checks], asked), listed };
};
exports.asksPhoto = asksPhoto;
/** (i) The link by which somebody reads a bill. */
function readsBill(days, readable) {
    const type = 'custom_bill';
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        step('A bill on paper, and who reads it', () => (0, three_in_one_setup_js_1.set)([
            ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(type), 'Bill', (0, proof_names_js_1.entity)('party'), 'B'),
            {
                ...(0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(type), 'Reader', (0, proof_names_js_1.entity)('party'), false),
                recipientScope: 'tenantShared',
            },
            (0, proof3_paper_js_1.paper)(type, 'Bill', [['Total', (0, proof_names_js_1.field)(`${type}_total`)]]),
        ])),
    ]);
    const targets = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)).customerLinkTargets ??
        [];
    return (0, customer_link_js_1.draftCustomerLink)(targets, {
        kind: 'declareCustomerLink',
        label: 'Read the bill',
        revisionId: `${proof_names_js_1.N}revision.${type}_paper_1`,
        contactRelationId: (0, proof_names_js_1.relation)(`${type}_reader`),
        maximumLifetimeHours: 24,
        ...(days !== undefined && { maximumLifetimeDays: days }),
        ...(readable !== undefined && { readableDays: readable }),
    });
}
/** So many record types of the owner's own beside the shipped application. */
const ownTypes = (count) => refusal([], step(`${String(count)} record types`, () => (0, three_in_one_setup_js_1.set)(Array.from({ length: count }, (_, n) => (0, three_in_one_setup_js_1.recordType)(`Type ${String(n)}`, [named])))));
exports.ownTypes = ownTypes;

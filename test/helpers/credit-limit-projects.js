"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GIVE_SMALL = exports.creditVisits = exports.VISIT_RATE = exports.VISIT = exports.projectRule = exports.smallRule = exports.creditProjects = exports.SMALL = exports.OFFER = exports.WHY = exports.LINE = void 0;
exports.withGivenSmallJobs = withGivenSmallJobs;
/**
 * CREDIT-LIMIT-2: projects agreed in phases and billed in shares, for a
 * customer type and a limit of the company's own, with a second action into
 * the agreed stage. Projects are a test case only (rule 17).
 */
const billed_shares_fixture_js_1 = require("./billed-shares-fixture.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const f = docgen_fixture_js_1.DOCGEN_BILL.field;
exports.LINE = f('client_credit_line');
exports.WHY = f('project_why');
exports.OFFER = `${billed_shares_fixture_js_1.NS}entity.custom_offer`;
exports.SMALL = `${billed_shares_fixture_js_1.NS}entity.custom_small_job`;
/** Everything but the rule. */
exports.creditProjects = [
    (0, billed_shares_fixture_js_1.types)(),
    (0, billed_shares_fixture_js_1.shares)(),
    {
        kind: 'addField',
        entity: `${billed_shares_fixture_js_1.NS}entity.custom_client`,
        field: {
            label: 'Credit line',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
    },
    {
        kind: 'addField',
        entity: billed_shares_fixture_js_1.PROJECT,
        field: { label: 'Why', type: 'text' },
    },
    {
        kind: 'extendLifecycle',
        entity: billed_shares_fixture_js_1.PROJECT,
        states: [{ label: 'Agreed' }, { label: 'Cancelled' }],
        transitions: [
            { label: 'Agree', from: 'Open', to: 'Agreed' },
            { label: 'Agree over the limit', from: 'Open', to: 'Agreed' },
            { label: 'Back', from: 'Agreed', to: 'Open' },
            { label: 'Cancel', from: 'Agreed', to: 'Cancelled', cancels: true },
        ],
        editableIn: ['Agreed'],
    },
    // Accepting an offer agrees its project, as a step of its own action.
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Offer',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: exports.OFFER,
                label: 'Project',
                target: billed_shares_fixture_js_1.PROJECT,
                required: false,
            },
            {
                kind: 'declareLifecycle',
                entity: exports.OFFER,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Accepted' }, { label: 'Waved' }],
                transitions: [
                    { label: 'Accept', from: 'Open', to: 'Accepted' },
                    { label: 'Wave', from: 'Open', to: 'Waved' },
                ],
            },
        ],
    },
    {
        kind: 'addLinkedStep',
        entity: exports.OFFER,
        action: 'Accept',
        link: `${billed_shares_fixture_js_1.NS}relation.custom_offer_project`,
        operation: `${billed_shares_fixture_js_1.NS}operation.custom_project_action_agree`,
    },
    {
        kind: 'addLinkedStep',
        entity: exports.OFFER,
        action: 'Wave',
        link: `${billed_shares_fixture_js_1.NS}relation.custom_offer_project`,
        operation: `${billed_shares_fixture_js_1.NS}operation.custom_project_action_agree_over_the_limit`,
    },
    // A second type with an amount of its own, for the same customers.
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Small job',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    {
                        label: 'Price',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                    },
                ],
            },
            {
                kind: 'addLink',
                entity: exports.SMALL,
                label: 'Client',
                target: `${billed_shares_fixture_js_1.NS}entity.custom_client`,
                required: false,
            },
            {
                kind: 'declareLifecycle',
                entity: exports.SMALL,
                initial: 'Asked',
                states: [{ label: 'Asked' }, { label: 'Taken on' }],
                transitions: [{ label: 'Take on', from: 'Asked', to: 'Taken on' }],
            },
        ],
    },
];
/** The same limit for the second type. */
exports.smallRule = {
    kind: 'guardMove',
    entity: exports.SMALL,
    action: 'Take on',
    requires: {
        kind: 'creditLimit',
        customer: `${billed_shares_fixture_js_1.NS}relation.custom_small_job_client`,
        limit: exports.LINE,
        amount: { field: `${billed_shares_fixture_js_1.NS}field.custom_small_job_price` },
        agreed: ['Taken on'],
    },
};
const projectRule = (more = {}) => ({
    kind: 'guardMove',
    entity: billed_shares_fixture_js_1.PROJECT,
    action: 'Agree',
    requires: {
        kind: 'creditLimit',
        customer: billed_shares_fixture_js_1.CLIENT,
        limit: exports.LINE,
        amount: { field: f('project_lines_agreed'), lines: billed_shares_fixture_js_1.PARENT },
        agreed: ['Agreed'],
        letThrough: { action: 'Agree over the limit', reason: exports.WHY },
        ...more,
    },
});
exports.projectRule = projectRule;
exports.VISIT = `${billed_shares_fixture_js_1.NS}entity.custom_visit`;
/** A rate agreed with a customer (EXT-FIELDS-1): it, and what is worked out
 * from it, is told only to who may read the price lists. */
exports.VISIT_RATE = `${billed_shares_fixture_js_1.NS}field.custom_party_visit_rate`;
exports.creditVisits = [
    {
        kind: 'addField',
        entity: `${billed_shares_fixture_js_1.NS}entity.party`,
        field: {
            label: 'Visit rate',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
    },
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Visit',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    {
                        label: 'Price',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                    },
                ],
            },
            {
                kind: 'addLink',
                entity: exports.VISIT,
                label: 'Account',
                target: `${billed_shares_fixture_js_1.NS}entity.party`,
                required: true,
            },
            {
                kind: 'declareLifecycle',
                entity: exports.VISIT,
                initial: 'Asked',
                states: [{ label: 'Asked' }, { label: 'Booked' }],
                transitions: [{ label: 'Book', from: 'Asked', to: 'Booked' }],
            },
        ],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.VISIT,
        value: {
            kind: 'derived',
            fieldId: `${billed_shares_fixture_js_1.NS}field.custom_visit_price`,
            expression: {
                kind: 'path',
                relationIds: [`${billed_shares_fixture_js_1.NS}relation.custom_visit_account`],
                fieldId: exports.VISIT_RATE,
            },
        },
    },
    {
        kind: 'guardMove',
        entity: exports.VISIT,
        action: 'Book',
        requires: {
            kind: 'creditLimit',
            customer: `${billed_shares_fixture_js_1.NS}relation.custom_visit_account`,
            limit: `${billed_shares_fixture_js_1.NS}field.party_credit_limit`,
            amount: { field: `${billed_shares_fixture_js_1.NS}field.custom_visit_price` },
            agreed: ['Booked'],
        },
    },
];
exports.GIVE_SMALL = 'custom_small_job_set_client';
/** LINK-SET-LATER: an operation that gives a small job to another customer.
 * No form writes one yet, so it is put on the design by hand. */
function withGivenSmallJobs(authored) {
    const operations = authored.operations;
    const update = {
        ...operations.find((one) => one.operationId === `${billed_shares_fixture_js_1.NS}operation.custom_small_job_update`),
    };
    delete update.precondition;
    const { entity, schemaVersion } = update.effect;
    operations.push({
        ...update,
        operationId: `${billed_shares_fixture_js_1.NS}operation.${exports.GIVE_SMALL}`,
        confirmation: 'humanRequired',
        effect: {
            entity,
            kind: 'setRelationEffect',
            relationId: `${billed_shares_fixture_js_1.NS}relation.custom_small_job_client`,
            schemaVersion,
        },
    });
}

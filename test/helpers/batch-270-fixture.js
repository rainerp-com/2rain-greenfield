"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.joinedRelease = exports.joinedChanges = exports.WHY = exports.VISIT_NUMBER = exports.JOB_NUMBER = exports.SUPPLY = exports.RATING = exports.RULE = exports.PHASE = exports.DEAL = void 0;
/**
 * BATCH-270: the pieces of this batch on one application. Machines hide their
 * purchase price from the role "Technician", which sees only its own jobs and
 * deals; jobs and visits are numbered; a deal stops at its customer's credit
 * limit; machines and customers list their changes. Test words only:
 * no runtime code knows them.
 */
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
exports.DEAL = 'custom_deals';
exports.PHASE = `${exports.DEAL}_lines`;
exports.RULE = 'custom_supply_rules';
exports.RATING = (0, role_reads_fixture_js_1.field)('custom_party_rating');
exports.SUPPLY = (0, role_reads_fixture_js_1.relation)('custom_party_supply_rule');
exports.JOB_NUMBER = (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_job_number`);
exports.VISIT_NUMBER = (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_visit_number`);
exports.WHY = (0, role_reads_fixture_js_1.field)(`${exports.DEAL}_why`);
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, role_reads_fixture_js_1.entity)(from),
    label,
    target: (0, role_reads_fixture_js_1.entity)(to),
    required: false,
});
const type = (label, more = {}, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
    ...more,
});
const numbered = (on, label, prefix) => ({
    kind: 'declareNumbering',
    entity: (0, role_reads_fixture_js_1.entity)(on),
    label,
    prefix,
    start: '0101',
    earlier: 'inOrder',
});
const shows = (on) => ({
    kind: 'declareChangeHistory',
    entity: (0, role_reads_fixture_js_1.entity)(on),
    show: true,
});
exports.joinedChanges = [
    {
        kind: 'changeSet',
        patches: [
            type('Supply rules', { companyOwnership: 'tenantShared' }),
            {
                kind: 'addField',
                entity: (0, role_reads_fixture_js_1.entity)('party'),
                field: { label: 'Rating', type: 'text' },
            },
            type('Deals', {}, [{ label: 'Why', type: 'text' }]),
        ],
    },
    {
        kind: 'changeSet',
        patches: [
            link('party', 'Supply rule', exports.RULE),
            link(exports.DEAL, 'Seller', 'party'),
            link(exports.DEAL, 'Customer', 'party'),
            {
                kind: 'addLineTable',
                entity: (0, role_reads_fixture_js_1.entity)(exports.DEAL),
                label: 'Phases',
                fields: [
                    { label: 'Phase', type: 'text', required: true },
                    {
                        label: 'Price',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                    },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(exports.DEAL),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Agreed' }],
                transitions: [
                    { label: 'Agree', from: 'Open', to: 'Agreed' },
                    { label: 'Agree anyway', from: 'Open', to: 'Agreed' },
                ],
            },
        ],
    },
    {
        kind: 'guardMove',
        entity: (0, role_reads_fixture_js_1.entity)(exports.DEAL),
        action: 'Agree',
        requires: {
            kind: 'creditLimit',
            customer: (0, role_reads_fixture_js_1.relation)(`${exports.DEAL}_customer`),
            limit: (0, role_reads_fixture_js_1.field)('party_credit_limit'),
            amount: {
                field: (0, role_reads_fixture_js_1.field)(`${exports.PHASE}_price`),
                lines: (0, role_reads_fixture_js_1.relation)(`${exports.PHASE}_parent`),
            },
            agreed: ['Agreed'],
            letThrough: { action: 'Agree anyway', reason: exports.WHY },
        },
    },
    numbered(role_reads_fixture_js_1.JOB, 'Job number', 'J'),
    numbered(role_reads_fixture_js_1.VISIT, 'Visit number', 'VI'),
    shows(role_reads_fixture_js_1.MACHINE),
    shows('party'),
    (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE),
    (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.VISIT, exports.VISIT_NUMBER),
    (0, role_reads_fixture_js_1.hide)('party', exports.RATING),
    role_reads_fixture_js_1.ownJobs,
    { ...(0, role_reads_fixture_js_1.hide)(exports.DEAL), ownBy: (0, role_reads_fixture_js_1.relation)(`${exports.DEAL}_seller`) },
];
/** Design data no change kind writes yet: a link of a saved record changes. */
const setsSupplyRule = (authored) => {
    const operations = authored.operations;
    const update = operations.find((one) => one.operationId === 'northstar.app:operation.party_update');
    return {
        ...authored,
        operations: [
            ...operations,
            {
                ...update,
                operationId: 'northstar.app:operation.party_set_supply_rule',
                label: 'Set the supply rule',
                confirmation: 'humanRequired',
                effect: {
                    ...update.effect,
                    kind: 'setRelationEffect',
                    relationId: exports.SUPPLY,
                },
            },
        ],
    };
};
const joinedRelease = () => (0, role_reads_fixture_js_1.installed)(setsSupplyRule, exports.joinedChanges);
exports.joinedRelease = joinedRelease;

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STILL_THERE = exports.CONTRACT_THEIRS = exports.THEIRS = exports.HIRE = exports.MAKE_JOB = exports.WORKSHOP = exports.guard = exports.pair = exports.RENTAL = exports.CONTRACT = exports.ESTIMATE = exports.JOB = exports.MACHINE = void 0;
/**
 * SMALL-GAPS-275: two trades whose records name a customer twice. A workshop:
 * a Job names a Customer and a Machine, and the Machine names its Customer; an
 * Estimate makes a Job by a button. A hire firm: a Rental names a Customer and
 * a Contract, and the Contract names its Customer. Test words only (rule 17).
 */
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.MACHINE = 'custom_machines';
exports.JOB = 'custom_jobs';
exports.ESTIMATE = 'custom_estimates';
exports.CONTRACT = 'custom_contracts';
exports.RENTAL = 'custom_rentals';
const name = { label: 'Name', type: 'text', required: true };
const text = (label) => ({ label, type: 'text' });
const stages = (type, states, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: states[0],
    // No stage carries a mark: nothing here reads a meaning into one (Rule J).
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
/** The link in between, what that one names, and what the record names. */
const pair = (type, through, over) => ({
    link: (0, proof_names_js_1.relation)(`${type}_${over}`),
    theirs: (0, proof_names_js_1.relation)(`${through}_customer`),
    own: (0, proof_names_js_1.relation)(`${type}_customer`),
});
exports.pair = pair;
const guard = (type, action, requires) => ({
    kind: 'guardMove',
    entity: (0, proof_names_js_1.entity)(type),
    action,
    requires,
});
exports.guard = guard;
exports.WORKSHOP = {
    name: 'Machines, estimates and jobs',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Machines', [name]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.MACHINE), 'Customer', (0, proof_names_js_1.entity)('party'), false),
        stages(exports.MACHINE, ['In use', 'Scrapped'], [['Scrap', 'In use', 'Scrapped']]),
        (0, three_in_one_setup_js_1.recordType)('Estimates', [name]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ESTIMATE), 'Customer', (0, proof_names_js_1.entity)('party'), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ESTIMATE), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE), false),
        (0, three_in_one_setup_js_1.recordType)('Jobs', [name, text('Notes')]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Customer', (0, proof_names_js_1.entity)('party'), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Estimate', (0, proof_names_js_1.entity)(exports.ESTIMATE), false),
        stages(exports.JOB, ['Draft', 'Agreed', 'Closed'], [
            ['Agree', 'Draft', 'Agreed'],
            ['Back to draft', 'Agreed', 'Draft'],
            ['Close', 'Agreed', 'Closed'],
        ]),
    ]),
};
exports.MAKE_JOB = {
    name: 'An estimate makes a job',
    draft: () => ({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make job',
        source: (0, proof_names_js_1.entity)(exports.ESTIMATE),
        target: {
            kind: 'create',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            backLink: (0, proof_names_js_1.relation)(`${exports.JOB}_estimate`),
            header: [
                { from: (0, proof_names_js_1.field)(`${exports.ESTIMATE}_name`), to: (0, proof_names_js_1.field)(`${exports.JOB}_name`) },
                ...['customer', 'machine'].map((one) => ({
                    from: (0, proof_names_js_1.relation)(`${exports.ESTIMATE}_${one}`),
                    to: (0, proof_names_js_1.relation)(`${exports.JOB}_${one}`),
                })),
            ],
            repeat: 'eachPress',
        },
    }),
};
exports.HIRE = {
    name: 'Contracts and rentals',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Contracts', [name]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CONTRACT), 'Customer', (0, proof_names_js_1.entity)('party')),
        (0, three_in_one_setup_js_1.recordType)('Rentals', [name, text('Notes')]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.RENTAL), 'Customer', (0, proof_names_js_1.entity)('party')),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.RENTAL), 'Contract', (0, proof_names_js_1.entity)(exports.CONTRACT), false),
        stages(exports.RENTAL, ['Quote', 'Agreed'], [
            ['Agree', 'Quote', 'Agreed'],
            ['Back to quote', 'Agreed', 'Quote'],
        ]),
    ]),
};
exports.THEIRS = {
    name: 'A job is for the customer of its machine, at every save',
    draft: () => (0, exports.guard)(exports.JOB, 'Agree', {
        kind: 'linksAgree',
        ...(0, exports.pair)(exports.JOB, exports.MACHINE, 'machine'),
        saves: true,
    }),
};
/** The hire firm asks only when it agrees: a quote may still differ. */
exports.CONTRACT_THEIRS = {
    name: 'A rental is for the customer of its contract, when it is agreed',
    draft: () => (0, exports.guard)(exports.RENTAL, 'Agree', {
        kind: 'linksAgree',
        ...(0, exports.pair)(exports.RENTAL, exports.CONTRACT, 'contract'),
    }),
};
/** The hire firm asks whether the contract is still there, the workshop whether
 * its customer still has an active Customer role. */
exports.STILL_THERE = [
    {
        name: 'A contract may be archived while old rentals name it',
        draft: () => ({
            kind: 'declareKeptLinks',
            entity: (0, proof_names_js_1.entity)(exports.CONTRACT),
            links: [(0, proof_names_js_1.relation)(`${exports.RENTAL}_contract`)],
        }),
    },
    {
        name: 'The contract of a rental is still there',
        draft: () => (0, exports.guard)(exports.RENTAL, 'Agree', {
            kind: 'linkedActive',
            link: (0, proof_names_js_1.relation)(`${exports.RENTAL}_contract`),
        }),
    },
    {
        name: 'The customer of a job is still active',
        draft: () => (0, exports.guard)(exports.JOB, 'Agree', {
            kind: 'linkedActive',
            link: (0, proof_names_js_1.relation)(`${exports.JOB}_customer`),
            line: {
                lines: (0, proof_names_js_1.relation)('party_role_party'),
                answers: [
                    { field: (0, proof_names_js_1.field)('party_role_kind'), answer: 'Customer' },
                    { field: (0, proof_names_js_1.field)('party_role_status'), answer: 'Active' },
                ],
            },
        }),
    },
];

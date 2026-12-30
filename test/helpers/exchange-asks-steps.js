"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHARED_STEPS = exports.RECEIPT = exports.ASKS_STEPS = exports.PLAIN_STEPS = exports.ASKS = exports.exchangeStep = exports.writeDown = exports.targetsOf = exports.TRIP = exports.SWAP = exports.SIZE = exports.SLOT = exports.PUMP = exports.HIRE = exports.CHECK = void 0;
/**
 * EXCHANGE-ASKS-1 test design (test cases only, no business word in code): the
 * pumps and hires of `proof-hire-stock-steps.ts`, each pump of a size; an
 * exchange asks for the same size and a reason, sends the one that comes back
 * into a check, and is written down as a Swap with its day. A Swap that is
 * open has a trip out and a trip back in one list, by RECORD-FOLLOWS-2 as it
 * is: two buttons and two rules. A hire has a place for a signature.
 */
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
Object.defineProperty(exports, "CHECK", { enumerable: true, get: function () { return proof_hire_stock_steps_js_1.CHECK; } });
Object.defineProperty(exports, "HIRE", { enumerable: true, get: function () { return proof_hire_stock_steps_js_1.HIRE; } });
Object.defineProperty(exports, "PUMP", { enumerable: true, get: function () { return proof_hire_stock_steps_js_1.PUMP; } });
Object.defineProperty(exports, "SLOT", { enumerable: true, get: function () { return proof_hire_stock_steps_js_1.SLOT; } });
const proof_names_js_1 = require("./proof-names.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.SIZE = 'custom_size';
exports.SWAP = 'custom_swap';
exports.TRIP = 'custom_trip';
const [swap, trip] = ['swap', 'trip'];
const named = { label: 'Name', type: 'text', required: true };
const without = proof_hire_stock_steps_js_1.STOCK_STEPS.filter(({ name }) => ![
    'The pump of a hire can be exchanged',
    'Repairs',
    'Delivery and collection jobs',
    'The price rule',
].includes(name));
const sizes = {
    name: 'Each pump is of a size',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Size', [named]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), 'Size', (0, proof_names_js_1.entity)(exports.SIZE), false),
    ]),
};
const swaps = {
    name: 'A swap, and the trips',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, record_follows_fixture_js_1.type)('Swap', [(0, record_follows_fixture_js_1.date)('Day'), { label: 'Why', type: 'text' }]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SWAP), 'Hire', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SWAP), 'Fetched', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SWAP), 'Brought', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), false),
        (0, record_follows_fixture_js_1.life)(swap, [
            { label: 'Open' },
            { label: 'Carried out', role: 'success' },
            { label: 'Taken back' },
        ], [
            { label: 'Finish', from: 'Open', to: 'Carried out' },
            { label: 'Take back', from: 'Open', to: 'Taken back', cancels: true },
        ]),
        (0, record_follows_fixture_js_1.type)('Trip', [
            { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
            (0, record_follows_fixture_js_1.date)('Day'),
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.TRIP), 'Swap', (0, proof_names_js_1.entity)(exports.SWAP), false),
        (0, record_follows_fixture_js_1.life)(trip, [{ label: 'Planned' }, { label: 'Under way' }, { label: 'Not needed' }], [
            { label: 'Start', from: 'Planned', to: 'Under way' },
            {
                label: 'Call off',
                from: 'Planned',
                to: 'Not needed',
                cancels: true,
            },
        ]),
    ]),
};
const direction = (name) => (0, record_follows_fixture_js_1.id)('option', `trip_direction_${name}`);
const rule = (as) => ({
    kind: 'declareFollower',
    entity: (0, proof_names_js_1.entity)(exports.SWAP),
    madeBy: (0, record_follows_fixture_js_1.id)('operation', `swap_trip${as}_generate`),
    dateFrom: (0, proof_names_js_1.field)(`${exports.SWAP}_day`),
    dateTo: (0, proof_names_js_1.field)(`${exports.TRIP}_day`),
    stages: [(0, record_follows_fixture_js_1.id)('state', 'swap_open'), (0, record_follows_fixture_js_1.id)('state', 'swap_carried_out')],
    callOff: [(0, record_follows_fixture_js_1.act)('trip', 'call_off')],
});
const trips = {
    name: 'A swap has a trip each way',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, record_follows_fixture_js_1.button)('Plan the way out', 'swap', 'trip', ['swap_day', 'trip_day']),
        (0, record_follows_fixture_js_1.button)('Plan the way back', 'swap', 'trip', ['swap_day', 'trip_day'], {
            mark: {
                field: (0, record_follows_fixture_js_1.id)('field', 'trip_direction'),
                option: direction('back'),
                first: direction('out'),
            },
        }),
        rule(''),
        rule('_as_custom_trip_direction_back'),
    ]),
};
const targetsOf = (authored) => (0, booking_slot_exchange_js_1.slotExchangeTargets)((0, three_in_one_setup_js_1.normalized)(authored));
exports.targetsOf = targetsOf;
exports.writeDown = {
    record: (0, proof_names_js_1.entity)(exports.SWAP),
    link: (0, proof_names_js_1.relation)(`${exports.SWAP}_hire`),
    cameBack: (0, proof_names_js_1.relation)(`${exports.SWAP}_fetched`),
    wentOut: (0, proof_names_js_1.relation)(`${exports.SWAP}_brought`),
    copies: [{ to: (0, proof_names_js_1.field)(`${exports.SWAP}_name`), from: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_name`) }],
    day: (0, proof_names_js_1.field)(`${exports.SWAP}_day`),
    reason: (0, proof_names_js_1.field)(`${exports.SWAP}_why`),
    undo: (0, record_follows_fixture_js_1.act)('swap', 'take_back'),
};
/** The exchange, and what it asks. */
const exchangeStep = (asks = {}) => ({
    name: `An exchange asks ${Object.keys(asks).join(', ') || 'nothing'}`,
    draft: (authored) => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, exports.targetsOf)(authored), {
        action: 'allowExchange',
        slotId: proof_hire_stock_steps_js_1.SLOT,
        ...asks,
    }),
});
exports.exchangeStep = exchangeStep;
exports.ASKS = {
    sameLink: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.PUMP}_size`),
    askReason: true,
    writeDown: exports.writeDown,
};
/** The one that comes back goes into a check, beside the swap. */
const checked = (0, returned_unit_setup_js_1.opening)({
    from: proof_hire_stock_steps_js_1.HIRE,
    action: /^Exchange/u,
    opens: proof_hire_stock_steps_js_1.CHECK,
    copies: { Name: 'Name' },
    moves: ['Start check'],
});
const signed = {
    name: 'The customer signs the hire',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            ...(0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE), 'Signer', (0, proof_names_js_1.entity)('party'), false),
            recipientScope: 'tenantShared',
        },
        {
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: `${proof_names_js_1.N}template.${proof_hire_stock_steps_js_1.HIRE}_paper`,
            revisionId: `${proof_names_js_1.N}revision.${proof_hire_stock_steps_js_1.HIRE}_paper_1`,
            previousRevisionId: null,
            entityId: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE),
            label: 'Hire contract',
            documentKind: 'quote',
            headerQueryId: `${proof_names_js_1.N}query.${proof_hire_stock_steps_js_1.HIRE}_get`,
            identityFieldId: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_name`),
            currencyFieldId: null,
            format: {
                locale: 'en-CA',
                timeZone: proof_names_js_1.ZONE,
                currency: 'CAD',
                dateStyle: 'medium',
                numberGrouping: true,
                pageSize: 'LETTER',
            },
            layout: [
                { kind: 'heading', text: 'Hire contract' },
                { kind: 'field', label: 'Hire', fieldId: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_name`) },
            ],
            pageNumbers: true,
        },
        {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'signature',
            entityId: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE),
            fieldId: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_customer_signature`),
            label: 'Customer signature',
            source: { kind: 'template', templateId: `${proof_names_js_1.N}template.${proof_hire_stock_steps_js_1.HIRE}_paper` },
            consent: {
                consentId: `${proof_names_js_1.N}consent.${proof_hire_stock_steps_js_1.HIRE}`,
                revision: 1,
                locale: 'en-CA',
                title: 'Hire consent',
                text: 'By typing my name and pressing Sign I agree to the attached document.',
            },
            order: 'sequential',
            signers: [
                {
                    position: 1,
                    roleId: `${proof_names_js_1.N}signer.${proof_hire_stock_steps_js_1.HIRE}_customer`,
                    label: 'Customer',
                    party: { kind: 'contact', relationId: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.HIRE}_signer`) },
                    capacityLabel: 'Customer',
                },
            ],
            completion: { kind: 'none' },
        },
    ]),
};
exports.PLAIN_STEPS = [...without, sizes, swaps, trips];
exports.ASKS_STEPS = [
    ...exports.PLAIN_STEPS,
    signed,
    (0, exports.exchangeStep)(exports.ASKS),
    checked,
];
exports.RECEIPT = 'custom_receipt';
/**
 * The same without stock and checks, and the pumps are a type that all
 * companies share. A Swap copies the name of the one that comes back, and so
 * does the Receipt that a Return opens.
 */
exports.SHARED_STEPS = [
    ...exports.PLAIN_STEPS.flatMap((step) => {
        if ([
            'Hand over, Return and Exchange move the pump in stock',
            'Stages in which a pump cannot be booked',
            'Checks',
        ].includes(step.name))
            return [];
        if (step === sizes)
            return [
                {
                    name: step.name,
                    draft: () => (0, three_in_one_setup_js_1.set)([
                        {
                            kind: 'addRecordType',
                            label: 'Size',
                            companyOwnership: 'tenantShared',
                            fields: [named],
                        },
                        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), 'Size', (0, proof_names_js_1.entity)(exports.SIZE), false),
                    ]),
                },
            ];
        if (step.name !== 'Pumps, with their stages')
            return [step];
        return [
            {
                name: step.name,
                draft: () => ({
                    kind: 'addRecordType',
                    label: 'Pumps',
                    companyOwnership: 'tenantShared',
                    fields: [named],
                }),
            },
        ];
    }),
    {
        name: 'What came back',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(exports.SWAP),
                field: { label: 'What', type: 'text' },
            },
            (0, record_follows_fixture_js_1.type)('Receipt', []),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.RECEIPT), 'Hire', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.RECEIPT), 'Pump', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), false),
        ]),
    },
    (0, exports.exchangeStep)({
        ...exports.ASKS,
        writeDown: {
            ...exports.writeDown,
            copies: [
                ...exports.writeDown.copies,
                { to: (0, proof_names_js_1.field)(`${exports.SWAP}_what`), from: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.PUMP}_name`) },
            ],
        },
    }),
    (0, returned_unit_setup_js_1.opening)({
        from: proof_hire_stock_steps_js_1.HIRE,
        action: /^Return/u,
        opens: exports.RECEIPT,
        copies: { Name: 'Name of the Pumps' },
    }),
];

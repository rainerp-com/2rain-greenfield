"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.JIG_STEPS = exports.jigSteps = exports.JIG_SLOT = exports.JOB = exports.JIG_KIND = exports.JIG = exports.PRICED_KIND_STEPS = exports.SHOPS = exports.KIND_STEPS = exports.BEFORE_KINDS = exports.askByKind = exports.NO_MORE_BY_KIND = exports.SERVICE = exports.EXPECTED = exports.BY_KIND = void 0;
/**
 * KIND-COUNT-1: the order of SEVERAL-UNITS-1, whose lines book a thing that is
 * stock by its name, and which can ask for some of a kind as well. Drafts only,
 * by the functions of Customize's forms. A second design does the same with
 * things that are no stock and are only kept (a workshop's jigs). Machines and
 * jigs are test cases only (rule 17).
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const proof_names_js_1 = require("./proof-names.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.BY_KIND = `${several_units_steps_js_1.SLOT}_kind`;
/** What a machine counts from, where the company says so. */
exports.EXPECTED = (0, proof_names_js_1.field)(`${several_units_steps_js_1.PUMP}_expected`);
const named = { label: 'Name', type: 'text', required: true };
const kindRecords = {
    name: 'Kinds',
    draft: () => (0, three_in_one_setup_js_1.recordType)('Kinds', [named]),
};
const expected = {
    name: 'The day a machine is expected',
    draft: () => ({
        kind: 'addField',
        entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.PUMP),
        field: { label: 'Expected', type: 'date' },
    }),
};
const lifecycle = {
    name: 'A machine can be down, lost or sold',
    draft: () => ({
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.PUMP),
        initial: 'Ready',
        states: [
            { label: 'Ready' },
            { label: 'Down', role: 'attention' },
            { label: 'Checking', role: 'attention' },
            { label: 'Lost', role: 'blocked' },
        ],
        transitions: [
            { label: 'Break', from: 'Ready', to: 'Down' },
            { label: 'Mend', from: 'Down', to: 'Ready' },
            { label: 'Check', from: 'Ready', to: 'Checking' },
            { label: 'Pass', from: 'Checking', to: 'Ready' },
            { label: 'Report lost', from: 'Ready', to: 'Lost' },
            { label: 'Find', from: 'Lost', to: 'Ready' },
        ],
    }),
};
exports.SERVICE = 'custom_services';
const services = {
    name: 'Days on which a machine is in service',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Services', [
            named,
            { label: 'From', type: 'date', required: true },
            { label: 'To', type: 'date', required: true },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SERVICE), 'Machine', (0, proof_names_js_1.entity)(several_units_steps_js_1.PUMP)),
    ]),
};
/** Checking passes by itself: it can be booked for a later day. */
const blocks = {
    name: 'A machine that is down, lost, in service or being checked is not booked',
    draft: (authored) => {
        const machine = authored.stateMachines.find((one) => one.entity.targetId === (0, proof_names_js_1.entity)(several_units_steps_js_1.PUMP));
        return (0, booking_rules_js_1.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: (0, proof_names_js_1.entity)(several_units_steps_js_1.PUMP),
                fieldId: (0, booking_rules_js_1.lifecycleStateField)(String(machine.machineId)),
                values: ['checking', 'down', 'lost'].map((state) => `${proof_names_js_1.N}state.${several_units_steps_js_1.PUMP}_${state}`),
                later: [`${proof_names_js_1.N}state.${several_units_steps_js_1.PUMP}_checking`],
                plan: {
                    timeOff: {
                        entityId: (0, proof_names_js_1.entity)(exports.SERVICE),
                        relationId: (0, proof_names_js_1.relation)(`${exports.SERVICE}_machine`),
                        fromFieldId: (0, proof_names_js_1.field)(`${exports.SERVICE}_from`),
                        toFieldId: (0, proof_names_js_1.field)(`${exports.SERVICE}_to`),
                    },
                },
            },
        });
    },
};
/** From here on nothing more is asked for by kind. */
exports.NO_MORE_BY_KIND = {
    name: 'No more by kind',
    draft: (authored) => (0, index_js_1.draftSlotKind)((0, index_js_1.slotKindTargets)(authored), {
        action: 'stopByKind',
        slotId: several_units_steps_js_1.SLOT,
    }),
};
const askByKind = (short, from = true) => ({
    name: `A line asks for a machine by kind (${short})`,
    draft: (authored) => (0, index_js_1.draftSlotKind)((0, index_js_1.slotKindTargets)(authored), {
        action: 'askByKind',
        slotId: several_units_steps_js_1.SLOT,
        kind: (0, proof_names_js_1.entity)(several_units_steps_js_1.KIND),
        short,
        ...(from ? { countsFrom: exports.EXPECTED } : {}),
    }),
});
exports.askByKind = askByKind;
const machines = [
    kindRecords,
    expected,
    lifecycle,
    services,
    blocks,
];
/** Everything but the asking: the design before this packet. */
exports.BEFORE_KINDS = [...several_units_steps_js_1.UNIT_STEPS, ...machines];
const KIND_STEPS = (short) => [
    ...exports.BEFORE_KINDS,
    (0, exports.askByKind)(short),
];
exports.KIND_STEPS = KIND_STEPS;
/** A line takes only a machine of its own shop. */
exports.SHOPS = [
    {
        name: 'Machines and lines have a shop',
        draft: () => (0, three_in_one_setup_js_1.set)([several_units_steps_js_1.PUMP, several_units_steps_js_1.UNIT].map((type) => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(type),
            field: { label: 'Shop', type: 'text' },
        }))),
    },
    {
        name: 'What a line books is of its own shop',
        draft: (authored) => (0, booking_rules_js_1.draftResourceEligibility)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
            kind: 'declareResourceEligibility',
            eligibility: {
                action: 'declare',
                holdOperationId: `${proof_names_js_1.N}operation.${several_units_steps_js_1.UNIT}_pump_hold`,
                condition: {
                    source: 'candidate',
                    required: true,
                    workFields: [(0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_shop`)],
                    fieldId: (0, proof_names_js_1.field)(`${several_units_steps_js_1.PUMP}_shop`),
                },
            },
        }),
    },
];
/** The same on an order without stages, with a price, a sum of its lines and
 * a hand-over that can be put right. */
exports.PRICED_KIND_STEPS = [
    ...several_units_steps_js_1.OPEN_STEPS,
    ...machines,
    (0, exports.askByKind)('stop'),
];
/** The other trade: a job takes a jig from the tool store. No stock, no price. */
exports.JIG = 'custom_jigs';
exports.JIG_KIND = 'custom_jig_kinds';
exports.JOB = 'custom_jobs';
exports.JIG_SLOT = `${proof_names_js_1.N}slot.${exports.JOB}_jig`;
const shop = { label: 'Shop', type: 'text', required: true };
/** `shared`: every company uses the same jigs and kinds; `shops`: a job takes
 * only what stands in its own shop. */
const jigSteps = ({ shared = false, shops = false, } = {}) => [
    {
        name: 'Jigs, their kinds, and jobs',
        draft: () => (0, three_in_one_setup_js_1.set)([
            ...['Jigs', 'Jig kinds'].map((label) => {
                const fields = [named, ...(shops && label === 'Jigs' ? [shop] : [])];
                return shared
                    ? {
                        kind: 'addRecordType',
                        label,
                        companyOwnership: 'tenantShared',
                        fields,
                    }
                    : (0, three_in_one_setup_js_1.recordType)(label, fields);
            }),
            (0, three_in_one_setup_js_1.recordType)('Jobs', [named, ...(shops ? [shop] : [])]),
        ]),
    },
    {
        name: 'A job books one jig, taken and brought back',
        draft: (authored) => {
            const resources = (0, index_js_1.bookableResourceTargets)(authored);
            const jig = (0, index_js_1.draftBookableResource)(resources, {
                kind: 'declareBookableResource',
                bookableResource: { action: 'declare', entityId: (0, proof_names_js_1.entity)(exports.JIG) },
            });
            return (0, three_in_one_setup_js_1.set)([
                jig,
                (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
                    kind: 'declareBookingSlot',
                    bookingSlot: {
                        action: 'declare',
                        ownerEntityId: (0, proof_names_js_1.entity)(exports.JOB),
                        resourceEntityId: (0, proof_names_js_1.entity)(exports.JIG),
                        role: 'jig',
                        roleLabel: 'Jig',
                        fulfilment: 'tracked',
                        maxBackdateDays: 1,
                    },
                }, [jig]),
            ]);
        },
    },
    {
        name: 'A job asks for a jig by kind',
        draft: (authored) => (0, index_js_1.draftSlotKind)((0, index_js_1.slotKindTargets)(authored), {
            action: 'askByKind',
            slotId: exports.JIG_SLOT,
            kind: (0, proof_names_js_1.entity)(exports.JIG_KIND),
            short: 'stop',
        }),
    },
    ...(shops
        ? [
            {
                name: 'A job takes a jig of its own shop',
                draft: (authored) => (0, booking_rules_js_1.draftResourceEligibility)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
                    kind: 'declareResourceEligibility',
                    eligibility: {
                        action: 'declare',
                        holdOperationId: `${proof_names_js_1.N}operation.${exports.JOB}_jig_hold`,
                        condition: {
                            source: 'candidate',
                            required: true,
                            workFields: [(0, proof_names_js_1.field)(`${exports.JOB}_shop`)],
                            fieldId: (0, proof_names_js_1.field)(`${exports.JIG}_shop`),
                        },
                    },
                }),
            },
        ]
        : []),
];
exports.jigSteps = jigSteps;
exports.JIG_STEPS = (0, exports.jigSteps)();

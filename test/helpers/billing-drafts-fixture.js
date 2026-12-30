"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bookingOperation = exports.TRACKED_SLOT = exports.USAGE_QUERY = exports.METER_READINGS = exports.CHARGE_VIEW = exports.AGREEMENT_LIST = exports.EXCHANGE = exports.pickupPatches = exports.PICKUP_COMPLETE = exports.PICKUP = exports.possessionOperation = exports.ATTACHMENT_SLOT = exports.POSSESSION_SLOT = exports.RECORD_EXISTING = exports.KIT_HOLD = exports.JOB = exports.EQUIPMENT = exports.POSSESSION_UNIT = exports.WAIVER = exports.feesPlan = exports.FEES_PLAN = exports.weeklyPlanMember = exports.weeklyPlan = exports.GENERATE = exports.WEEKLY_PLAN = void 0;
exports.bindFeesMember = bindFeesMember;
exports.possessionSlotPatches = possessionSlotPatches;
exports.chargeSoFarView = chargeSoFarView;
exports.bindRatePlanMember = bindRatePlanMember;
exports.billingDraftsAuthored = billingDraftsAuthored;
exports.billingDraftsApplication = billingDraftsApplication;
/**
 * BILLING-1 s3b: a tenant-built agreement (the G1 fixture's) billed weekly in
 * advance, whose charges are drafted as lines of a tenant-declared receivable
 * "fee note" (the OPEN-ITEM fixture's), through Generate charges. Both record
 * types are built by Customize patches; the drafts binding and the Generate
 * operation are given as data, and are the byte oracle of the Customize
 * member bindRatePlan (BILLING-BINDINGS 1a); `member: true` builds the same
 * package through the member instead.
 *
 * Agreements and fee notes are a test case only: every block is general
 * (rule 17), and nothing here is code under packages/.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const role_binding_fixture_js_1 = require("./role-binding-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.WEEKLY_PLAN = 'agreement-weekly';
exports.GENERATE = (0, role_binding_fixture_js_1.operation)('agreement_billing_generate');
const permission = (local) => `${role_binding_fixture_js_1.NS}:permission.custom_${local}`;
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
});
/** CAD 30 a day, invoiced every seven days; time in advance (set below). */
exports.weeklyPlan = {
    schemaVersion: 'v6',
    id: exports.WEEKLY_PLAN,
    version: '1',
    currency: 'CAD',
    serviceUnit: 'agreement',
    schedule: { kind: 'fixedDays', days: 7 },
    slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }],
    components: [
        {
            id: 'time',
            kind: 'time',
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'standard',
            rates: { day: 'daily' },
        },
    ],
};
/** CUSTOMIZE-FORMS-2: the weekly plan as the member that declares it. */
const weeklyPlanMember = () => ({
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: exports.weeklyPlan,
});
exports.weeklyPlanMember = weeklyPlanMember;
/**
 * BILLING-MANY-1: a second plan on the agreement, bound under the name
 * "fees": a one-off cleaning fee at the agreed start, drafted onto the same
 * fee note as the time charges.
 */
exports.FEES_PLAN = 'agreement-fees';
exports.feesPlan = {
    schemaVersion: 'v6',
    id: exports.FEES_PLAN,
    version: '1',
    currency: 'CAD',
    serviceUnit: 'agreement',
    schedule: { kind: 'fixedDays', days: 7 },
    slots: [{ kind: 'money', id: 'cleaning', currency: 'CAD', scale: 2 }],
    components: [
        {
            id: 'cleaning',
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'cleaning',
            occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
    ],
};
/** The fees binding: the agreement's customer and dates, named "fees". */
function bindFeesMember(options = {}) {
    const first = bindRatePlanMember(options);
    return {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        binding: 'fees',
        plan: { id: exports.FEES_PLAN, version: '1' },
        billedType: first.billedType,
        roles: first.roles,
        source: { kind: 'agreedInterval' },
        drafts: {
            documentType: open_item_fixture_js_1.NOTE,
            ...(options.fees?.lines && { lines: options.fees.lines }),
        },
    };
}
/** BILLING-SUPPLY-SEAM: a damage waiver, 10 percent of the time line. */
exports.WAIVER = 'waiver';
// A percentage is a calculation v5 key, which states timing on time; the
// patch validates the plan alone, so time is advance only with its binding.
const waiverPlan = {
    ...exports.weeklyPlan,
    slots: [
        ...exports.weeklyPlan.slots,
        { kind: 'percentage', id: 'waiver_rate', scale: 0 },
    ],
    components: [
        { ...exports.weeklyPlan.components[0], timing: { when: 'arrears' } },
        {
            id: exports.WAIVER,
            kind: 'percentage',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            rate: 'waiver_rate',
            base: { componentId: 'time', stage: 'net' },
        },
    ],
};
/** BILLING-BINDINGS 1b: the unit a booking counts (a named-unit slot books
 * one each). */
exports.POSSESSION_UNIT = 'each';
/** The equipment a rental agreement books (BILLING-BINDINGS 1b). */
exports.EQUIPMENT = `${role_binding_fixture_js_1.NS}:entity.custom_equipment`;
const equipmentType = {
    kind: 'addRecordType',
    label: 'Equipment',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
};
/** BILLING-BINDINGS-1B2 fix round 3 (D2): a second owner type, a Job, with
 * its own Equipment role, whose hand-built kit Hold takes members of both. */
exports.JOB = `${role_binding_fixture_js_1.NS}:entity.custom_job`;
const jobType = {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
};
/** The hand-built operations (`possession.handBuilt`): a kit Hold from a Job
 * whose members are the Job's and the agreement's Equipment Holds, and the
 * agreement role's recordExisting (an import), as a hand-built release has. */
exports.KIT_HOLD = (0, role_binding_fixture_js_1.operation)('job_equipment_kit_hold');
exports.RECORD_EXISTING = (0, role_binding_fixture_js_1.operation)('agreement_equipment_record_existing');
/** The agreement patches (the account is the open-item fixture's own). */
const agreementPatches = (waiver, possession = false, handBuilt = false, atEnd = false, meter = false, terms = {}) => [
    ...role_binding_fixture_js_1.patches.filter((patch) => !(patch.kind === 'addRecordType' && patch.label === 'Account') &&
        patch.kind !== 'addRatePlanVersion'),
    {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: {
            ...(waiver ? waiverPlan : exports.weeklyPlan),
            ...(possession && { serviceUnit: exports.POSSESSION_UNIT }),
            ...(atEnd && { schedule: { kind: 'onServiceEnd' } }),
            ...terms.plan,
            ...(terms.time && {
                components: [{ ...exports.weeklyPlan.components[0], ...terms.time }],
            }),
        },
    },
    ...(possession ? [equipmentType] : []),
    ...(handBuilt ? [jobType] : []),
    ...(meter ? meterFieldPatches() : []),
];
/** BILLING-BINDINGS 1b: the agreement's Equipment role, as the member names it. */
exports.POSSESSION_SLOT = `${role_binding_fixture_js_1.NS}:slot.custom_agreement_equipment`;
exports.ATTACHMENT_SLOT = `${role_binding_fixture_js_1.NS}:slot.custom_agreement_attachment`;
const possessionOperation = (verb) => (0, role_binding_fixture_js_1.operation)(`agreement_equipment_${verb}`);
exports.possessionOperation = possessionOperation;
/** The Equipment resource and the agreement's role, drafted by the members. */
function possessionSlotPatches(authored, options) {
    const resources = customization.bookableResourceTargets(authored);
    const resource = customization.draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: exports.EQUIPMENT },
    });
    const slot = customization.draftBookingSlot(resources, customization.bookingOwnerTargets(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: role_binding_fixture_js_1.AGREEMENT,
            resourceEntityId: exports.EQUIPMENT,
            role: 'equipment',
            roleLabel: 'Equipment',
            fulfilment: options.fulfilment ?? 'tracked',
            ...((options.fulfilment ?? 'tracked') === 'tracked' && {
                maxBackdateDays: options.maxBackdateDays ?? 2,
            }),
        },
    }, [resource]);
    strict_1.default.equal(slot.slotId, exports.POSSESSION_SLOT);
    const another = (ownerEntityId, role, roleLabel) => customization.draftBookingSlot(resources, customization.bookingOwnerTargets(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId,
            resourceEntityId: exports.EQUIPMENT,
            role,
            roleLabel,
            fulfilment: 'tracked',
            maxBackdateDays: options.maxBackdateDays ?? 2,
        },
    }, [resource]);
    return [
        resource,
        slot,
        ...(options.handBuilt ? [another(exports.JOB, 'equipment', 'Equipment')] : []),
        ...(options.attachment
            ? [another(role_binding_fixture_js_1.AGREEMENT, 'attachment', 'Attachment')]
            : []),
        ...(options.pause ? [(0, booking_slot_pause_js_1.slotPauseMember)(exports.POSSESSION_SLOT, true)] : []),
        ...(options.stops
            ? [
                (0, booking_slot_stop_js_1.slotStopMember)(exports.POSSESSION_SLOT, true),
                (0, booking_slot_moments_js_1.slotMomentsMember)(exports.POSSESSION_SLOT, true),
            ]
            : []),
    ];
}
/** LINKED-STEP-S2: the pickup's record type, link, lifecycle and step. */
exports.PICKUP = `${role_binding_fixture_js_1.NS}:entity.custom_pickup`;
exports.PICKUP_COMPLETE = (0, role_binding_fixture_js_1.operation)('pickup_action_complete');
const pickupPatches = () => [
    {
        kind: 'addRecordType',
        label: 'Pickup',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: exports.PICKUP, label: 'Agreement', target: AGREEMENT_ID },
    {
        kind: 'declareLifecycle',
        entity: exports.PICKUP,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    {
        kind: 'addLinkedStep',
        entity: exports.PICKUP,
        action: 'Complete',
        link: `${role_binding_fixture_js_1.NS}:relation.custom_pickup_agreement`,
        operation: (0, exports.possessionOperation)('return'),
    },
];
exports.pickupPatches = pickupPatches;
const AGREEMENT_ID = `${role_binding_fixture_js_1.NS}:entity.custom_agreement`;
/** BOOKED-STOCK-1: the engine's exchange, cloned from the role's hand-over. */
exports.EXCHANGE = (0, role_binding_fixture_js_1.operation)('agreement_equipment_exchange');
function addExchangeOperation(authored) {
    const operations = authored.operations;
    const start = operations.find((o) => o.operationId === (0, role_binding_fixture_js_1.operation)('agreement_equipment_start'));
    strict_1.default.ok(start, 'missing the hand-over');
    operations.push({
        ...start,
        operationId: exports.EXCHANGE,
        label: 'Exchange equipment',
        booking: { ...start.booking, operation: 'swap' },
    });
}
/** The hand-built kit Hold and recordExisting, cloned from the members' own
 * operations (the dispatch-definition precedent). */
function addHandBuiltOperations(authored) {
    const operations = authored.operations;
    const find = (id) => {
        const found = operations.find((o) => o.operationId === id);
        strict_1.default.ok(found, 'missing operation ' + id);
        return found;
    };
    const jobHold = find((0, role_binding_fixture_js_1.operation)('job_equipment_hold'));
    const agreementHold = find((0, role_binding_fixture_js_1.operation)('agreement_equipment_hold'));
    const start = find((0, role_binding_fixture_js_1.operation)('agreement_equipment_start'));
    operations.push({
        ...jobHold,
        operationId: exports.KIT_HOLD,
        label: 'Hold equipment for the job',
        booking: {
            ...jobHold.booking,
            bindingVersion: 'booking.kit/v1',
            memberOperations: [jobHold.operationId, agreementHold.operationId],
        },
    }, {
        ...start,
        operationId: exports.RECORD_EXISTING,
        label: 'Record existing equipment use',
        permission: ref('permissionReference', start.booking.stewardPermission),
        booking: { ...start.booking, operation: 'recordExisting' },
    });
}
/** RUNNING-CHARGE-2: the agreement list's surface and its charge view. */
exports.AGREEMENT_LIST = `${role_binding_fixture_js_1.NS}:surface.custom_agreement_list`;
exports.CHARGE_VIEW = `${role_binding_fixture_js_1.NS}:list_view.custom_custom_agreement_list_charges`;
/** The saveListView that shows each agreement's charge so far. */
function chargeSoFarView(authored) {
    const list = customization
        .customizationTargets(authored)
        .lists.find((candidate) => candidate.surfaceId === exports.AGREEMENT_LIST);
    strict_1.default.ok(list?.savedView, 'the agreement list takes a saved view');
    return {
        kind: 'saveListView',
        surface: exports.AGREEMENT_LIST,
        label: 'Charges',
        columns: list.savedView.columns.flatMap(({ columnId, extra }) => extra ? [] : [columnId]),
        sort: [],
        filters: [],
        chargeSoFar: true,
    };
}
/** The bindRatePlan member that binds the weekly plan as this fixture does. */
function bindRatePlanMember(options = {}) {
    return {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        plan: { id: exports.WEEKLY_PLAN, version: '1' },
        billedType: `${role_binding_fixture_js_1.NS}:entity.custom_agreement`,
        roles: {
            customer: role_binding_fixture_js_1.headerInterval.customerFieldId,
            currency: role_binding_fixture_js_1.headerInterval.currencyFieldId,
            start: role_binding_fixture_js_1.headerInterval.startFieldId,
            end: role_binding_fixture_js_1.headerInterval.endFieldId,
            zone: role_binding_fixture_js_1.ZONE,
        },
        source: options.possession
            ? {
                kind: 'bookingPossession',
                slotId: exports.POSSESSION_SLOT,
                ...(options.possession.earlyReturn && {
                    earlyReturn: options.possession.earlyReturn,
                }),
            }
            : { kind: 'agreedInterval' },
        timing: {
            time: {
                when: options.posting || options.possession ? 'arrears' : 'advance',
            },
        },
        drafts: {
            documentType: open_item_fixture_js_1.NOTE,
            ...(options.lines && { lines: options.lines }),
        },
    };
}
/** PAUSE-RENT-1: the readings an agreement has room for, each a figure and the
 * moment it was taken. */
exports.METER_READINGS = [1, 2, 3, 4, 5].map((n) => ({
    readingFieldId: `${role_binding_fixture_js_1.NS}:field.custom_agreement_hours_${String(n)}`,
    instantFieldId: `${role_binding_fixture_js_1.NS}:field.custom_agreement_hours_${String(n)}_at`,
}));
const meterFieldPatches = () => exports.METER_READINGS.flatMap((_, n) => [
    { label: '', type: 'quantity', unit: 'h', scale: 1 },
    { label: ' at', type: 'date' },
].map(({ label, ...type }) => ({
    kind: 'addField',
    entity: role_binding_fixture_js_1.AGREEMENT,
    field: { label: `Hours ${String(n + 1)}${label}`, ...type },
    screens: 'record',
})));
/** The weekly plan with a meter beside its time, as an authored release has
 * it: no Customize member binds readings yet. */
function addMeter(authored) {
    const plan = authored.billingPlans.find((p) => p.id === exports.WEEKLY_PLAN);
    const fieldOf = (id) => authored.fields.find((f) => f.fieldId === id);
    const unit = fieldOf(exports.METER_READINGS[0].readingFieldId).fieldType.baseUnit
        .targetId;
    // The moment of a reading is a stored instant, which no Customize field is.
    const instant = fieldOf(`${role_binding_fixture_js_1.NS}:field.inventory_movement_effective_at`);
    for (const { instantFieldId } of exports.METER_READINGS)
        fieldOf(instantFieldId).fieldType = structuredClone(instant.fieldType);
    plan.slots.push({ kind: 'money', id: 'hourly', currency: 'CAD', scale: 2 }, { kind: 'quantity', id: 'included', unit, scale: 1 });
    plan.components.push({
        id: 'hours',
        kind: 'meter',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        streamId: 'hours',
        unit,
        overageRate: 'hourly',
        allowanceProration: 'none',
        allowanceBasis: { kind: 'perCycle', quantity: 'included' },
    });
    plan.bindings.meterReadings = [
        { streamId: 'hours', unit, readings: exports.METER_READINGS },
    ];
}
function billingDraftsAuthored(options = {}) {
    const opened = (0, open_item_fixture_js_1.openItemAuthored)({
        extraPatches: agreementPatches(options.waiver ?? false, options.possession !== undefined, options.possession?.handBuilt ?? false, options.atEnd ?? false, options.possession?.meter ?? false, options.terms),
        ...(options.tax && { tax: options.tax }),
        ...(options.taxRules && { taxRules: true }),
        ...(options.posting && { posting: true }),
    });
    let authored = opened.authored;
    let bindings = [...opened.bindings];
    if (options.possession) {
        const slotted = customization.applyCustomizationPatches(authored, possessionSlotPatches(authored, options.possession).map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(slotted.status === 'applied', JSON.stringify(slotted));
        authored = slotted.authored;
        bindings = [...slotted.permissionBindings];
    }
    if (options.unbound)
        return withPostingMap(authored, bindings, options);
    if (options.member ||
        options.possession ||
        options.fees ||
        options.chargeColumn) {
        const bound = customization.applyCustomizationPatches(authored, [
            customization.CustomizationPatchSchema.parse(bindRatePlanMember(options)),
            ...(options.fees
                ? [
                    {
                        kind: 'addRatePlanVersion',
                        schemaVersion: 'v6',
                        ratePlan: exports.feesPlan,
                    },
                    bindFeesMember(options),
                ]
                : []).map((patch) => customization.CustomizationPatchSchema.parse(patch)),
            ...(options.chargeColumn ? [chargeSoFarView(authored)] : []).map((patch) => customization.CustomizationPatchSchema.parse(patch)),
            ...(options.possession?.pickup ? (0, exports.pickupPatches)() : []).map((patch) => customization.CustomizationPatchSchema.parse(patch)),
        ]);
        strict_1.default.ok(bound.status === 'applied', JSON.stringify(bound));
        bindings = [...bound.permissionBindings];
        if (options.possession?.handBuilt)
            addHandBuiltOperations(bound.authored);
        if (options.possession?.exchange)
            addExchangeOperation(bound.authored);
        if (options.possession?.meter)
            addMeter(bound.authored);
        return withPostingMap(bound.authored, bindings, options);
    }
    (0, role_binding_fixture_js_1.bindPlan)(authored, bindings, exports.WEEKLY_PLAN, 'agreement', role_binding_fixture_js_1.headerInterval);
    // The supplier writes the fee note's company, account, currency and state,
    // and a line's parent and amount (and its tax code on a taxed type). Every
    // other field of a Customize-built invoice is already optional except its
    // name and its lines' line number, which the binding relaxes (design §1.1).
    for (const entry of authored.fields)
        if ([(0, open_item_fixture_js_1.note)('name'), (0, open_item_fixture_js_1.line)('line_number')].includes(entry.fieldId) &&
            entry.presence === 'required')
            entry.presence = 'optional';
    // Generate: a dedicated create grant on the fee note, reading back the quote.
    const create = authored.permissions.find((p) => p.permissionId === permission('fee_note_create'));
    strict_1.default.ok(create, 'missing the fee note create permission');
    const generateP = permission('agreement_billing_generate');
    authored.permissions.push({ ...create, permissionId: generateP });
    bindings.push({ action: 'create', permissionId: generateP, resource: open_item_fixture_js_1.NOTE });
    const update = authored.operations.find((o) => o.operationId === (0, role_binding_fixture_js_1.operation)('agreement_update'));
    strict_1.default.ok(update, 'missing the agreement update operation');
    authored.operations.push({
        ...update,
        operationId: exports.GENERATE,
        label: 'Generate charges',
        tier: 'o1',
        confirmation: 'humanRequired',
        permission: ref('permissionReference', generateP),
        readBack: ref('queryReference', (0, role_binding_fixture_js_1.query)('agreement_billing_quote')),
        effect: {
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
            capability: ref('capabilityReference', billing_js_1.BILLING_GENERATE_CAPABILITY),
        },
    });
    delete authored.operations.at(-1).precondition;
    // The agreement page's Generate charges Task (fix round 1): one step bound
    // to the record and its revision, so the owner can put it on the command
    // bar as a pop-up action.
    const page = authored.surfaces.find((s) => s.surfaceId === `${role_binding_fixture_js_1.NS}:surface.custom_agreement_detail`);
    strict_1.default.ok(page?.composition, 'missing the agreement record page');
    page.composition.actions.push({
        actionId: `${role_binding_fixture_js_1.NS}:action.custom_agreement_billing_generate`,
        label: 'Generate charges',
        description: "Draft this Agreement's charges onto a draft Fee note.",
        orderKey: 20,
        conditions: [],
        inputs: [],
        steps: [
            {
                stepId: `${role_binding_fixture_js_1.NS}:step.custom_agreement_billing_generate`,
                operation: ref('operationReference', exports.GENERATE),
                bindings: [
                    {
                        path: ['recordId'],
                        value: { source: 'record', field: 'recordId' },
                    },
                    {
                        path: ['expectedRevision'],
                        value: { source: 'record', field: 'revision' },
                    },
                ],
            },
        ],
    });
    authored.capabilityRequirements.push({
        capabilityId: billing_js_1.BILLING_GENERATE_CAPABILITY,
        capabilityVersion: 1,
        declaredEffects: ['recordMutation'],
        kind: 'capabilityRequirement',
        requiredProjections: [
            'storage',
            'policy',
            'query',
            'operation',
            'surface',
            'agent',
            'reporting',
            'verification',
        ],
        schemaVersion: 'v6',
        supportStatus: 'supported',
    });
    const plan = authored.billingPlans.find((p) => p.id === exports.WEEKLY_PLAN);
    // Advance time needs its interval source, so it is declared with the
    // binding (the patch validates the plan alone).
    plan.components[0].timing = { when: options.posting ? 'arrears' : 'advance' };
    plan.bindings = {
        ...plan.bindings,
        arrearsSource: { kind: 'agreedInterval' },
        drafts: {
            generateOperationId: exports.GENERATE,
            documentEntityId: open_item_fixture_js_1.NOTE,
            ...(options.lines && { lines: options.lines }),
        },
    };
    if (options.booking)
        addBooking(authored, bindings, plan, update, options.booking);
    return withPostingMap(authored, bindings, options);
}
/** The posted fixture's ledger map operation (outside the binding). */
function withPostingMap(authored, bindings, options) {
    if (options.tax && options.posting) {
        const base = authored.operations.find((op) => op.operationId.endsWith(':operation.bookkeeping_account_put'));
        strict_1.default.ok(base);
        const capability = 'northstar.ledger:capability.ledger_map_put';
        authored.capabilityRequirements.push({
            ...authored.capabilityRequirements.find((c) => c.capabilityId === base.effect.capability.targetId),
            capabilityId: capability,
        });
        authored.operations.push({
            ...base,
            operationId: role_binding_fixture_js_1.NS + ':operation.bookkeeping_map_put',
            label: 'Bind account',
            effect: {
                ...base.effect,
                capability: ref('capabilityReference', capability),
            },
        });
    }
    return { authored, bindings };
}
/** The installable compiled application for the fixture package. */
function billingDraftsApplication(options = {}, previous) {
    const bootstrap = previous?.bootstrap ??
        (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).bootstrap;
    const { authored, bindings } = billingDraftsAuthored(options);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings, previous?.application.compiled ?? bootstrap.compiled);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        applications: [
            ...(previous?.applications.map(customization.serializeRelease) ?? []),
            customization.serializeRelease({
                compiled,
                normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
                    ...authored,
                    package: { ...authored.package, provenance: 'firstParty' },
                }))),
            }),
        ],
        bootstrap: customization.serializeRelease(bootstrap),
    };
}
exports.USAGE_QUERY = (0, role_binding_fixture_js_1.query)('agreement_billing_usage');
exports.TRACKED_SLOT = `${role_binding_fixture_js_1.NS}:slot.custom_agreement_equipment`;
const bookingOperation = (verb) => (0, role_binding_fixture_js_1.operation)(`agreement_${verb}_service`);
exports.bookingOperation = bookingOperation;
/**
 * The agreement as a tracked Booking slot, declared as data the way the
 * billing-terms fixture does for a sales order: a usage query over the owner
 * query, the four lifecycle operations, and the plan's evidence source.
 */
function addBooking(authored, bindings, plan, update, booking) {
    const get = authored.queries.find((q) => q.queryId === (0, role_binding_fixture_js_1.query)('agreement_get'));
    const readPermission = authored.permissions.find((p) => p.permissionId === get.permission.targetId);
    const usageP = permission('agreement_read_service_usage');
    const stewardP = permission('agreement_service_booking_steward');
    authored.permissions.push({ ...readPermission, permissionId: usageP }, {
        ...updatePermission(authored, update),
        permissionId: stewardP,
        action: 'transition',
    });
    bindings.push({ action: 'read', permissionId: usageP, resource: role_binding_fixture_js_1.AGREEMENT }, { action: 'transition', permissionId: stewardP, resource: role_binding_fixture_js_1.AGREEMENT });
    authored.queries.push({
        ...get,
        tier: 'q2',
        queryId: exports.USAGE_QUERY,
        permission: ref('permissionReference', usageP),
        selections: get.selections.map((s, i) => ({
            ...s,
            selectionId: `${role_binding_fixture_js_1.NS}:selection.custom_agreement_service_usage_${String(i)}`,
        })),
        readModel: {
            capability: ref('capabilityReference', booking_js_1.BOOKING_USAGE_CAPABILITY),
            binding: booking_js_1.BOOKING_USAGE_BINDING,
            queries: { owner: ref('queryReference', get.queryId) },
            resultFields: { usage: `${role_binding_fixture_js_1.NS}:metric.custom_agreement_service_usage` },
        },
    });
    const hold = {
        ...update,
        operationId: (0, exports.bookingOperation)('hold'),
        tier: 'o1',
        readBack: ref('queryReference', get.queryId),
        precondition: {
            kind: 'booleanPredicate',
            schemaVersion: 'v6',
            value: true,
        },
        effect: {
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
            capability: ref('capabilityReference', booking_js_1.BOOKING_CAPABILITY),
        },
        booking: {
            bindingVersion: 'booking.commitment/v1',
            declarationRevision: `${role_binding_fixture_js_1.NS}:revision.custom_agreement_service`,
            slotRevision: `${role_binding_fixture_js_1.NS}:revision.custom_agreement_equipment`,
            slotId: exports.TRACKED_SLOT,
            ownerEntity: role_binding_fixture_js_1.AGREEMENT,
            resourceEntity: role_binding_fixture_js_1.AGREEMENT,
            resourceReadPermission: readPermission.permissionId,
            ownerReadPermission: readPermission.permissionId,
            operation: 'hold',
            kind: 'unit',
            fulfilmentMode: 'tracked',
            unit: plan.serviceUnit,
            scale: 0,
            maxBackdateDays: 30,
            holdSeconds: 900,
        },
    };
    authored.operations.push(hold);
    for (const verb of ['confirm', 'start', 'return', 'correctActuals'])
        authored.operations.push({
            ...hold,
            operationId: (0, exports.bookingOperation)(verb === 'correctActuals' ? 'correct_actuals' : verb),
            confirmation: 'humanRequired',
            ...(verb === 'correctActuals' && {
                permission: ref('permissionReference', stewardP),
            }),
            booking: {
                ...hold.booking,
                operation: verb,
                ...(verb === 'confirm'
                    ? {}
                    : {
                        bindingVersion: 'booking.fulfilment/v1',
                        stewardPermission: stewardP,
                        maxCorrectionAgeDays: 90,
                    }),
            },
        });
    for (const [capabilityId, effect] of [
        [booking_js_1.BOOKING_USAGE_CAPABILITY, 'read'],
        [booking_js_1.BOOKING_CAPABILITY, 'appendFact'],
    ])
        authored.capabilityRequirements.push({
            ...authored.capabilityRequirements[0],
            capabilityId,
            declaredEffects: [effect],
        });
    if (booking.shape === 'daily') {
        plan.schedule = { kind: 'fixedDays', days: 1 };
        plan.components = [
            {
                id: 'rent',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                amount: 'daily',
                timing: { when: 'advance' },
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'fixedDays', days: 1 },
                    fixedFeeDuringPause: 'continue',
                },
            },
        ];
    }
    plan.bindings = {
        ...plan.bindings,
        arrearsSource: {
            kind: 'evidenceQuery',
            queryId: exports.USAGE_QUERY,
            protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
            subjectId: exports.TRACKED_SLOT,
            ...(booking.earlyReturn && { earlyReturn: booking.earlyReturn }),
        },
    };
}
const updatePermission = (authored, update) => authored.permissions.find((p) => p.permissionId === update.permission.targetId);

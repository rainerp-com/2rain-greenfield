"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEPS = exports.booking = exports.stateFieldOf = exports.viewFilter = exports.linkPurpose = exports.linkBase = exports.orderColumn = exports.orderList = exports.invoiceState = exports.listed = exports.listedGeneration = exports.listedBinding = exports.bindOrder = exports.ratePlan = exports.record = exports.textName = exports.money = exports.acknowledgement = exports.tip = exports.base = exports.authoredPath = exports.PARTY = exports.rel = exports.fld = exports.ent = exports.NS = void 0;
/**
 * The steps of `rental-customize-discovery.test.ts`, moved here unchanged so
 * test/postgres/combined-business-*.test.ts can compose them (COMBINED-BUSINESS-1).
 * The record and its assertions stay in that test file.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const time_clock_js_1 = require("../../packages/customization/src/time-clock.js");
const work_log_js_1 = require("../../packages/customization/src/work-log.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
const ent = (local) => `${exports.NS}:entity.custom_${local}`;
exports.ent = ent;
const fld = (local) => `${exports.NS}:field.custom_${local}`;
exports.fld = fld;
const rel = (local) => `${exports.NS}:relation.custom_${local}`;
exports.rel = rel;
exports.PARTY = `${exports.NS}:entity.party`;
exports.authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
exports.base = JSON.parse((0, node_fs_1.readFileSync)(exports.authoredPath, 'utf8'));
exports.tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
exports.acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(exports.authoredPath, 'northstar.app:package.application');
exports.money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
exports.textName = {
    label: 'Name',
    type: 'text',
    required: true,
};
const record = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [exports.textName, ...fields],
});
exports.record = record;
exports.ratePlan = {
    schemaVersion: 'v6',
    id: 'unit-rental',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'unit',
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
// BILLING-BINDINGS 1a: the plan billed on the order's customer, currency and
// agreed start and end (the interval source; booking possession is S17).
const bindOrder = (extra = {}) => ({
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: 'unit-rental', version: '1' },
    billedType: (0, exports.ent)('rental_order'),
    roles: {
        customer: (0, exports.rel)('rental_order_customer'),
        currency: (0, exports.fld)('rental_order_currency'),
        start: (0, exports.fld)('rental_order_start'),
        end: (0, exports.fld)('rental_order_end'),
        zone: 'America/Edmonton',
    },
    source: { kind: 'agreedInterval' },
    ...extra,
});
exports.bindOrder = bindOrder;
/** CUSTOMIZE-FORMS-1: the binding drafted from the listed catalog, byte-equal to the typed one. */
const listedBinding = (a, typed) => {
    const choice = { ...typed };
    delete choice.schemaVersion;
    // Worked out from the booking limit (S13b), never typed.
    delete choice.stages;
    const drafted = (0, index_js_2.draftRatePlanBinding)((0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(a))
        .ratePlanBindings, choice);
    strict_1.default.equal(JSON.stringify(drafted), JSON.stringify(typed));
    return drafted;
};
exports.listedBinding = listedBinding;
/** CUSTOMIZE-FORMS-2: the button drafted from the listed catalog, byte-equal to the typed one. */
const listedGeneration = (a, typed) => {
    const target = typed.target;
    const drafted = (0, index_js_2.draftDocumentGeneration)((0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(a))
        .documentGenerations ?? [], {
        kind: 'declareDocumentGeneration',
        label: typed.label,
        raiseFrom: typed.source,
        creates: target.entity,
        backLink: target.backLink,
        copy: target.header,
    });
    strict_1.default.equal(JSON.stringify(drafted), JSON.stringify(index_js_2.CustomizationPatchSchema.parse(typed)));
    return drafted;
};
exports.listedGeneration = listedGeneration;
/** CUSTOMIZE-FORMS-1: a line-stock or linked-step member drafted from the listed catalog, byte-equal to the typed one. */
const listed = (a, typed) => {
    const targets = (0, index_js_2.customizationTargets)(a);
    const drafted = typed.kind === 'addLinkedStep'
        ? (0, index_js_2.draftLinkedStep)(targets.linkedSteps ?? [], typed)
        : (0, index_js_2.draftLineStock)(targets.lineStock ?? [], {
            kind: typed.kind,
            lineTable: typed.lines,
            noun: typed.noun,
            item: typed.item,
            quantity: typed.quantity,
            location: typed.location,
        });
    strict_1.default.equal(JSON.stringify(drafted), JSON.stringify(typed));
    return drafted;
};
exports.listed = listed;
const invoiceState = (s) => `${exports.NS}:state.custom_invoice_${s}`;
exports.invoiceState = invoiceState;
exports.orderList = `${exports.NS}:surface.custom_rental_order_list`;
const orderColumn = (s) => `${exports.NS}:list_column.custom_rental_order_list_${s}`;
exports.orderColumn = orderColumn;
exports.linkBase = {
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `${exports.NS}:customer_link.custom_quote`,
    label: 'Quote',
    entityId: (0, exports.ent)('rental_order'),
    contactRelationId: (0, exports.rel)('rental_order_customer'),
    maximumLifetimeHours: 24,
};
exports.linkPurpose = {
    templateId: `${exports.NS}:template.custom_rental_quote`,
    revisionId: `${exports.NS}:revision.custom_rental_quote_1`,
    disclosedFieldIds: [(0, exports.fld)('rental_order_name')],
    includeCompanyName: true,
};
const viewFilter = (label, filters) => ({
    kind: 'saveListView',
    surface: exports.orderList,
    label,
    columns: [
        (0, exports.orderColumn)('name'),
        (0, exports.orderColumn)('custom_rental_order_start'),
        `${exports.NS}:column.custom_rental_order-status`,
    ],
    sort: [],
    filters,
});
exports.viewFilter = viewFilter;
/** The rental order's lifecycle state field (derived from its state machine). */
const stateFieldOf = (a) => {
    const machine = a.stateMachines.find((m) => m.entity.targetId === (0, exports.ent)('rental_order'));
    return `${exports.NS}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
};
exports.stateFieldOf = stateFieldOf;
const booking = (resource, member) => (a) => (0, index_js_2.draftBookingClass)((0, index_js_2.customizationTargets)(a).bookingClasses, {
    kind: 'declareBookingClass',
    bookingClass: {
        action: 'declare',
        resource: { entityId: resource },
        member: { entityId: member },
        owner: { entityId: (0, exports.ent)('rental_order') },
    },
});
exports.booking = booking;
// prettier-ignore
exports.STEPS = [
    // ---- 1. Customer (party), site and contact -----------------------------
    { id: 'S01 customer billing terms (party field)', kind: 'addField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addField', entity: exports.PARTY, field: { label: 'Billing terms', type: 'text' } }) },
    { id: 'S02 customer address (party)', kind: 'addAddressField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addAddressField', schemaVersion: 'v6', entity: exports.PARTY, fieldId: (0, exports.fld)('party_billing_address'), label: 'Billing address', required: false }) },
    { id: 'S03 site record type with its customer, contact and address, created together', kind: 'addRecordType + addLink + addAddressField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addRecordType', label: 'Site', companyOwnership: 'tenantShared', fields: [exports.textName, { label: 'Access notes', type: 'longText' }] },
                { kind: 'addLink', entity: (0, exports.ent)('site'), label: 'Customer', target: exports.PARTY, required: true },
                { kind: 'addLink', entity: (0, exports.ent)('site'), label: 'Site contact', target: exports.PARTY, required: false },
                { kind: 'addAddressField', schemaVersion: 'v6', entity: (0, exports.ent)('site'), fieldId: (0, exports.fld)('site_address'), label: 'Address', required: false },
            ] }) },
    { id: 'S04 a link added to a record type that is already published (owner forgot one)', kind: 'addLink', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addLink', entity: (0, exports.ent)('site'), label: 'Billing contact', target: exports.PARTY, required: false }) },
    // ---- 2. Equipment, truck, technician ------------------------------------
    { id: 'S05 equipment type, equipment unit, truck, crew', kind: 'addRecordType', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Equipment type', []),
                (0, exports.record)('Equipment', [{ label: 'Serial', type: 'text' }, { label: 'Status', type: 'choice', required: true, options: ['Ready', 'Out', 'Down'] }]),
                (0, exports.record)('Truck', [{ label: 'Plate', type: 'text' }]),
                (0, exports.record)('Crew', []),
                { kind: 'addLink', entity: (0, exports.ent)('equipment'), label: 'Equipment type', target: (0, exports.ent)('equipment_type'), required: false },
            ] }) },
    // ---- 3. Rental order / job ----------------------------------------------
    { id: 'S07 rental order record type (+ requested start/end)', kind: 'addRecordType + addDateTimeField + addLink', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Rental order', [
                    { label: 'Currency', type: 'currency', required: true },
                    { label: 'Delivery notes', type: 'longText' },
                    { label: 'Deposit', ...exports.money },
                ]),
                { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: (0, exports.ent)('rental_order') }, fieldId: (0, exports.fld)('rental_order_start'), label: 'Start', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
                { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: (0, exports.ent)('rental_order') }, fieldId: (0, exports.fld)('rental_order_end'), label: 'End', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
                { kind: 'addLink', entity: (0, exports.ent)('rental_order'), label: 'Customer', target: exports.PARTY, required: true, recipientScope: 'tenantShared' },
                { kind: 'addLink', entity: (0, exports.ent)('rental_order'), label: 'Site', target: (0, exports.ent)('site'), required: false },
                { kind: 'addLink', entity: (0, exports.ent)('rental_order'), label: 'Technician', target: exports.PARTY, required: false },
            ] }) },
    { id: 'S08 lifecycle Quote -> Sent -> Accepted / Declined -> Reserved -> Out -> Returned -> Invoiced', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareLifecycle', entity: (0, exports.ent)('rental_order'), initial: 'Quote',
            states: ['Quote', 'Sent', 'Accepted', 'Declined', 'Reserved', 'Out', 'Returned', 'Invoiced'].map((label) => ({ label })),
            transitions: [['Approve', 'Quote', 'Sent'], ['Accept', 'Sent', 'Accepted'], ['Decline', 'Sent', 'Declined'], ['Reserve', 'Accepted', 'Reserved'], ['Send out', 'Reserved', 'Out'], ['Return', 'Out', 'Returned'], ['Invoice', 'Returned', 'Invoiced']].map(([label, from, to]) => ({ label, from, to })) }) },
    { id: 'S09 order lines', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addLineTable', entity: (0, exports.ent)('rental_order'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Quantity', type: 'number' }] }) },
    { id: 'S10 staff approval of the quote', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'requireApproval', entity: (0, exports.ent)('rental_order'), action: 'Approve' }) },
    // ---- 4. Booking ----------------------------------------------------------
    { id: 'S11 equipment units as a bookable class for the order', kind: 'declareBookingClass', drafter: true, expect: 'accepted', text: '',
        build: (0, exports.booking)((0, exports.ent)('equipment_type'), (0, exports.ent)('equipment')) },
    { id: 'S12 technicians (party Worker) as a bookable class', kind: 'declareBookingClass', drafter: true, expect: 'accepted', text: '',
        build: (0, exports.booking)((0, exports.ent)('crew'), exports.PARTY) },
    // BOOKING-SLOT-2: the rental order books one unit, tracked (hand-over and
    // return), and a unit marked Down cannot be held through it. A block offers
    // only a required choice field, so Status is required in S06.
    { id: 'S12b a unit marked Down cannot be booked (declareResourceBlock on the equipment) - BOOKING-SLOT-2', kind: 'declareResourceBlock (with declareBookableResource + declareBookingSlot tracked)', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const targets = (0, index_js_2.customizationTargets)(a);
            const resource = (0, index_js_2.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: (0, exports.ent)('equipment') } });
            const slot = (0, index_js_2.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: (0, exports.ent)('rental_order'), resourceEntityId: (0, exports.ent)('equipment'), role: 'unit', roleLabel: 'Unit', fulfilment: 'tracked', maxBackdateDays: 1 } }, [resource]);
            const withSlot = structuredClone(a);
            for (const [patch, previous] of [[resource, []], [slot, [resource]]])
                strict_1.default.equal((0, apply_js_1.applyOne)(withSlot, patch, previous), null);
            const block = (0, index_js_2.draftResourceBlock)((0, index_js_2.customizationTargets)(withSlot).bookingRules, { kind: 'declareResourceBlock', resourceBlock: { action: 'declare', resourceEntity: (0, exports.ent)('equipment'), fieldId: (0, exports.fld)('equipment_status'), values: [`${exports.NS}:option.custom_equipment_status_down`] } });
            return { kind: 'changeSet', patches: [resource, slot, block] };
        } },
    { id: 'S13 named-unit booking slot (unit / truck / technician diaries) - BOOKING-SLOT-1', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const targets = (0, index_js_2.customizationTargets)(a);
            const resource = (0, index_js_2.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: (0, exports.ent)('truck') } });
            const slot = (0, index_js_2.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: (0, exports.ent)('rental_order'), resourceEntityId: (0, exports.ent)('truck'), role: 'truck', roleLabel: 'Truck' } }, [resource]);
            return { kind: 'changeSet', patches: [resource, slot] };
        } },
    // BOOKING-SLOT-UI-3 (owner rule 2026-12-06): the business decides when booking
    // happens; a rental books only at contract (the signed order is Reserved),
    // never at quote. Hold, Confirm and Change hours of every role the order
    // books (the Unit, the Truck, and the Equipment type and Crew class roles:
    // fix round 1) are limited to Reserved; Cancel is always allowed.
    { id: 'S13b rental books only at contract: Unit, Truck and the class roles limited to Reserved (limitBookingStates) - BOOKING-SLOT-UI-3', kind: 'limitBookingStates', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const offers = (0, index_js_2.customizationTargets)(a).bookingStates.filter((t) => t.ownerEntity === (0, exports.ent)('rental_order'));
            strict_1.default.deepEqual(offers.map((t) => t.roleLabel).sort(), ['Crew', 'Equipment type', 'Truck', 'Unit']);
            const limit = (slotId) => (0, index_js_2.draftBookingStates)(offers, { kind: 'limitBookingStates', bookingStates: { action: 'limit', slotId, states: ['Reserved'] } })[0];
            return { kind: 'changeSet', patches: offers.map((t) => limit(t.slotId)) };
        } },
    // X17-S4b1: a set of scheduled roles is accepted (the order's truck and a
    // second, escort truck, with the calendar that shows them); the tracked
    // Unit cannot join a set (owner ruling, H18). A probe: S31 builds its own.
    { id: 'S14 exact set X17: scheduled roles together (truck + escort truck); a tracked unit refused - X17-S4B1', kind: 'declareBookingSet (with declareBookingSlot + addCalendarResourceRowsRevision)', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a, chain) => {
            const targets = (0, index_js_2.customizationTargets)(a);
            const escort = (0, index_js_2.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: (0, exports.ent)('rental_order'), resourceEntityId: (0, exports.ent)('truck'), role: 'escort', roleLabel: 'Escort truck' } });
            const slot = (role) => `${exports.NS}:slot.custom_rental_order_${role}`;
            const after = (patches) => {
                const r = (0, index_js_2.applyCustomizationPatches)(exports.base, [...chain, ...patches]);
                strict_1.default.equal(r.status, 'applied', JSON.stringify(r).slice(0, 300));
                return r.authored;
            };
            const rows = (0, index_js_2.draftResourceRowsRevision)(after([escort]), { kind: 'addCalendarResourceRowsRevision', label: 'Truck day', entity: (0, exports.ent)('rental_order'), slotIds: [slot('truck'), slot('escort')] });
            const viewed = after([escort, rows]);
            strict_1.default.throws(() => (0, index_js_2.draftBookingSet)(viewed, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: (0, exports.ent)('rental_order'), setKey: 'kit', setLabel: 'Kit', slotIds: [slot('unit'), slot('truck')] } }), /A booking set can include only scheduled roles for now; Unit is handed over and returned, so book it on its own\./u);
            const set = (0, index_js_2.draftBookingSet)(viewed, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: (0, exports.ent)('rental_order'), setKey: 'trucks', setLabel: 'Trucks', slotIds: [slot('truck'), slot('escort')] } });
            return { kind: 'changeSet', patches: [escort, rows, set] };
        } },
    { id: 'S15 link a worker account to the technician (X6 staff link)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declareStaffLink".',
        build: () => ({ kind: 'declareStaffLink', target: exports.PARTY }) },
    // ---- 5. Pricing, billing, receivable ------------------------------------
    { id: 'S16 rate plan (structure only)', kind: 'addRatePlanVersion', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: exports.ratePlan }) },
    // BILLING-BINDINGS 1b: the plan bills the tracked Unit role S12b declared,
    // from the hand-over to its return (one booking per order). Not
    // kept: S18 and S22 bind the interval plan on the same record type (R3).
    { id: 'S17 rate plan billed from booking possession (bindRatePlan bookingPossession on the tracked Unit role) - BILLING-BINDINGS 1b', kind: 'bindRatePlan (bookingPossession, with addRatePlanVersion)', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: { ...exports.ratePlan, id: 'unit-possession', serviceUnit: 'each' } },
                (0, exports.bindOrder)({ plan: { id: 'unit-possession', version: '1' }, source: { kind: 'bookingPossession', slotId: `${exports.NS}:slot.custom_rental_order_unit` } }),
            ] }) },
    // CUSTOMIZE-FORMS-1: S18 and S22 are drafted from the shared catalog (the
    // screen form and the AI drafter), not typed: the same bytes as bindOrder.
    { id: 'S18 quote of the rate plan over the agreed start and end (bindRatePlan, quote only)', kind: 'bindRatePlan', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a) => (0, exports.listedBinding)(a, (0, exports.bindOrder)()) },
    { id: 'S19 invoice record type, lines, customer link, lifecycle', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Invoice', [
                    { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' },
                    ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...exports.money })),
                ]),
                { kind: 'declareLifecycle', entity: (0, exports.ent)('invoice'), initial: 'Draft', states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })), transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }, { label: 'Void', from: 'Open', to: 'Void' }] },
                { kind: 'addLineTable', entity: (0, exports.ent)('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...exports.money }] },
                { kind: 'addLink', entity: (0, exports.ent)('invoice'), label: 'Customer', target: exports.PARTY, required: true },
            ] }) },
    { id: 'S20 invoice is a receivable open item', kind: 'declareOpenItem', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareOpenItem', entity: (0, exports.ent)('invoice'), direction: 'receivable', side: 'debit', counterparty: (0, exports.rel)('invoice_customer'), currencyField: (0, exports.fld)('invoice_currency'), numberField: (0, exports.fld)('invoice_number'), documentDateField: (0, exports.fld)('invoice_document_date'), subtotalField: (0, exports.fld)('invoice_subtotal'), totalField: (0, exports.fld)('invoice_total'), appliedField: (0, exports.fld)('invoice_applied'), balanceField: (0, exports.fld)('invoice_balance'), lines: { relation: (0, exports.rel)('invoice_lines_parent'), amountField: (0, exports.fld)('invoice_lines_amount') }, states: { draft: (0, exports.invoiceState)('draft'), open: (0, exports.invoiceState)('open'), partiallySettled: (0, exports.invoiceState)('partially_settled'), settled: (0, exports.invoiceState)('settled'), void: (0, exports.invoiceState)('void') }, issue: `${exports.NS}:transition.custom_invoice_issue`, void: `${exports.NS}:transition.custom_invoice_void`, numbering: { prefix: 'INV' } }) },
    { id: 'S21 open item posts to the ledger', kind: 'declareOpenItemPosting', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareOpenItemPosting', entity: (0, exports.ent)('invoice'), defaultRoleId: 'northstar.ledger:role.revenue', allowedRoleIds: ['northstar.ledger:role.revenue'], lineChoosesAccount: false }) },
    { id: 'S22 "Generate charges" drafting invoice lines from the rate plan (bindRatePlan with drafts)', kind: 'bindRatePlan', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a) => (0, exports.listedBinding)(a, (0, exports.bindOrder)({ drafts: { documentType: (0, exports.ent)('invoice') },
            // BOOKED-STAGES-1: S13b books only when Reserved, so an order is charged there and in the stages after it.
            stages: { stateField: `${exports.NS}:derived_state_field.machine.custom_rental_order`, states: ['reserved', 'out', 'returned', 'invoiced'].map((state) => `${exports.NS}:state.custom_rental_order_${state}`) } })) },
    // ---- 6. Customer links, documents, signature ----------------------------
    { id: 'S23 quote document template', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: exports.linkPurpose.templateId, revisionId: exports.linkPurpose.revisionId, previousRevisionId: null, entityId: (0, exports.ent)('rental_order'), label: 'Rental quote', documentKind: 'quote', headerQueryId: `${exports.NS}:query.custom_rental_order_get`, identityFieldId: (0, exports.fld)('rental_order_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Quote' }, { kind: 'field', label: 'Name', fieldId: (0, exports.fld)('rental_order_name') }], pageNumbers: true }) },
    { id: 'S24 customer view link on the quote', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ ...exports.linkBase, purpose: { kind: 'view', ...exports.linkPurpose } }) },
    { id: 'S25 customer DECIDE link on the quote (approve / decline) - X14 slice 3', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted',
        // WALKTHROUGH-SETUP-1: the customer has its own step (Sent -> Accepted / Declined), no approval block on it.
        text: '',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_quote_decide`, purpose: { kind: 'decide', ...exports.linkPurpose, approveOperationId: `${exports.NS}:operation.custom_rental_order_action_accept`, declineOperationId: `${exports.NS}:operation.custom_rental_order_action_decline` } }) },
    { id: 'S26 upload field + proof-of-delivery categories (staff and customer-visible, S27a)', kind: 'addDocumentField + addUploadCategory', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: (0, exports.ent)('rental_order'), fieldId: (0, exports.fld)('rental_order_pod'), label: 'Proof of delivery', maxCount: 10, required: false, allowedCategoryIds: [`${exports.NS}:category.custom_pod`, `${exports.NS}:category.custom_pod_customer`] },
                { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${exports.NS}:category.custom_pod`, entityId: (0, exports.ent)('rental_order'), fieldId: (0, exports.fld)('rental_order_pod'), label: 'Proof of delivery', contentTypes: ['image/jpeg', 'application/pdf'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: `${exports.NS}:retention.standard`, visibility: 'internal', documentExpiryDate: null },
                { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${exports.NS}:category.custom_pod_customer`, entityId: (0, exports.ent)('rental_order'), fieldId: (0, exports.fld)('rental_order_pod'), label: 'Customer photo', contentTypes: ['image/jpeg'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: `${exports.NS}:retention.standard`, visibility: 'customer', documentExpiryDate: null },
            ] }) },
    { id: 'S27 customer uploads the POD / delivery request through a link - X14 slice 2', kind: 'declareCustomerLink (submitFiles)', drafter: false, registered: true, expect: 'accepted',
        // WALKTHROUGH-SETUP-1: kept; S27a's customer category is already on the field.
        text: '',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_pod_upload`, purpose: { kind: 'submitFiles', fieldId: (0, exports.fld)('rental_order_pod'), categoryIds: [`${exports.NS}:category.custom_pod_customer`] } }) },
    // X14-SIGN-4A1 admits the sign purpose; a sign link still names its signature
    // slot and signer position (the slot itself is declared by SIGN-SLOT-CUSTOMIZE).
    { id: 'S28 sign link with no slot named (a sign link must name its signature slot and signer position)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'invalid',
        text: 'purpose.fieldId: Invalid input: expected string, received undefined | purpose.position: Invalid input: expected number, received undefined',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_contract_sign`, purpose: { kind: 'sign', ...exports.linkPurpose } }) },
    // X14-SIGN-4A1: the slot carries its own consent words (no separate consent member).
    // SIGN-SLOT-CUSTOMIZE-S3: the Customize screen (Ask a contact to sign) and the
    // drafter (addDocumentField with type "signature") build it; S29c is the screen's change.
    { id: 'S29 contract signature slot with its consent words (addDocumentField type signature)', kind: 'addDocumentField (signature)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: (0, exports.ent)('rental_order'), fieldId: (0, exports.fld)('rental_order_contract_signature'), label: 'Customer signature',
            source: { kind: 'template', templateId: exports.linkPurpose.templateId },
            consent: { consentId: `${exports.NS}:consent.custom_rental_order`, revision: 1, locale: 'en-CA', title: 'Rental contract consent', text: 'By typing my name and pressing Sign I agree to the attached rental contract.' },
            order: 'sequential',
            signers: [{ position: 1, roleId: `${exports.NS}:signer.custom_rental_order`, label: 'Customer', party: { kind: 'contact', relationId: (0, exports.rel)('rental_order_customer') }, capacityLabel: 'Authorized representative' }],
            completion: { kind: 'none' } }) },
    { id: 'S29b customer e-signs the contract through a link (declareCustomerLink sign, the screen form offers it once a slot exists)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_contract_sign`, purpose: { kind: 'sign', ...exports.linkPurpose, fieldId: (0, exports.fld)('rental_order_contract_signature'), position: 1 } }) },
    // SIGN-SLOT-CUSTOMIZE-S3: the screen's change, slot and sign link together; the
    // server picks the consent revision (1 on a fresh tenant). A probe: S29 is the kept slot.
    { id: 'S29c a second slot and its sign link from the Customize screen - SIGN-SLOT-CUSTOMIZE-S3', kind: 'addDocumentField (signature) + declareCustomerLink (sign)', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a) => {
            const normalized = (0, index_js_1.normalizeApplicationPackage)(a);
            const targets = (0, index_js_2.customizationTargets)(normalized);
            return (0, index_js_2.draftSignatureSlot)(normalized, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: (0, exports.ent)('rental_order'), revisionId: exports.linkPurpose.revisionId, contactRelationId: exports.linkBase.contactRelationId, label: 'Guarantor signature', consentText: 'By typing my name and pressing Sign I guarantee the attached rental terms and rates.' }, 1);
        } },
    // The consent is the slot's own; a change of words is a new revision (screen form and drafter).
    // A probe, like S29c: the chain stays main's length, since every later compile replays it
    // and the BILLING-BINDINGS probe runs near the sandbox's 90 s limit on CI.
    { id: 'S29d consent words changed later - SIGN-SLOT-CUSTOMIZE-S3', kind: 'amendSignatureConsent', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a) => {
            const slot = ((0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(a)).signatureSlots ?? []).find((s) => s.label === 'Customer signature');
            return (0, index_js_2.consentAmendMembers)(slot.fieldId, slot.revision, (0, index_js_2.consentRevisionPlan)(slot.revision, 0), { locale: slot.locale, title: slot.consentTitle, text: 'By typing my name and pressing Sign I agree to the attached rental contract and damage waiver.' })[0];
        } },
    // ---- 7. Views ------------------------------------------------------------
    { id: 'S30 dispatch calendar, one dated point per job', kind: 'addCalendarViewRevision', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const target = (0, index_js_2.calendarTargets)(a).find((c) => c.frame.entityId === (0, exports.ent)('rental_order'));
            return (0, index_js_2.draftCalendarRevision)(target, 'Dispatch', { startFieldId: (0, exports.fld)('rental_order_start'), axis: { kind: 'companyBusinessCalendar' }, factFieldIds: [] });
        } },
    // X17-S4a: a row per resource from the order's declared roles (Equipment,
    // Truck), agreed hours on the business calendar. Kept: later steps build on it.
    { id: 'S31 dispatch calendar with a row per resource - X17-S4a', kind: 'addCalendarResourceRowsRevision', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, index_js_2.draftResourceRowsRevision)(a, { kind: 'addCalendarResourceRowsRevision', label: 'Dispatch rows', entity: (0, exports.ent)('rental_order') }) },
    // LIST-FILTERS-1: S32 and S33 are accepted. "Mine" goes through a link to the
    // workers (Party), here the Technician link; the status is pinned by its label.
    { id: 'S32 "My jobs" list: filter to the viewer through the Technician link', kind: 'saveListView', drafter: true, expect: 'accepted', text: '',
        build: () => (0, exports.viewFilter)('My jobs', [{ field: (0, exports.rel)('rental_order_technician'), viewer: 'linkedRecord' }]) },
    { id: 'S32b "My jobs" through a link to something other than the workers (Site) is refused', kind: 'saveListView', drafter: true, expect: 'refused',
        text: "CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean 'mine'. Site is not one.",
        build: () => (0, exports.viewFilter)('Site jobs', [{ field: (0, exports.rel)('rental_order_site'), viewer: 'linkedRecord' }]) },
    { id: 'S33 "On rent" list: status is Out', kind: 'saveListView', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, exports.viewFilter)('On rent', [{ field: (0, exports.stateFieldOf)(a), value: 'Out' }]) },
    { id: 'S33b a status that the lifecycle does not have is refused, with the ones it has', kind: 'saveListView', drafter: true, expect: 'refused',
        text: "CUSTOMIZE_LIST_VIEW_INVALID: 'Lost' is not a status of Rental order. Choose one of: Quote, Sent, Accepted, Declined, Reserved, Out, Returned, Invoiced.",
        build: (a) => (0, exports.viewFilter)('Lost', [{ field: (0, exports.stateFieldOf)(a), value: 'Lost' }]) },
    // RUNNING-CHARGE-2: built as `chargeSoFar` on a saved view. Here the order
    // is priced by no rule yet, so it is refused in words; the accepted column
    // is proved in test/unit/charge-so-far.test.ts and on PostgreSQL.
    { id: 'S34 a charge so far column on a list nothing bills yet is refused, with the way out', kind: 'saveListView', drafter: true, expect: 'refused',
        text: "CUSTOMIZE_LIST_VIEW_INVALID: Nothing bills this list's record type yet. Add a price rule that drafts onto an invoice first.",
        build: (a) => ({ ...(0, exports.viewFilter)('Charges on rent', [{ field: (0, exports.stateFieldOf)(a), value: 'Out' }]), chargeSoFar: true }) },
    // ---- 8. Return inspection and repair ------------------------------------
    { id: 'S35 return inspection and repair order record types', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Return inspection', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Damage found', type: 'yesNo' }, { label: 'Notes', type: 'longText' }]),
                { kind: 'addLink', entity: (0, exports.ent)('return_inspection'), label: 'Rental order', target: (0, exports.ent)('rental_order'), required: true },
                // Links are chosen at creation. A raised repair must already know who
                // to bill and where the parts come from. No link edits after creation.
                { kind: 'addLink', entity: (0, exports.ent)('return_inspection'), label: 'Customer', target: exports.PARTY, required: true },
                { kind: 'addLink', entity: (0, exports.ent)('return_inspection'), label: 'Take from', target: `${exports.NS}:entity.location`, required: false },
                // X5-DOCGEN slice 2: the repair order keeps its customer and currency, so its lines can be billed (S36b).
                (0, exports.record)('Repair order', [{ label: 'Currency', type: 'currency' }]),
                { kind: 'addLink', entity: (0, exports.ent)('repair_order'), label: 'Rental order', target: (0, exports.ent)('rental_order'), required: false },
                { kind: 'addLink', entity: (0, exports.ent)('repair_order'), label: 'Customer', target: exports.PARTY, required: false },
                // X5-DOCGEN slice 1: the repair order links back to the inspection that raised it.
                { kind: 'addLink', entity: (0, exports.ent)('repair_order'), label: 'Return inspection', target: (0, exports.ent)('return_inspection'), required: false },
                // PARTS-FROM-STOCK: lines carry a stock Item and a quantity, and the order says where parts come from.
                { kind: 'addLink', entity: (0, exports.ent)('repair_order'), label: 'Take from', target: `${exports.NS}:entity.location`, required: false },
                { kind: 'addLineTable', entity: (0, exports.ent)('repair_order'), label: 'Lines', fields: [{ label: 'Part', type: 'text' }, { label: 'Qty', type: 'decimal', scale: 2 }, { label: 'Hours', type: 'decimal', scale: 2 }, { label: 'Amount', ...exports.money }] },
                { kind: 'addLink', entity: (0, exports.ent)('repair_order_lines'), label: 'Item', target: `${exports.NS}:entity.item`, required: false },
            ] }) },
    // X5-DOCGEN slice 1 flips S36 for create; CUSTOMIZE-FORMS-2 drafts it
    // from the shared catalog (the screen form and the AI drafter).
    { id: 'S36 inspection raises a repair order (create-from / document generation, X5)', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, exports.listedGeneration)(a, { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise repair order', source: (0, exports.ent)('return_inspection'),
            target: { kind: 'create', entity: (0, exports.ent)('repair_order'), backLink: (0, exports.rel)('repair_order_return_inspection'),
                header: [
                    { from: (0, exports.fld)('return_inspection_name'), to: (0, exports.fld)('repair_order_name') },
                    { from: (0, exports.fld)('return_inspection_currency'), to: (0, exports.fld)('repair_order_currency') },
                    { from: (0, exports.rel)('return_inspection_rental_order'), to: (0, exports.rel)('repair_order_rental_order') },
                    { from: (0, exports.rel)('return_inspection_customer'), to: (0, exports.rel)('repair_order_customer') },
                    { from: (0, exports.rel)('return_inspection_take_from'), to: (0, exports.rel)('repair_order_take_from') },
                ] } }) },
    // X5-DOCGEN slice 2 flips S36b: the repair order's lines are billed onto its own invoice draft (gathering is slice 3).
    // The drafter offers create only: billing onto an invoice is not listed (CUSTOMIZE-FORMS-2).
    { id: 'S36b repair lines billed onto a separate invoice draft (X5 bill, slice 2)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Bill repair lines', source: (0, exports.ent)('repair_order'),
            target: { kind: 'bill', document: (0, exports.ent)('invoice'), counterparty: (0, exports.rel)('repair_order_customer'), currency: { fieldId: (0, exports.fld)('repair_order_currency') },
                lines: { kind: 'relation', relation: (0, exports.rel)('repair_order_lines_parent'), amount: (0, exports.fld)('repair_order_lines_amount') }, earned: { kind: 'pressDay' } } }) },
    // ---- 9. Repair shop floor (WALKTHROUGH-REAUDIT-1) -----------------------
    // Parts off stock: PARTS-FROM-STOCK-1, drafted from the shared catalog (CUSTOMIZE-FORMS-1), byte-equal to the typed member.
    { id: 'S37 repair parts taken off stock on a person-confirmed slip (declareLineStock)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, exports.listed)(a, ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: (0, exports.ent)('repair_order'), lines: (0, exports.rel)('repair_order_lines_parent'), noun: 'parts',
            item: (0, exports.rel)('repair_order_lines_item'), quantity: (0, exports.fld)('repair_order_lines_qty'), location: { on: 'header', link: (0, exports.rel)('repair_order_take_from') },
            take: { when: 'button' }, costing: 'quantityOnly' })) },
    // Technicians clock in/out: TIME-CLOCK-1, drafted exactly as the Customize screen drafts it.
    { id: 'S38 technicians clock in and out on a repair order (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '',
        build: (a, chain) => ({ kind: 'changeSet', patches: [...(0, time_clock_js_1.draftTimeEntries)(a, { entityId: (0, exports.ent)('repair_order') }, chain)] }) },
    // A work log / tech story per job: WORK-LOG-1, drafted as the Customize screen drafts it.
    { id: 'S39 a work log (tech story) on each repair order (addWorkLog)', kind: 'addWorkLog', drafter: false, expect: 'accepted', text: '',
        build: (a, chain) => (0, work_log_js_1.draftWorkLog)(a, { entityId: (0, exports.ent)('repair_order'), categories: { required: true, labels: ['Found', 'Did', 'Next'] }, writers: 'permitted' }, chain) },
    // A delivery work order: its own record, linked to the rental order that books the unit (S12b).
    { id: 'S40 delivery work order record type, linked to the rental order, Open -> Completed', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Delivery work order', []),
                { kind: 'addLink', entity: (0, exports.ent)('delivery_work_order'), label: 'Rental order', target: (0, exports.ent)('rental_order'), required: false },
                { kind: 'declareLifecycle', entity: (0, exports.ent)('delivery_work_order'), initial: 'Open', states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }, { label: 'Checked in', role: 'success' }], transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }, { from: 'Completed', to: 'Checked in', label: 'Check in' }] },
            ] }) },
    // LINKED-STEP-S1: completing the delivery also does Hand over on the rental order's tracked Unit booking.
    // CUSTOMIZE-FORMS-1: drafted from the shared catalog (screen form and drafter), byte-equal to the typed member.
    { id: 'S41 completing the delivery hands the unit over (addLinkedStep)', kind: 'addLinkedStep', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, exports.listed)(a, { kind: 'addLinkedStep', entity: (0, exports.ent)('delivery_work_order'), action: 'Complete', link: (0, exports.rel)('delivery_work_order_rental_order'), operation: `${exports.NS}:operation.custom_rental_order_unit_start` }) },
    // LINKED-STEP-S2 flips S42: check-in (Return) is the second linkable operation on the same member.
    { id: 'S42 unit checked in at the shop (return) as a linked step (addLinkedStep; LINKED-STEP-S2)', kind: 'addLinkedStep', drafter: false, registered: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'addLinkedStep', entity: (0, exports.ent)('delivery_work_order'), action: 'Check in', link: (0, exports.rel)('delivery_work_order_rental_order'), operation: `${exports.NS}:operation.custom_rental_order_unit_return` }) },
];

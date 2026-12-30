"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GAP DISCOVERY (LOGISTICS-AUDIT-1, 2026-12-10): a small trucking / delivery /
 * freight company builds its business ENTIRELY through Customize, from
 * `origin/main`. Same method as `rental-customize-discovery.test.ts`: each step
 * an owner would take runs through the real parser (`parseCustomizationPatch`)
 * and the real apply path (`applyCustomizationPatches`, publish-time link check
 * on). A step flagged `compile` is also compiled, IN PROCESS.
 *
 * In-process compile, and what it does NOT do: the isolated worker is the only
 * code allowed to declare the untrusted-definition sandbox attestation
 * (`customization-sandbox-boundary.test.ts`), and it is at its 90 s product
 * limit, so this file never forks it. `compileInProcess` runs the same
 * normalise + `compileApplicationRelease` the worker runs, on the applied
 * package relabelled `firstParty` so the compiler's attestation gate is skipped
 * for the probe. Every other compiler rule runs unchanged; the relabel exists
 * only in this test and no product path takes it.
 *
 * `LOGI_DUMP=<file>` appends each step's outcome and compile text to a file
 * and skips the assertions (for isolating a step); unset in CI. The original
 * isolated-worker refusal at L40b and L40c predates FAB-GAPS-3-S1. These
 * totals now compile in process at this point in the scenario, before L13.
 *
 * This is a RECORD, not a feature test. An accepted step is asserted accepted;
 * a step the platform cannot author is asserted refused with its CURRENT text,
 * so the packet that closes a gap flips one assertion here and one row in
 * docs/execution/audits/LOGISTICS-CUSTOMIZE-GAPS.md. A step that only works by
 * hand-typed JSON is NOT closed (`drafter` records whether the AI drafter can
 * propose it; the Customize screen forms are listed in the audit). Probes for
 * kinds that do not exist use plausible names only to read the parser's
 * "unsupported" answer; they are not planned member names.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const discovery_step_js_1 = require("../helpers/discovery-step.js");
const compile_step_identity_js_1 = require("../helpers/compile-step-identity.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const release_envelope_js_1 = require("../../packages/customization/src/release-envelope.js");
const time_clock_js_1 = require("../../packages/customization/src/time-clock.js");
const work_log_js_1 = require("../../packages/customization/src/work-log.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const ent = (local) => `${NS}:entity.custom_${local}`;
const fld = (local) => `${NS}:field.custom_${local}`;
const rel = (local) => `${NS}:relation.custom_${local}`;
const PARTY = `${NS}:entity.party`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, release_envelope_js_1.parseSerializedRelease)((0, index_js_3.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application));
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const textName = { label: 'Name', type: 'text', required: true };
const record = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [textName, ...fields],
});
const dec = (label, scale = 2) => ({ label, type: 'decimal', scale });
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const dateTime = (entity, local, label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: ent(entity) },
    fieldId: fld(local),
    label,
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const address = (entity, local, label) => ({
    kind: 'addAddressField',
    schemaVersion: 'v6',
    entity: ent(entity),
    fieldId: fld(local),
    label,
    required: false,
});
const link = (entity, label, target, required = false) => ({
    kind: 'addLink',
    entity: ent(entity),
    label,
    target,
    required,
});
const lifecycle = (entity, states, moves) => ({
    kind: 'declareLifecycle',
    entity: ent(entity),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const total = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity === 'party' ? PARTY : ent(entity),
    value,
});
const f = (fieldId) => ({ kind: 'field', fieldId });
const op = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const invoiceState = (s) => `${NS}:state.custom_invoice_${s}`;
const templateId = `${NS}:template.custom_delivery_receipt`;
const revisionId = `${NS}:revision.custom_delivery_receipt_1`;
const linkBase = {
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `${NS}:customer_link.custom_tracking`,
    label: 'Tracking',
    entityId: ent('shipment'),
    contactRelationId: rel('shipment_customer'),
    maximumLifetimeHours: 24,
};
const linkPurpose = {
    templateId,
    revisionId,
    disclosedFieldIds: [fld('shipment_name')],
    includeCompanyName: true,
};
const stateFieldOf = (a, entity) => {
    const machine = a.stateMachines.find((m) => m.entity.targetId === ent(entity));
    return `${NS}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
};
/** The freight rate sheet: pickup fee, per pallet, per mile, fuel percent of the mile charge. */
const freightPlan = {
    schemaVersion: 'v6',
    id: 'freight-rates',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'pallet',
    schedule: { kind: 'onServiceEnd' },
    slots: [
        { kind: 'money', id: 'pickup_fee', currency: 'CAD', scale: 2 },
        { kind: 'money', id: 'pallet_fee', currency: 'CAD', scale: 2 },
        { kind: 'money', id: 'mile_rate', currency: 'CAD', scale: 4 },
        { kind: 'quantity', id: 'free_miles', unit: 'mile', scale: 0 },
        { kind: 'percentage', id: 'fuel_pct', scale: 2 },
    ],
    components: [
        {
            id: 'pickup',
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'pickup_fee',
            occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
        {
            id: 'pallets',
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'pallet_fee',
            perQuantity: true,
            occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
    ],
};
const freightPlanWithMiles = {
    ...freightPlan,
    id: 'freight-miles',
    components: [
        ...freightPlan.components,
        {
            id: 'miles',
            kind: 'meter',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            streamId: 'odometer',
            unit: 'mile',
            overageRate: 'mile_rate',
            allowanceBasis: { kind: 'perCycle', quantity: 'free_miles' },
        },
        {
            id: 'fuel',
            kind: 'percentage',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            rate: 'fuel_pct',
            base: { componentId: 'miles', stage: 'gross' },
        },
    ],
};
const bindShipment = (planId, extra = {}) => ({
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: planId, version: '1' },
    billedType: ent('shipment'),
    roles: {
        customer: rel('shipment_customer'),
        currency: fld('shipment_currency'),
        start: fld('shipment_pickup_from'),
        end: fld('shipment_deliver_by'),
        quantity: fld('shipment_pallets'),
        zone: 'America/Edmonton',
    },
    source: { kind: 'agreedInterval' },
    ...extra,
});
/** The list column of a record type's own list, by field local name ('name' is the title). */
const col = (a, entity, local) => {
    const surface = a.surfaces.find((x) => x.surfaceId === `${NS}:surface.custom_${entity}_list`);
    const columns = surface.list.columns;
    const want = local === 'name' ? fld(`${entity}_name`) : fld(local);
    return (columns.find((c) => c.field === want)?.columnId ?? `no column for ${want}`);
};
const listView = (entity, label, extra) => ({
    kind: 'saveListView',
    surface: `${NS}:surface.custom_${entity}_list`,
    label,
    columns: [`${NS}:list_column.custom_${entity}_list_name`],
    sort: [],
    filters: [],
    ...extra,
});
const billAccessorials = (currency) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill accessorials',
    source: ent('shipment'),
    target: {
        kind: 'bill',
        document: ent('invoice'),
        counterparty: rel('shipment_customer'),
        currency,
        lines: {
            kind: 'relation',
            relation: rel('shipment_accessorials_parent'),
            amount: fld('shipment_accessorials_amount'),
        },
        earned: { kind: 'pressDay' },
    },
});
// prettier-ignore
const STEPS = [
    // ---- 1. Customers, places and the shipment request ----------------------
    { id: 'L01 customer account terms and credit (party fields)', kind: 'addField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addField', entity: PARTY, field: { label: 'Billing terms', type: 'text' } }) },
    { id: 'L02 customer credit limit as money on the built-in party', kind: 'addField', drafter: true, expect: 'refused', text: 'CUSTOMIZE_DUPLICATE_LABEL: Party already has a field called "Credit limit".', keep: false,
        build: () => ({ kind: 'addField', entity: PARTY, field: { label: 'Credit limit', type: 'money', currency: { kind: 'fixed', code: 'CAD' } } }) },
    { id: 'L03 pickup / delivery place: customer, contact, address, dock notes', kind: 'addRecordType + addLink + addAddressField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addRecordType', label: 'Place', companyOwnership: 'tenantShared', fields: [textName, { label: 'Dock notes', type: 'longText' }, { label: 'Appointment needed', type: 'yesNo' }] },
                link('place', 'Customer', PARTY, true),
                link('place', 'Contact', PARTY),
                address('place', 'place_address', 'Address'),
            ] }) },
    { id: 'L04 place opens / closes at a time of day (a "time" field)', kind: 'addField (time)', drafter: true, expect: 'invalid', text: 'field.type: Invalid option: expected one of "text"|"number"|"date"|"yesNo"|"choice"|"decimal"|"money"|"quantity"|"longText"|"currency"', keep: false,
        build: () => ({ kind: 'addField', entity: ent('place'), field: { label: 'Opens', type: 'time' } }) },
    { id: 'L05 shipment: weight, pieces, pallets, special handling, two addresses, four time windows, customer + two places', kind: 'addRecordType + addDateTimeField + addAddressField + addLink', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Shipment', [
                    { label: 'Currency', type: 'currency', required: true },
                    { ...dec('Weight kg', 1), required: true }, { label: 'Pieces', type: 'number', required: true }, { label: 'Pallets', type: 'number', required: true },
                    { label: 'Special handling', type: 'choice', options: ['None', 'Fragile', 'Refrigerated', 'Hazmat', 'Liftgate'] },
                    { label: 'Handling notes', type: 'longText' },
                    { label: 'Declared value', ...money },
                    dec('Miles', 1), { label: 'Rate per mile', ...money }, { label: 'Linehaul', ...money }, dec('Fuel percent', 2), { label: 'Fuel charge', ...money },
                ]),
                address('shipment', 'shipment_pickup_address', 'Pickup address'),
                address('shipment', 'shipment_delivery_address', 'Delivery address'),
                dateTime('shipment', 'shipment_pickup_from', 'Pickup from'),
                dateTime('shipment', 'shipment_pickup_to', 'Pickup by'),
                dateTime('shipment', 'shipment_deliver_from', 'Deliver from'),
                dateTime('shipment', 'shipment_deliver_by', 'Deliver by'),
                { ...link('shipment', 'Customer', PARTY, true), recipientScope: 'tenantShared' },
                link('shipment', 'Pickup place', ent('place')),
                link('shipment', 'Delivery place', ent('place')),
            ] }) },
    { id: 'L06 a fourth link on the shipment (the trip it rides) is added later', kind: 'addLink', drafter: true, expect: 'accepted', text: '',
        build: () => link('shipment', 'Billing contact', PARTY) },
    { id: 'L07 a fifth link on the shipment (the carrier / agent)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => link('shipment', 'Agent', PARTY) },
    { id: 'L08 shipment lifecycle with ten states (Requested ... Failed delivery, Cancelled, Returned to sender)', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => lifecycle('shipment', ['Requested', 'Quoted', 'Accepted', 'Booked', 'Picked up', 'In transit', 'Delivered', 'Failed delivery', 'Invoiced', 'Cancelled'], [['Quote', 'Requested', 'Quoted'], ['Accept', 'Quoted', 'Accepted'], ['Decline', 'Quoted', 'Cancelled'], ['Book', 'Accepted', 'Booked'], ['Pick up', 'Booked', 'Picked up'], ['Start transit', 'Picked up', 'In transit'], ['Deliver', 'In transit', 'Delivered'], ['Fail delivery', 'In transit', 'Failed delivery'], ['Invoice', 'Delivered', 'Invoiced'], ['Cancel', 'Requested', 'Cancelled']]) },
    { id: 'L09 pieces on the shipment as lines (description, pieces, weight)', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addLineTable', entity: ent('shipment'), label: 'Pieces', fields: [{ label: 'Description', type: 'text' }, { label: 'Pieces', type: 'number' }, { ...dec('Weight kg', 1), required: true }] }) },
    { id: 'L10 accessorials as a second line table on the shipment (detention, liftgate, waiting)', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addLineTable', entity: ent('shipment'), label: 'Accessorials', fields: [{ label: 'Charge', type: 'text' }, { label: 'Amount', ...money, required: true }] }) },
    // ---- 2. Rate sheet, quote and customer approval -------------------------
    { id: 'L11 rate sheet: pickup fee, per pallet', kind: 'addRatePlanVersion', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: { ...freightPlan, slots: freightPlan.slots.slice(0, 2) } }) },
    { id: 'L12 rate sheet with a per-mile meter and a fuel surcharge on it (plan structure)', kind: 'addRatePlanVersion', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: freightPlanWithMiles }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers bindRatePlan; this variant is not offered (registered only).
    { id: 'L14 bill the per-mile meter from the trip odometer on the shipment (a meter source on the binding)', kind: 'bindRatePlan (miles plan)', drafter: false, registered: true, expect: 'invalid', text: 'source.kind: Invalid discriminator value. Expected \'agreedInterval\' | \'bookingPossession\'', keep: false,
        build: () => bindShipment('freight-miles', { source: { kind: 'periodMeter', streamId: 'odometer', unit: 'mile', openingReadingFieldId: fld('trip_start_odometer'), closingReadingFieldId: fld('trip_end_odometer') } }) },
    { id: 'L15 price per stop and per zone pair / weight break (a lookup table)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "addRateTable".',
        build: () => ({ kind: 'addRateTable', entity: ent('shipment') }) },
    // TRAIN-4 re-record (DRAFTER-COVERAGE-S1, TRAIN-3): the drafter now covers addDocumentTemplateRevision.
    { id: 'L16 quote document template (delivery receipt / quote)', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId, revisionId, previousRevisionId: null, entityId: ent('shipment'), label: 'Delivery receipt', documentKind: 'quote', headerQueryId: `${NS}:query.custom_shipment_get`, identityFieldId: fld('shipment_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Delivery receipt' }, { kind: 'field', label: 'Reference', fieldId: fld('shipment_name') }], pageNumbers: true }) },
    { id: 'L17 customer tracking link (view) on the shipment', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ ...linkBase, purpose: { kind: 'view', ...linkPurpose } }) },
    { id: 'L18 customer requests a shipment through a link (the link creates the record)', kind: 'declareCustomerLink (request)', drafter: false, registered: true, expect: 'invalid', text: 'purpose.kind: Invalid discriminator value. Expected \'view\' | \'decide\' | \'submitFiles\' | \'sign\'',
        build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_request`, purpose: { kind: 'request', entityId: ent('shipment') } }) },
    // ---- 3. Trucks, drivers, trips -------------------------------------------
    { id: 'L19 truck and trailer record types with capacity and status', kind: 'addRecordType', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Truck', [{ label: 'Plate', type: 'text' }, dec('Max load kg', 0), { label: 'Odometer', type: 'number' }, { label: 'Status', type: 'choice', required: true, options: ['Ready', 'On road', 'In shop', 'Down'] }, { label: 'Class', type: 'choice', options: ['Van', 'Straight truck', 'Tractor'] }]),
                record('Trailer', [{ label: 'Plate', type: 'text' }, dec('Max load kg', 0)]),
            ] }) },
    { id: 'L20 driver licence class and medical expiry on the built-in party', kind: 'addField (date)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addField', entity: PARTY, field: { label: 'Medical expiry', type: 'date' } }) },
    { id: 'L21 trip record: truck, trailer, driver, start / end odometer, lifecycle', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Trip', [{ label: 'Needed class', type: 'choice', options: ['Van', 'Straight truck', 'Tractor'] }, { label: 'Start odometer', type: 'number' }, { label: 'End odometer', type: 'number' }, { ...dec('Drive hours', 2), required: true }, dec('Load kg', 0)]),
                dateTime('trip', 'trip_start', 'Start'),
                dateTime('trip', 'trip_end', 'End'),
                link('trip', 'Truck', ent('truck')),
                link('trip', 'Trailer', ent('trailer')),
                link('trip', 'Driver', PARTY),
                lifecycle('trip', ['Planned', 'Dispatched', 'On road', 'Completed'], [['Dispatch', 'Planned', 'Dispatched'], ['Depart', 'Dispatched', 'On road'], ['Complete', 'On road', 'Completed']]),
            ] }) },
    { id: 'L22 shipment rides a trip (link added to the published shipment)', kind: 'addLink', drafter: true, expect: 'accepted', text: '',
        build: () => link('shipment', 'Trip', ent('trip')) },
    { id: 'L22b control, before any booking: trip total weight = sum of the shipments that link to the trip', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => total('trip', { kind: 'total', label: 'Shipments weight', relationId: rel('shipment_trip'), operator: 'sum', aggregandFieldId: fld('shipment_weight_kg') }) },
    { id: 'L23 truck diary: the trip books a truck (scheduled slot)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const targets = (0, index_js_3.customizationTargets)(a);
            const resource = (0, index_js_3.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('truck') } });
            const slot = (0, index_js_3.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('trip'), resourceEntityId: ent('truck'), role: 'truck', roleLabel: 'Truck' } }, [resource]);
            return { kind: 'changeSet', patches: [resource, slot] };
        } },
    { id: 'L24 trailer diary (second scheduled slot on the trip)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const targets = (0, index_js_3.customizationTargets)(a);
            const resource = (0, index_js_3.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('trailer') } });
            const slot = (0, index_js_3.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('trip'), resourceEntityId: ent('trailer'), role: 'trailer', roleLabel: 'Trailer' } }, [resource]);
            return { kind: 'changeSet', patches: [resource, slot] };
        } },
    { id: 'L25 driver diary: the built-in party (Worker) as a bookable resource, and a Driver slot on the trip', kind: 'declareBookableResource + declareBookingSlot (party)', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const targets = (0, index_js_3.customizationTargets)(a);
            const resource = (0, index_js_3.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: PARTY } });
            const slot = (0, index_js_3.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('trip'), resourceEntityId: PARTY, role: 'driver', roleLabel: 'Driver' } }, [resource]);
            return { kind: 'changeSet', patches: [resource, slot] };
        } },
    { id: 'L25b control, right after the trip books its truck, trailer and driver: the same total of shipment weights', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => total('trip', { kind: 'total', label: 'Shipments weight', relationId: rel('shipment_trip'), operator: 'sum', aggregandFieldId: fld('shipment_weight_kg') }) },
    { id: 'L27 truck marked Down / In shop cannot be booked (declareResourceBlock on a scheduled role)', kind: 'declareResourceBlock', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, index_js_3.draftResourceBlock)((0, index_js_3.customizationTargets)(a).bookingRules, { kind: 'declareResourceBlock', resourceBlock: { action: 'declare', resourceEntity: ent('truck'), fieldId: fld('truck_status'), values: [`${NS}:option.custom_truck_status_down`, `${NS}:option.custom_truck_status_in_shop`] } }) },
    { id: 'L28 a truck is eligible for a trip only if its class matches the class the trip needs (declareResourceEligibility, choice to choice)', kind: 'declareResourceEligibility', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, index_js_3.draftResourceEligibility)((0, index_js_3.customizationTargets)(a).bookingRules, { kind: 'declareResourceEligibility', eligibility: { action: 'declare', holdOperationId: `${NS}:operation.custom_trip_truck_hold`, condition: { source: 'candidate', required: true, workFields: [fld('trip_needed_class')], fieldId: fld('truck_class') } } }) },
    { id: 'L28b the truck must also be big enough: truck max load at least the trip load (a number compare)', kind: 'declareResourceEligibility', drafter: true, expect: 'refused', text: 'Choose comparable fields from the work and candidate or related list. Unavailable ID: northstar.app:field.custom_trailer_max_load_kg', keep: false,
        build: (a) => (0, index_js_3.draftResourceEligibility)((0, index_js_3.customizationTargets)(a).bookingRules, { kind: 'declareResourceEligibility', eligibility: { action: 'declare', holdOperationId: `${NS}:operation.custom_trip_trailer_hold`, condition: { source: 'candidate', required: true, workFields: [fld('trip_start_odometer')], fieldId: fld('trailer_max_load_kg') } } }) },
    { id: 'L29 dispatch board: a row per truck and trailer, bars at the trip hours (calendar resource rows)', kind: 'addCalendarResourceRowsRevision', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, index_js_3.draftResourceRowsRevision)(a, { kind: 'addCalendarResourceRowsRevision', label: 'Dispatch rows', entity: ent('trip') }) },
    { id: 'L29b truck + trailer + driver held, confirmed and cancelled together (an exact set, X17)', kind: 'declareBookingSet', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const slot = (role) => `${NS}:slot.custom_trip_${role}`;
            return (0, index_js_3.draftBookingSet)(a, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: ent('trip'), setKey: 'rig', setLabel: 'Rig', slotIds: [slot('truck'), slot('trailer'), slot('driver')] } });
        } },
    { id: 'L30 driver availability and days off (shifts / availability windows)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declareAvailability".',
        build: () => ({ kind: 'declareAvailability', target: PARTY }) },
    // TRAIN-4 re-record (TIMELINE-VIEW-S1): addTimelineViewRevision exists and is drafted; this placeholder shape is now refused as invalid.
    { id: 'L31 a timeline of trips grouped by driver, drag to reassign', kind: 'addTimelineViewRevision', drafter: true, expect: 'invalid',
        text: 'revisionId: Invalid input: expected string, received undefined | predecessor: Invalid input: expected string, received undefined | body: Invalid input: expected object, received undefined | resultDigest: Invalid input: expected string, received undefined | schemaVersion: Invalid input: expected "v6" | version: Invalid input: expected 1 | surfaceId: Invalid input: expected string, received undefined | label: Invalid input: expected string, received undefined | lifecycle: Invalid option: expected one of "active"|"retired" | Unrecognized key: "entity"',
        build: () => ({ kind: 'addTimelineViewRevision', entity: ent('trip') }) },
    // ---- 4. Stops in order, windows, map ------------------------------------
    { id: 'L32 stop record: trip, shipment, place, sequence, window, arrived / departed, address', kind: 'addRecordType + addLink + addDateTimeField + addAddressField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Stop', [{ label: 'Sequence', type: 'number', required: true }, dec('Dwell minutes', 0), { label: 'Stop type', type: 'choice', required: true, options: ['Pickup', 'Delivery'] }, { label: 'Notes', type: 'longText' }]),
                address('stop', 'stop_address', 'Address'),
                dateTime('stop', 'stop_window_opens', 'Window opens'),
                dateTime('stop', 'stop_window_closes', 'Window closes'),
                dateTime('stop', 'stop_arrived', 'Arrived'),
                dateTime('stop', 'stop_departed', 'Departed'),
                link('stop', 'Trip', ent('trip'), true),
                link('stop', 'Shipment', ent('shipment')),
                link('stop', 'Place', ent('place')),
                lifecycle('stop', ['Pending', 'Arrived', 'Completed', 'Failed'], [['Arrive', 'Pending', 'Arrived'], ['Complete', 'Arrived', 'Completed'], ['Fail', 'Arrived', 'Failed']]),
            ] }) },
    { id: 'L33 stops listed in sequence order on a saved list', kind: 'saveListView', drafter: true, expect: 'accepted', text: '',
        build: (a) => listView('stop', 'Route order', { columns: [col(a, 'stop', 'name'), col(a, 'stop', 'stop_sequence'), col(a, 'stop', 'stop_address')], sort: [{ column: col(a, 'stop', 'stop_sequence'), direction: 'ascending' }] }) },
    { id: 'L34 "My trips": filter to the signed-in driver through the Driver link', kind: 'saveListView', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => listView('trip', 'My trips', { filters: [{ field: rel('trip_driver'), viewer: 'linkedRecord' }] }) },
    { id: 'L34b "My stops": the driver is on the trip, not on the stop, so the filter goes through the Trip link', kind: 'saveListView', drafter: true, expect: 'refused', text: 'CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean \'mine\'. Trip is not one.', keep: false,
        build: () => listView('stop', 'My stops', { filters: [{ field: rel('stop_trip'), viewer: 'linkedRecord' }] }) },
    { id: 'L35 "Open stops" list: status is Pending', kind: 'saveListView', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a) => listView('stop', 'Open stops', { filters: [{ field: stateFieldOf(a, 'stop'), value: 'Pending' }] }) },
    { id: 'L36 map of the stops in route order', kind: 'addMapViewRevision', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const target = (0, index_js_3.mapTargets)(a).find((t) => t.frame.entityId === ent('stop'));
            return (0, index_js_3.draftMapRevision)(target, { kind: 'addMapViewRevision', surface: target.frame.listSurfaceId, label: 'Route', addressFieldId: fld('stop_address'), orderFieldId: fld('stop_sequence'), direction: 'asc' });
        } },
    { id: 'L37 window closes must be after it opens (compare two date-times; rule typed in full, the screen form offers number and text compares)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => guard('stop_window_order', 'stop', ['custom_stop_create', 'custom_stop_update'], [fld('stop_window_closes')], 'The window must close after it opens.', { schemaVersion: V, kind: 'comparison', operator: 'greaterThan', left: fieldOperand(fld('stop_window_closes')), right: fieldOperand(fld('stop_window_opens')) }) },
    { id: 'L38 minutes at the stop = departed - arrived (dwell, detention)', kind: 'addDerivedValue (duration)', drafter: true, expect: 'accepted', text: '',
        build: () => total('stop', { kind: 'derived', fieldId: fld('stop_dwell_minutes'), expression: { kind: 'duration', unit: 'minutes', from: f(fld('stop_arrived')), to: f(fld('stop_departed')), scale: 0, rounding: 'ceiling' } }) },
    { id: 'L39 route proposed from the stops, windows and truck load (route optimiser)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "proposeRoute".',
        build: () => ({ kind: 'proposeRoute', entity: ent('trip') }) },
    // ---- 5. Load, capacity, totals ------------------------------------------
    // Probe totals before binding rates. Keeping the shipment weight or Pieces total
    // blocks L13 with the server-written restriction when it drafts invoice charges.
    { id: 'L40 trip total weight = sum of its shipments weight (total over the shipments that link to the trip)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => total('trip', { kind: 'total', label: 'Shipments weight', relationId: rel('shipment_trip'), operator: 'sum', aggregandFieldId: fld('shipment_weight_kg') }) },
    { id: 'L40b pieces weight total = sum of the first line table (Pieces)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => total('shipment', { kind: 'total', label: 'Pieces weight', relationId: rel('shipment_lines_parent'), operator: 'sum', aggregandFieldId: fld('shipment_lines_weight_kg') }) },
    { id: 'L40c stops count on the trip (count of the records that link to the trip)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => total('trip', { kind: 'total', label: 'Stops', relationId: rel('stop_trip'), operator: 'count' }) },
    { id: 'L41 load must not exceed the truck capacity (trip load compared with the truck max through the truck link)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => guard('trip_load_limit', 'trip', ['custom_trip_create', 'custom_trip_update'], [fld('trip_load_kg')], 'Over the truck capacity.', { schemaVersion: V, kind: 'comparison', operator: 'lessThanOrEqual', left: fieldOperand(fld('trip_load_kg')), right: { schemaVersion: V, kind: 'path', relationIds: [rel('trip_truck')], fieldId: fld('truck_max_load_kg') } }) },
    { id: 'L42 linehaul = miles x rate per mile (same-row derived money)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '',
        build: () => total('shipment', { kind: 'derived', fieldId: fld('shipment_linehaul'), expression: op('multiply', f(fld('shipment_miles')), f(fld('shipment_rate_per_mile'))) }) },
    { id: 'L42b fuel surcharge = linehaul x fuel percent (derived over a derived value)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '',
        build: () => total('shipment', { kind: 'derived', fieldId: fld('shipment_fuel_charge'), expression: op('multiply', f(fld('shipment_linehaul')), f(fld('shipment_fuel_percent'))) }) },
    { id: 'L42c accessorials total = sum of the Accessorials lines amounts (a total over the second line table)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'The currency field this value reads must be declared create-only and required.',
        build: () => total('shipment', { kind: 'total', label: 'Accessorials total', relationId: rel('shipment_accessorials_parent'), operator: 'sum', aggregandFieldId: fld('shipment_accessorials_amount') }) },
    { id: 'L42d shipment total = linehaul + fuel charge (a derived total over two derived values)', kind: 'addDerivedValue (derivedTotal)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'A derived total reads a total or another derived total; a value of stored fields alone is a derived value.',
        build: () => total('shipment', { kind: 'derivedTotal', label: 'Shipment total', scale: 2, expression: op('add', f(fld('shipment_linehaul')), f(fld('shipment_fuel_charge'))) }) },
    // ---- 6. Proof of delivery, status -----------------------------------------
    { id: 'L43 proof-of-delivery photos on the stop (driver and customer categories)', kind: 'addDocumentField + addUploadCategory', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: ent('stop'), fieldId: fld('stop_pod'), label: 'Proof of delivery', maxCount: 10, required: false, allowedCategoryIds: [`${NS}:category.custom_pod`] },
                { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${NS}:category.custom_pod`, entityId: ent('stop'), fieldId: fld('stop_pod'), label: 'Delivery photo', contentTypes: ['image/jpeg', 'application/pdf'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: `${NS}:retention.standard`, visibility: 'customer', documentExpiryDate: null },
            ] }) },
    { id: 'L44 the receiver signs at the dock (signature slot on the stop; the template is of the shipment)', kind: 'addDocumentField (signature)', drafter: false, registered: true, expect: 'accepted', text: '', keep: false, compile: 'A signature slot signs an active document template of its own record type.',
        build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: ent('stop'), fieldId: fld('stop_receiver_signature'), label: 'Receiver signature',
            source: { kind: 'template', templateId },
            consent: { consentId: `${NS}:consent.custom_stop`, revision: 1, locale: 'en-CA', title: 'Delivery receipt consent', text: 'I received the goods listed in good order unless noted.' },
            order: 'sequential',
            signers: [{ position: 1, roleId: `${NS}:signer.custom_stop`, label: 'Receiver', party: { kind: 'contact', relationId: rel('stop_place') }, capacityLabel: 'Receiver' }],
            completion: { kind: 'none' } }) },
    { id: 'L44b the receiver signs on the shipment (slot on the shipment, its own delivery-receipt template, signer = the customer contact)', kind: 'addDocumentField (signature)', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: ent('shipment'), fieldId: fld('shipment_receiver_signature'), label: 'Receiver signature',
            source: { kind: 'template', templateId },
            consent: { consentId: `${NS}:consent.custom_shipment`, revision: 1, locale: 'en-CA', title: 'Delivery receipt consent', text: 'I received the goods listed in good order unless noted.' },
            order: 'sequential',
            signers: [{ position: 1, roleId: `${NS}:signer.custom_shipment`, label: 'Receiver', party: { kind: 'contact', relationId: rel('shipment_customer') }, capacityLabel: 'Receiver' }],
            completion: { kind: 'none' } }) },
    { id: 'L44c the signing page for the receiver at the dock, on the driver phone (sign link with a signer who is not the customer)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_receiver_sign`, purpose: { kind: 'sign', ...linkPurpose, fieldId: fld('shipment_receiver_signature'), position: 1 } }) },
    { id: 'L45 a stop cannot be Completed without proof of delivery (a rule on the Complete move; typed in full, not offered by the screen)', kind: 'addValidation (on the Complete move)', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => guard('stop_pod_guard', 'stop', ['custom_stop_action_complete'], [fld('stop_pod')], 'Add proof of delivery before completing the stop.', required(fld('stop_pod'))) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers addLinkedStep; this variant is not offered (registered only).
    // LINKED-MOVE-REDO-1: a lifecycle move of the linked type is now a linked step; the gap closed and it compiles.
    { id: 'L46 completing the last stop also marks the shipment Delivered (a linked move)', kind: 'addLinkedStep (lifecycle move)', drafter: false, registered: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => ({ kind: 'addLinkedStep', entity: ent('stop'), action: 'Complete', link: rel('stop_shipment'), operation: `${NS}:operation.custom_shipment_action_deliver` }) },
    { id: 'L47 customer is told at each status change, per message type (e-mail / text)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declareCustomerMessage".',
        build: () => ({ kind: 'declareCustomerMessage', entity: ent('shipment') }) },
    { id: 'L48 customer approves or declines the quote on a link (decide) - shipment that also has the rate-sheet quote binding', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_quote_decide`, purpose: { kind: 'decide', ...linkPurpose, approveOperationId: `${NS}:operation.custom_shipment_action_accept`, declineOperationId: `${NS}:operation.custom_shipment_action_decline` } }) },
    // ---- 7. Driver time and pay ----------------------------------------------
    { id: 'L49 driver clocks in and out on a trip (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '',
        build: (a, chain) => ({ kind: 'changeSet', patches: [...(0, time_clock_js_1.draftTimeEntries)(a, { entityId: ent('trip') }, chain)] }) },
    { id: 'L50 driver notes on each trip (addWorkLog)', kind: 'addWorkLog', drafter: false, expect: 'accepted', text: '',
        build: (a, chain) => (0, work_log_js_1.draftWorkLog)(a, { entityId: ent('trip'), categories: { required: true, labels: ['Found', 'Did', 'Next'] }, writers: 'permitted' }, chain) },
    { id: 'L51 driver pay: hours x hourly rate + per mile + per stop (pay rules)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declarePayRule".',
        build: () => ({ kind: 'declarePayRule', entity: ent('trip') }) },
    { id: 'L52 hours of service: a driver total of drive hours over the trips of the last 7 days (total on the built-in party, windowed on the trip start date-time)', kind: 'addDerivedValue (total with window)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'CANON_DATE_TIME_CONSUMER_UNSUPPORTED',
        build: () => total('party', { kind: 'total', label: 'Drive hours 7 days', relationId: rel('trip_driver'), operator: 'sum', aggregandFieldId: fld('trip_drive_hours'), window: { fieldId: fld('trip_start'), from: { fieldId: fld('trip_start'), shift: { unit: 'days', amount: -7 } } } }) },
    // ---- 8. Truck maintenance -------------------------------------------------
    { id: 'L52b control: the same driver total with no window (all trips of the driver)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'A record and the lines it totals have the same company ownership.',
        build: () => total('party', { kind: 'total', label: 'Drive hours all trips', relationId: rel('trip_driver'), operator: 'sum', aggregandFieldId: fld('trip_drive_hours') }) },
    { id: 'L53 maintenance plan and shop order record types linked to the truck', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Maintenance plan', [dec('Interval km', 0), dec('Last service km', 0), dec('Next due km', 0)]),
                link('maintenance_plan', 'Truck', ent('truck'), true),
                record('Shop order', [{ label: 'Odometer', type: 'number' }]),
                link('shop_order', 'Truck', ent('truck'), true),
                link('shop_order', 'Take from', `${NS}:entity.location`),
                lifecycle('shop_order', ['Open', 'In progress', 'Completed'], [['Start', 'Open', 'In progress'], ['Complete', 'In progress', 'Completed']]),
                { kind: 'addLineTable', entity: ent('shop_order'), label: 'Parts', fields: [{ label: 'Part', type: 'text' }, { label: 'Qty', type: 'decimal', scale: 2 }] },
                { kind: 'addLink', entity: ent('shop_order_lines'), label: 'Item', target: `${NS}:entity.item`, required: false },
            ] }) },
    { id: 'L54 next service due = last service + interval', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '',
        build: () => total('maintenance_plan', { kind: 'derived', fieldId: fld('maintenance_plan_next_due_km'), expression: op('add', f(fld('maintenance_plan_last_service_km')), f(fld('maintenance_plan_interval_km'))) }) },
    { id: 'L55 warn the shop when the odometer passes the next due km (threshold trigger)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declareDueTrigger".',
        build: () => ({ kind: 'declareDueTrigger', entity: ent('maintenance_plan') }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers addLinkedStep; this variant is not offered (registered only).
    { id: 'L56 completing the shop order puts the truck back to Ready (a linked lifecycle move)', kind: 'addLinkedStep (truck move)', drafter: false, registered: true, expect: 'accepted', text: '', keep: false, compile: 'A linked step does Hand over or Return on a unit or pool booking of the linked record type.',
        build: () => ({ kind: 'addLinkedStep', entity: ent('shop_order'), action: 'Complete', link: rel('shop_order_truck'), operation: `${NS}:operation.custom_truck_action_ready` }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers declareLineStock.
    { id: 'L57 shop parts taken off stock on a person-confirmed slip (declareLineStock)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: ent('shop_order'), lines: rel('shop_order_lines_parent'), noun: 'parts', item: rel('shop_order_lines_item'), quantity: fld('shop_order_lines_qty'), location: { on: 'header', link: rel('shop_order_take_from') }, take: { when: 'button' }, costing: 'quantityOnly' }) },
    // ---- 9. Invoicing ---------------------------------------------------------
    { id: 'L58 freight invoice record type, lifecycle, lines, customer link', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Invoice', [
                    { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' },
                    ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money })),
                ]),
                lifecycle('invoice', ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
                { kind: 'addLineTable', entity: ent('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...money }] },
                link('invoice', 'Customer', PARTY, true),
            ] }) },
    { id: 'L59 invoice is a receivable open item', kind: 'declareOpenItem', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareOpenItem', entity: ent('invoice'), direction: 'receivable', side: 'debit', counterparty: rel('invoice_customer'), currencyField: fld('invoice_currency'), numberField: fld('invoice_number'), documentDateField: fld('invoice_document_date'), subtotalField: fld('invoice_subtotal'), totalField: fld('invoice_total'), appliedField: fld('invoice_applied'), balanceField: fld('invoice_balance'), lines: { relation: rel('invoice_lines_parent'), amountField: fld('invoice_lines_amount') }, states: { draft: invoiceState('draft'), open: invoiceState('open'), partiallySettled: invoiceState('partially_settled'), settled: invoiceState('settled'), void: invoiceState('void') }, issue: `${NS}:transition.custom_invoice_issue`, void: `${NS}:transition.custom_invoice_void`, numbering: { prefix: 'INV' } }) },
    { id: 'L59b the invoice posts to the ledger', kind: 'declareOpenItemPosting', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareOpenItemPosting', entity: ent('invoice'), defaultRoleId: 'northstar.ledger:role.revenue', allowedRoleIds: ['northstar.ledger:role.revenue'], lineChoosesAccount: false }) },
    { id: 'L61a invoice links back to the shipment it bills (a link added to the invoice built earlier)', kind: 'addLink', drafter: true, expect: 'accepted', text: '',
        build: () => link('invoice', 'Shipment', ent('shipment')) },
    // Probe both currencies before L61 takes the source/target button. The drafter only offers create.
    { id: 'L62a fixed CAD cannot replace the stored shipment currency', kind: 'declareDocumentGeneration (bill)', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Amount keeps its currency in another field; bill it in that currency.', keep: false,
        build: () => billAccessorials({ code: 'CAD' }) },
    { id: 'L62b bill the shipment accessorials as invoice lines without a create-from button', kind: 'declareDocumentGeneration (bill)', drafter: false, registered: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => billAccessorials({ fieldId: fld('shipment_currency') }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers declareDocumentGeneration.
    { id: 'L61 shipment raises its invoice (create-from, header copied)', kind: 'declareDocumentGeneration (create)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise invoice', source: ent('shipment'),
            target: { kind: 'create', entity: ent('invoice'), backLink: rel('invoice_shipment'), header: [{ from: fld('shipment_name'), to: fld('invoice_name') }, { from: rel('shipment_customer'), to: rel('invoice_customer') }, { from: fld('shipment_currency'), to: fld('invoice_currency') }] } }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers bindRatePlan.
    { id: 'L13 quote the rate sheet on the shipment and draft its charges onto the invoice (bindRatePlan with drafts; pallets as quantity, pickup to deliver-by as the interval)', kind: 'bindRatePlan', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => bindShipment('freight-rates', { drafts: { documentType: ent('invoice') } }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers bindRatePlan; a second plan is not offered (registered only).
    // BILLING-MANY-1 fix round 2 (N1): still refused, now because both sheets carry the same one-off fees (pallets, pickup).
    { id: 'L13b a second plan on the same shipment (the per-mile sheet beside the per-pallet sheet)', kind: 'bindRatePlan', drafter: false, registered: true, expect: 'refused', text: "CUSTOMIZE_BILLING_BINDING_INVALID: Shipment's fee pallets is already billed by rate plan freight-rates; a second fee with the same ID would bill it twice. If it is a different fee, give it its own ID in the plan.", keep: false,
        build: () => bindShipment('freight-miles') },
    // BILLING-MANY-1: named, the second plan binds beside the first and drafts onto the same invoice type.
    { id: 'L13c an extras sheet (a pickup fee) as a second, named binding on the same shipment, drafting onto the same invoice', kind: 'bindRatePlan', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: { ...freightPlan, id: 'freight-extras', slots: freightPlan.slots.slice(0, 1), components: [{ ...freightPlan.components[0], id: 'extra_pickup' }] } },
                bindShipment('freight-extras', { binding: 'extras', drafts: { documentType: ent('invoice') } }),
            ] }) },
    { id: 'L62 shipment cannot add billing beside create-from for the same invoice type', kind: 'declareDocumentGeneration (bill)', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DUPLICATE_LABEL: Permission northstar.app:permission.custom_shipment_invoice_generate already exists. Shipment already has a button that creates a Invoice.',
        build: () => billAccessorials({ fieldId: fld('shipment_currency') }) },
    { id: 'L63 one invoice per customer per period, from all delivered shipments (consolidated billing)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declarePeriodInvoice".',
        build: () => ({ kind: 'declarePeriodInvoice', source: ent('shipment'), document: ent('invoice') }) },
    { id: 'L64 statements and aging per customer', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declareStatement".',
        build: () => ({ kind: 'declareStatement', entity: ent('invoice') }) },
    { id: 'L65 customer pays the invoice by card (Stripe) from the invoice or a pay link', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "declareCardCollection".',
        build: () => ({ kind: 'declareCardCollection', receiptEntity: ent('invoice') }) },
    // ---- 10. Buying and selling supplies and pallets -------------------------
    { id: 'L66 pallet / supply size and reorder note on the built-in item', kind: 'addField (item)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addField', entity: `${NS}:entity.item`, field: { label: 'Pallet size', type: 'text' } }) },
    { id: 'L67 supply contract: customer or vendor, lines of item and agreed price, lifecycle', kind: 'addRecordType + addLink + addLineTable + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Supply contract', [{ label: 'Currency', type: 'currency', required: true }]),
                link('supply_contract', 'Party', PARTY, true),
                lifecycle('supply_contract', ['Draft', 'Active', 'Closed'], [['Activate', 'Draft', 'Active'], ['Close', 'Active', 'Closed']]),
                { kind: 'addLineTable', entity: ent('supply_contract'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 2 }, { label: 'Agreed price', ...money }] },
                { kind: 'addLink', entity: ent('supply_contract_lines'), label: 'Item', target: `${NS}:entity.item`, required: false },
            ] }) },
    // TRAIN-6 re-record (CUSTOMIZE-FORMS-1/2): the drafter now covers declareDocumentGeneration; this variant is not offered (registered only).
    // DOCUMENT-FROM-SOURCE-1 re-record: the built-in sales order is now a target, with no link back; this probe asks for one (and fills the customer from the Party link, which a button cannot do), so it still refuses.
    { id: 'L68 a release against the contract raises a first-party sales order (create-from onto a built-in type)', kind: 'declareDocumentGeneration (create on sales_order)', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Sales order to Supply contract, so the new record points back.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Release to sales order', source: ent('supply_contract'),
            target: { kind: 'create', entity: `${NS}:entity.sales_order`, backLink: rel('supply_contract_sales_order'), header: [{ from: rel('supply_contract_party'), to: `${NS}:relation.sales_order_customer` }] } }) },
    // BUILTIN-LINKS-1 closed: an optional link on the built-in order to a record type the owner built.
    { id: 'L69 sales order (walk-in sale) carries the shipment it came with', kind: 'addLink (sales_order)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'addLink', entity: `${NS}:entity.sales_order`, label: 'Shipment', target: ent('shipment'), required: false }) },
];
const refusalText = (r) => `${r.code}: ${r.message}`;
function run(step, authored, chain) {
    const input = step.build(authored, chain);
    if (input.kind === 'drafterRefused')
        return {
            outcome: 'refused',
            text: String(input.message),
        };
    const parsed = (0, index_js_3.parseCustomizationPatch)(input);
    if (parsed.status === 'unsupported')
        return { outcome: 'unsupported', text: parsed.message };
    if (parsed.status === 'invalid')
        return { outcome: 'invalid', text: parsed.issues.join(' | ') };
    const applied = (0, index_js_3.applyCustomizationPatches)(base, [...chain, parsed.patch], undefined, true);
    if (applied.status === 'applied')
        return {
            outcome: 'accepted',
            text: '',
            next: applied.authored,
            patch: parsed.patch,
        };
    if (applied.status === 'refused') {
        if (process.env.LOGI_DUMP)
            (0, node_fs_1.appendFileSync)(process.env.LOGI_DUMP, `   refusal ${JSON.stringify(applied).slice(0, 300)}\n`);
        return { outcome: 'refused', text: refusalText(applied) };
    }
    return { outcome: 'unsupported', text: applied.message };
}
const V = 'v6';
const fieldOperand = (fieldId) => ({
    schemaVersion: V,
    kind: 'field',
    fieldId,
    select: 'value',
});
const required = (fieldId) => ({
    schemaVersion: V,
    kind: 'required',
    operand: fieldOperand(fieldId),
});
/** A validation rule typed in full, as the guarded-moves test writes one (no screen form offers it). */
const guard = (local, entity, ops, anchors, message, predicate) => ({
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: V,
        ruleId: `${NS}:rule.custom_${local}`,
        targetId: ent(entity),
        boundOperationIds: ops.map((o) => `${NS}:operation.${o}`),
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
        absence: { kind: 'validationThreeValued', schemaVersion: V },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message,
        fieldAnchors: anchors,
        predicate,
    },
});
/** The worker's compile, in this process (see the file header for the one relabel). */
function compileInProcess(chain) {
    const applied = (0, index_js_3.applyCustomizationPatches)(base, chain, undefined, true);
    if (applied.status !== 'applied')
        return `not applied: ${JSON.stringify(applied).slice(0, 400)}`;
    const authored = {
        ...applied.authored,
        package: {
            ...applied.authored.package,
            provenance: 'firstParty',
        },
    };
    try {
        const bytes = new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(authored)));
        const normalized = (0, index_js_1.parseNormalizedApplicationPackageJson)(bytes);
        const result = (0, index_js_2.compileApplicationRelease)({
            dependencies: [],
            expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(tip.compiled),
            kind: 'compilerInput',
            limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
            normalizedDefinitionBytes: bytes,
            profile: {
                ...index_js_2.MODULE_COMPILER_PROFILE,
                compilerSemanticProfileVersion: tip.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
                languageVersion: normalized.languageVersion,
                normalizationProfileVersion: normalized.normalizationProfileVersion,
            },
        }, {
            ...acknowledgement,
            evaluatorBindings: [
                ...(acknowledgement.evaluatorBindings ?? []),
                ...applied.permissionBindings,
            ],
        }, {});
        return result.status === 'compiled'
            ? 'compiled'
            : JSON.stringify(result.diagnostics);
    }
    catch (error) {
        return `threw: ${error instanceof Error ? error.message : String(error)}`;
    }
}
const dump = (line) => {
    if (process.env.LOGI_DUMP)
        (0, node_fs_1.appendFileSync)(process.env.LOGI_DUMP, line + '\n');
};
(0, node_test_1.default)('a trucking / freight company, built step by step through Customize', async (t) => {
    let authored = base;
    const chain = [];
    for (const step of STEPS) {
        await t.test(step.id, () => {
            let result;
            try {
                result = run(step, authored, chain);
            }
            catch (error) {
                // A drafter helper that refuses in words (an offered-target check) is a refusal.
                result = {
                    outcome: 'refused',
                    text: error instanceof Error ? error.message : String(error),
                };
            }
            let compiled = '';
            if (result.outcome === 'accepted' && step.compile)
                compiled = compileInProcess([...chain, result.patch]);
            dump(`${step.id}\n   ${result.outcome}: ${result.text}${compiled ? `\n   compile: ${compiled.slice(0, 900)}` : ''}`);
            if (!process.env.LOGI_DUMP) {
                strict_1.default.equal(result.outcome, step.expect, `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`);
                strict_1.default.equal(result.text, step.text, `${step.id}: refusal text changed`);
                if (step.compile) {
                    if (step.compile === 'compiled')
                        strict_1.default.equal(compiled, 'compiled', step.id);
                    else
                        strict_1.default.ok(compiled.includes(step.compile), `${step.id}: ${compiled.slice(0, 600)}`);
                }
                const kind = step.kind.startsWith('none exists')
                    ? ''
                    : step.kind.split(/[ (]/u)[0];
                (0, discovery_step_js_1.checkDiscoveryStep)(t, step, kind, kind !== '' && (0, index_js_3.isDrafterKind)(kind));
            }
            if (result.outcome === 'accepted' &&
                step.keep !== false &&
                (!step.compile ||
                    compiled === 'compiled' ||
                    step.compile !== 'compiled')) {
                authored = result.next;
                chain.push(result.patch);
            }
        });
    }
    await t.test('everything kept compiles together, in process', () => {
        const started = Date.now();
        strict_1.default.equal(compileInProcess(chain), 'compiled');
        dump(`ALL KEPT compile ms ${Date.now() - started}`);
    });
    await t.test('COMPILE-PERF-2: the whole chain compiles in the isolated worker to the same bytes on the fast and the reference path', () => (0, compile_step_identity_js_1.assertSameAsReferencePath)({
        acknowledgement,
        base,
        chain,
        startAt: chain.length - 1,
        tip: (0, index_js_3.serializeRelease)(tip),
    }));
    await t.test('COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path', async () => {
        await (0, compile_step_identity_js_1.assertEveryStepSameAsReferencePath)({
            acknowledgement,
            base,
            chain,
            tip: (0, index_js_3.serializeRelease)(tip),
        });
    });
});
